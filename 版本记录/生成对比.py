"""生成只在本机打开的 Git 对比页。仅读取状态和差异，不暂存、不提交。"""
import datetime, json, os, re, subprocess, tempfile
from pathlib import Path
here=Path(__file__).resolve().parent
root=here.parent
dest=here/'版本对比.html'
def git(*args):
    result=subprocess.run(['/usr/bin/git','-c','core.quotepath=false',*args],cwd=root,
        stdin=subprocess.DEVNULL,capture_output=True,check=True)
    return result.stdout.decode('utf-8',errors='replace')
assert Path(git('rev-parse','--show-toplevel').strip()).resolve()==root
assert (root/'.git').is_dir()
def clean(s):
    s=re.sub(r'(?i)(?:sk-|yf_|ghp_|github_pat_|bearer\s+)[a-z0-9/_.+-]{12,}','[已隐藏]',s)
    return re.sub(r'(?i)((?:api_key|oa_key|kb_key|password|secret|access_token)[ \t]*[:=][ \t]*["\x27]?)[a-z0-9_+./=-]{12,}',r'\1[已隐藏]',s)
def gitdiff(a,b):
    args=['diff','--no-ext-diff','--no-textconv','--no-renames','--no-color',a]
    if b:args.append(b)
    rows=[]
    for item in git(*args,'--numstat','-z','--').split('\0'):
        if not item:continue
        n,d,p=item.split('\t',2)
        show=not re.search(r'(?:^|/)(?:\.runtime|node_modules|\.git|办公区|sessions|storages|logs|本机备份|outputs|\.credentials[^/]*)(?:/|$)|\.env(?:$|\.(?!example$))',p)
        if n=='-' or not show or int(n)+int(d)>8000:
            lines='文件内容未展开'
            kind='M'
        else:
            patch=git(*args,'--unified=2','--',p)
            kind='A' if '\nnew file mode' in patch else 'D' if '\ndeleted file mode' in patch else 'M'
            offset=patch.find('\n@@ ')
            lines=clean(patch[offset+1:] if offset>=0 else patch)
        rows.append(dict(path=p,add=n,sub=d,kind=kind,lines=lines.rstrip('\n')))
    return rows

steps=[
 ('1.0 原包 → 1.0','course-1.0','v1.0','从课堂素材到可运行的差旅助手','调整主助手、制度查询和差旅办理三个角色。加入报销复算、出差与撤回流程、办公文件生成和离线测试。'),
 ('1.0 → 2.0','v1.0','v2.0','从三个角色到标准工作台','2.0 换用了老师提供的标准包，技能从 3 项扩展到 6 项。这里展示两代产品的全部源码差异。要单看我们在 2.0 上动过的文件，请选下一项。'),
 ('2.0 原包 → 课堂版','course-2.0','v2.0','我们在老师的标准包上改了什么','修正报销天数、折扣核算和报表中的超支与结余，处理错误回执，调整办公区与启动环境。'),
 ('2.0 → 优化版','v2.0','v2.0-optimized','先核实身份，再查单据','主要调整查单顺序、制度出处核对和模型等待策略。页面只改了版本标识。可先展开 read-policy.js，看程序怎样拦截未经核实的查单请求。'),
 ('优化版 → 桌面副本','v2.0-optimized','v2.0-desktop','桌面副本改变了模型凭据的来源','启动时从本机 DeepSeek Harness 读取模型凭据，课堂 OA 和知识库仍使用 2.0 原版配置。这里对比的是两份留存文件，无法确定这次编辑的具体时间或作者。'),
 ('2.0 → 桌面优化版','v2.0','v2.0-desktop','合并查看这两次改动','直接对比课堂版和桌面优化版。Start.command 在两步中都改过，这里只计算一次。')
]
data=[]
def entry(label,a,b,title,summary):
    ids=[git('rev-parse','--short=8',t+'^{commit}').strip() if t else '工作区' for t in (a,b)]
    data.append(dict(label=label,a=a,b=b,title=clean(title),summary=clean(summary),ids=ids,files=gitdiff(a,b)))
for step in steps:entry(*step)
marker=git('rev-list','-1','--first-parent','--grep=^基线 | 三版并排','HEAD').strip()
if marker:
    recent=git('rev-list','--first-parent','--max-count=20',marker+'..HEAD').splitlines()
    for k in recent:
        desc=git('show','-s','--format=%s%n%b',k).strip().split('\n',1)
        entry('提交 '+k[:8],k+'^',k,desc[0],desc[1][:500] if len(desc)>1 else '可展开查看这次提交修改的文件。')
    entry('当前未提交','HEAD',None,'已跟踪文件的待保存改动','这里对比本地工作区和最近一次提交。新增但尚未被 Git 跟踪的文件不显示内容。')
payload=json.dumps(dict(items=data,time=datetime.datetime.now().strftime('%Y-%m-%d %H:%M')),ensure_ascii=False,
                   separators=(',',':')).replace('<','\\u003c').replace('>','\\u003e').replace('&','\\u0026')
text=(here/'页面模板.txt').read_text(encoding='utf-8').replace('__GIT_DATA__',payload)
with tempfile.NamedTemporaryFile(mode='w',dir=here,encoding='utf-8',delete=False) as f:
    f.write(text)
os.replace(f.name,dest)
print('已更新本地对比页，共',len(data),'组。')

