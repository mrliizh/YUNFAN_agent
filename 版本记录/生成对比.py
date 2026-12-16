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

def clean(s):
    s=re.sub(r'(?i)(?:sk-|yf_|ghp_|github_pat_|bearer\s+)[a-z0-9/_.+-]{12,}','[已隐藏]',s)
    return re.sub(r'(?i)((?:api_key|oa_key|kb_key|password|secret|access_token)[ \t]*[:=][ \t]*["\x27]?)[a-z0-9_+./=-]{12,}',r'\1[已隐藏]',s)

def file_stats(args):
    """一次获取状态、路径和行数。-z 下重命名的 numstat 会把两条路径独立输出。"""
    fields=iter(git(*args,'--raw','--numstat','-z','--').split('\0'))
    meta={}
    for field in fields:
        if not field:
            break
        if field.startswith(':'):
            oldmode,newmode,_,_,status=field[1:].split()
            first=next(fields)
            old,path=(first,next(fields)) if status.startswith('R') else (None,first)
            meta[old,path]=(status,oldmode,newmode)
            continue
        add,sub,path=field.split('\t',2)
        old=None
        if not path:
            old,path=next(fields),next(fields)
        status,oldmode,newmode=meta.pop((old,path))
        yield status,old,path,add,sub,oldmode,newmode
    if meta:
        raise ValueError('Git 的文件状态和行数统计不一致，请刷新后重试。')


PRIVATE=re.compile(r'(?:^|/)(?:\.runtime|node_modules|\.git|办公区|sessions|storages|logs|本机备份|outputs|\.credentials[^/]*)(?:/|$)|\.env(?:$|\.(?!example$))')

def gitdiff(a,b):
    args=['--literal-pathspecs','diff','--no-ext-diff','--no-textconv',
          '--find-renames=50%','--no-color',a]
    if b:
        args.append(b)
    rows=[]
    for status,old,path,add,sub,oldmode,newmode in file_stats(args):
        kind=status[0] if status[0] in 'RAD' else 'M'
        paths=[old,path] if old is not None else [path]
        mode_changed=oldmode!=newmode and kind in ('M','R')
        only_rename=(status=='R100' and not mode_changed and (add,sub) in [('0','0'),('-','-')])
        if only_rename:
            lines=''
        elif any(PRIVATE.search(p) for p in paths) or add=='-' or int(add)+int(sub)>8000:
            lines='文件内容未展开'
        else:
            # 同时限定前后路径。只传新路径会令 Git 把整份文件当作新增。
            patch=git(*args,'--unified=2','--',*paths)
            _,sep,body=patch.partition('\n@@ ')
            lines=clean(sep.lstrip('\n')+body).rstrip('\n')
            if mode_changed:
                lines=('文件模式 '+oldmode+' → '+newmode+'\n'+lines).rstrip('\n')
            if not lines:
                lines='空文件' if kind in ('A','D') else '没有可显示的文本差异'
        rows.append(dict(path=path,oldPath=old,add=add,sub=sub,kind=kind,
                         onlyRename=only_rename,lines=lines))
    return rows

steps=[
 ('1.0 原包 → 1.0','course-1.0','v1.0','从课堂素材到可运行的差旅助手','调整主助手、制度查询和差旅办理三个角色。加入报销复算、出差与撤回流程、办公文件生成和离线测试。'),
 ('1.0 → 2.0','v1.0','v2.0','从三个角色到标准工作台','2.0 换用了老师提供的标准包，技能从 3 项扩展到 6 项。这里展示两代产品的全部源码差异。要单看我们在 2.0 上动过的文件，请选下一项。'),
 ('2.0 原包 → 课堂版','course-2.0','v2.0','我们在老师的标准包上改了什么','修正报销天数、折扣核算和报表中的超支与结余，处理错误回执，调整办公区与启动环境。'),
 ('2.0 → 优化版','v2.0','v2.0-optimized','先核实身份，再查单据','主要调整查单顺序、制度出处核对和模型等待策略。页面只改了版本标识。可先展开 read-policy.js，看程序怎样拦截未经核实的查单请求。'),
 ('优化版 → 桌面副本','v2.0-optimized','v2.0-desktop','桌面副本改变了模型凭据的来源','启动时从本机 DeepSeek Harness 读取模型凭据，课堂 OA 和知识库仍使用 2.0 原版配置。这里对比的是两份留存文件，无法确定这次编辑的具体时间或作者。'),
 ('2.0 → 桌面优化版','v2.0','v2.0-desktop','合并查看这两次改动','直接对比课堂版和桌面优化版。Start.command 在两步中都改过，这里只计算一次。')
]
def generate():
    assert Path(git('rev-parse','--show-toplevel').strip()).resolve()==root
    assert (root/'.git').is_dir()
    data=[]
    def entry(label,a,b,title,summary,tag=None):
        ids=[git('rev-parse','--short=8',t+'^{commit}').strip() if t else '工作区' for t in (a,b)]
        data.append(dict(label=label,a=a,b=b,title=clean(title),summary=clean(summary),
                         ids=ids,tag=tag,files=gitdiff(a,b)))
    for step in steps:
        entry(*step)
    marker=git('rev-list','-1','--first-parent','--grep=^基线 | 三版并排','HEAD').strip()
    if marker:
        recent=git('rev-list','--first-parent','--max-count=20',marker+'..HEAD').splitlines()
        for k in recent:
            desc=git('show','-s','--format=%s%n%b',k).strip().split('\n',1)
            tags=git('tag','--points-at',k,'--list','v*').splitlines()
            tag=tags[0] if tags else None
            entry(tag or '提交 '+k[:8],k+'^',k,desc[0],desc[1][:500] if len(desc)>1 else '',tag)
        entry('当前未提交','HEAD',None,'已跟踪文件的待保存改动','这里对比本地工作区和最近一次提交。新增但尚未被 Git 跟踪的文件不显示内容。')
    payload=json.dumps(dict(items=data,time=datetime.datetime.now().strftime('%Y-%m-%d %H:%M')),ensure_ascii=False,
                       separators=(',',':')).replace('<','\\u003c').replace('>','\\u003e').replace('&','\\u0026')
    text=(here/'页面模板.txt').read_text(encoding='utf-8').replace('__GIT_DATA__',payload)
    with tempfile.NamedTemporaryFile(mode='w',dir=here,encoding='utf-8',delete=False) as f:
        f.write(text)
    os.replace(f.name,dest)
    print('已更新本地对比页，共',len(data),'组。')


if __name__=='__main__':
    generate()

