"""独立终端安装、完整性、账号隔离和原版离线回归。只在临时 HOME 中执行。"""
from pathlib import Path as P
import json,os,sys,tempfile,subprocess,shutil,tarfile,re
from build import TAGS,sha,check,git,scan

def env(home):
    return dict(YUNFAN_HARNESS_APP=str(host),HOME=str(home),PATH="/usr/bin:/bin:/usr/sbin:/sbin",LANG="en_US.UTF-8",TMPDIR=str(home),USER="test",LOGNAME="test")
def run(cmd,home,cwd=None,ok=True,expected=None,timeout=150):
    res=subprocess.run(cmd,cwd=cwd or home,env=env(home),stdin=subprocess.DEVNULL,text=True,stdout=subprocess.PIPE,stderr=subprocess.STDOUT,timeout=timeout)
    if (res.returncode==0)!=ok or expected and expected not in res.stdout:
        print(res.stdout[-1450:],flush=True)
        raise RuntimeError(f"检查失败 {P(cmd[0]).name} {res.returncode}")
    return res.stdout.strip()
def assert_archive(v,out,home):
    name=f'Yunfan-Work-{v}-macOS-arm64'
    f=out/(name+'.tar.xz')
    digest=sha(f)
    check((out/(f.name+'.sha256')).read_text().strip()==f'{digest}  {f.name}',"整包 SHA-256 错误")
    with tarfile.open(f,'r:xz') as tg:
        for x in tg:
            check(x.isfile() and x.name.startswith(name+'/') and not x.name.endswith(('.zip','.command','.exe')),x.name)
            scan(tg.extractfile(x).read(),x.name)
    run(['/usr/bin/tar','-xf',f],home)
    root=home/name
    cli=root/'yunfan'
    meta=json.loads((root/'manifest.json').read_text())
    check(meta['commit']==TAGS[v] and not meta['sharedHost']['included'],"来源清单不一致")
    for key,value in meta["sha256"].items():check(sha(root/key)==value,key)
    check(not (root/'app/yunfan.env').exists() and not list(root.rglob('*.app')),'包含个人配置或宿主')
    run([cli,'--version'],home,expected=v)
    run([cli,'--help'],home,expected='configure')
    run([cli,'bad-input'],home,ok=False,expected='未知命令')
    run(['/usr/bin/env','YUNFAN_HARNESS_APP='+str(home/'不存在.app'),cli,'check'],home,ok=False,expected='请先安装')
    run([cli],home,ok=False,expected='./yunfan configure')
    run([cli,'configure'],home,ok=False,expected='交互式终端')
    plugin=root/'app/plugins/yunfan-brand/client.js'
    original=plugin.read_bytes()
    plugin.write_bytes(original+b'bad')
    run([cli,'check'],home,ok=False,expected='校验值不符')
    plugin.write_bytes(original)
    run([cli,'check'],home,expected='本机检查通过')
    cfg=root/'app/yunfan.env'
    py=host/'Contents/Resources/runtime/primary-runtime/dependencies/python/bin/python3'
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
    run([cli,"check"],home,expected="本机检查通过")
    check(sha(cfg)==before,"原配置丢失")
    cfg.chmod(0o644)
    run([cli],home,ok=False,expected="权限异常")
    cfg.chmod(0o600)
    print(v,"解压、文件校验、CLI、配置隔离及重复检查通过",flush=True)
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
        # 原标签的 office.test.mjs 约定了运行时路径，仅给测试样例建立链接。
        (app/'.runtime').mkdir()
        (app/'.runtime/DeepSeek Harness.app').symlink_to(host)
        py=host/'Contents/Resources/runtime/primary-runtime/dependencies/python/bin/python3'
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
    host=P(sys.argv[2]).resolve() if len(sys.argv)>2 else P('/Applications/DeepSeek Harness.app')
    results={}
    for v in TAGS:
        home=P(tempfile.mkdtemp(prefix='空白 HOME '+v+'-',dir=out))
        print(v,home.name,flush=True)
        root,digest=assert_archive(v,out,home)
        count=regression(v,root,node)
        results[v]=dict(folder=str(root),sha256=digest,node=count,host=str(host))
        check(len({r["host"] for r in results.values()})==1,'必须复用同一个宿主')
        (out/'local-tests.json').write_text(json.dumps(results,ensure_ascii=False,indent=2))
