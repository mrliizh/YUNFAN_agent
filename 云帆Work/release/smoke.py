"""独立终端安装、完整性、账号隔离和原版离线回归。只在临时 HOME 中执行。"""
from pathlib import Path as P
import json,os,sys,tempfile,subprocess,shutil,tarfile,zipfile,re
from build import TAGS,sha,check,git,scan

def env(home):
    return dict(HOME=str(home),PATH="/usr/bin:/bin:/usr/sbin:/sbin",LANG="en_US.UTF-8",TMPDIR=str(home),USER="test",LOGNAME="test")
def run(cmd,home,cwd=None,ok=True,expected=None,timeout=150):
    res=subprocess.run(cmd,cwd=cwd or home,env=env(home),stdin=subprocess.DEVNULL,text=True,stdout=subprocess.PIPE,stderr=subprocess.STDOUT,timeout=timeout)
    if (res.returncode==0)!=ok or expected and expected not in res.stdout:
        print(res.stdout[-1450:],flush=True)
        raise RuntimeError(f"检查失败 {P(cmd[0]).name} {res.returncode}")
    return res.stdout.strip()
def assert_archive(v,out,home):
    name=f'Yunfan-Work-{v}-macOS-arm64'
    f=out/(name+'.zip')
    digest=sha(f)
    check((out/(f.name+'.sha256')).read_text().strip()==f'{digest}  {f.name}',"整包 SHA-256 错误")
    with zipfile.ZipFile(f) as z:
        check(sorted(z.namelist())==sorted(name+'/'+n for n in ('安装云帆Work.command','安装说明.md','product.tar.gz','manifest.json')),"清单不符")
    run(['/usr/bin/ditto','-x','-k',f,home],home)
    base=home/name
    check(not (base/'runtime.zip').exists(),'不应捆绑宿主')
    with tarfile.open(base/'product.tar.gz') as tg:
        check(all(x.isfile() for x in tg),"产品包含非普通文件")
        for x in tg:scan(tg.extractfile(x).read(),x.name)
    root=home/'Applications'/('云帆 Work '+v)
    installer=[base/'安装云帆Work.command']
    run(installer+[home/'不存在.app'],home,ok=False,expected='请先安装')
    check(not root.exists(),'缺宿主时不应写入')
    if len(sys.argv)>2:installer.append(P(sys.argv[2]).resolve())
    tgz=base/'product.tar.gz'
    original=tgz.read_bytes()
    tgz.write_bytes(original+b'bad')
    run(installer,home,ok=False,expected="校验值不符")
    check(not root.exists(),"损坏安装包改变了目标目录")
    tgz.write_bytes(original)
    run(installer,home,expected="安装成功")
    check(not (root/'app/yunfan.env').exists(),"不应附带凭证")
    meta=json.loads((root/'manifest.json').read_text())
    check(meta['commit']==TAGS[v] and sha(root/'manifest.json')==sha(base/'manifest.json'),"来源清单不一致")
    for key,value in meta["sha256"].items():
        check(sha(root/key)==value,key)
    host=root/'app/.runtime/DeepSeek Harness.app'
    check(host.is_symlink() and host.is_dir() and root not in host.resolve().parents,"必须使用已安装的外部宿主")
    if len(sys.argv)>2:check(host.resolve()==P(sys.argv[2]).resolve(),"选用的宿主错误")
    check(all(not p.is_symlink() or p==host or root in p.resolve().parents for p in root.rglob("*")),"出现额外外部符号链接")
    check(not any(x.name=="runtime.zip" for x in root.rglob("*")) and not meta["sharedHost"]["included"],"存在内置运行时")
    run([root/'启动云帆Work.command','--version'],home,expected=v)
    run([root/'启动云帆Work.command'],home,ok=False,expected="配置课堂账号")
    run([root/'本机检查.command'],home,expected="本机检查通过")
    cfg=root/'app/yunfan.env'
    py=root/'app/.runtime/DeepSeek Harness.app/Contents/Resources/runtime/primary-runtime/dependencies/python/bin/python3'
    harness="""import runpy,sys
from unittest.mock import patch
m=runpy.run_path('run.py')
with patch('sys.stdin.isatty',return_value=True),patch('getpass.getpass',return_value='dummy-local-test'):
 m['configure']()
assert len(m['load']())==3
"""
    run([py,'-I','-B','-c',harness],home,root,expected="配置已保存")
    check((cfg.stat().st_mode&0o777)==0o600,"配置文件权限不正确")
    before=sha(cfg)
    run(installer,home,ok=False,expected="未覆盖")
    check(sha(cfg)==before,"原配置丢失")
    cfg.chmod(0o644)
    run([root/'启动云帆Work.command'],home,ok=False,expected="权限异常")
    cfg.chmod(0o600)
    print(v,"安装、清单、损坏包拦截、配置隔离、重复安装通过",flush=True)
    return root,digest

def export(ref,sub,where):
    base=where.resolve()
    for full in git("ls-tree","-r","--name-only","-z",ref,"--",sub).decode().strip('\0').split('\0'):
        check(full.startswith(sub),full)
        path=where/full[len(sub):]
        check(base in path.resolve().parents,full)
        path.parent.mkdir(exist_ok=True,parents=True)
        with path.open('xb') as f:f.write(git('show',ref+':'+full))
def regression(v,root,node):
    app=root/'app'
    home=root.parents[1]
    ref=TAGS[v]
    extra=[]
    export(ref,('云帆Work-2.1/Yunfan-Work-Standard/' if v=='2.1' else '')+'tests/',app/'tests')
    if v=='1.0':
        sub='课程资料/原始附件/Yunfan-Work-1.0/'
        export("22db6d696a0476c7cf2b2e8702779538d88c58fc","云帆Work-1.0/"+sub,app/sub)
        (app/"scripts/account.py").write_bytes(git("show",ref+":scripts/account.py"))
        py=root/'app/.runtime/DeepSeek Harness.app/Contents/Resources/runtime/primary-runtime/dependencies/python/bin/python3'
        out=run([py,'-B','-m','unittest','discover','-s','tests'],home,app,expected="OK")
        print(v,re.search(r'Ran \d+ tests?',out)[0],"Python",flush=True)
    if v=='2.1':
        (root/'Yunfan-Work-Standard').symlink_to('app')
        export(ref,'云帆Work-2.1/验收/',root/'验收')
        export(ref,'云帆Work-2.1/Yunfan-Work-2.0/reference/',root/'Yunfan-Work-2.0/reference')
        extra=list((root/'验收').glob('*.test.mjs'))
    out=run([node,'--test',*sorted((app/'tests').glob('*.test.mjs')),*extra],home,app,expected="fail 0")
    count=int(re.search(r'\bpass (\d+)',out)[1])
    check(count>0 and 'skipped 0' in out,"缺少回归测试")
    print(v,count,"Node tests passed",flush=True)
    return count
if __name__=='__main__':
    os.umask(0o077)
    out=P(sys.argv[1]).resolve()
    node=shutil.which("node")
    results={}
    for v in TAGS:
        home=P(tempfile.mkdtemp(prefix='空白 HOME '+v+'-',dir=out))
        print(v,home.name,flush=True)
        root,digest=assert_archive(v,out,home)
        count=regression(v,root,node)
        results[v]=dict(folder=str(root),sha256=digest,node=count,host=str((root/'app/.runtime/DeepSeek Harness.app').resolve()))
        check(len({r["host"] for r in results.values()})==1,'必须复用同一个宿主')
        (out/'local-tests.json').write_text(json.dumps(results,ensure_ascii=False,indent=2))
