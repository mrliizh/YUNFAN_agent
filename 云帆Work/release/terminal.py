from pathlib import Path as P
import pty,sys,subprocess,time,os,select,signal,tempfile,json,re
from build import TAGS,check,sha
def prompt(root,home,version,reconfigure=False):
    pid,fd=pty.fork()
    if pid==0:
        os.chdir(root)
        os.execve('./yunfan',['./yunfan','configure'],{'HOME':str(home),'PATH':'/usr/bin:/bin:/usr/sbin:/sbin','LANG':'en_US.UTF-8'})
    seq=[(b"YES",b"no\n")] if reconfigure else [(x.encode(),b'test-placeholder-local\n') for x in ('OA Key','知识库 Key','模型 Key')]
    alltext=b''
    block=b''
    stop=time.time()+50
    try:
        while time.time()<stop:
            if not select.select([fd],[],[],.25)[0]:continue
            try:data=os.read(fd,4096)
            except OSError:break
            if not data:break
            alltext+=data
            block+=data
            if seq and seq[0][0] in block:
                time.sleep(.12)
                os.write(fd,seq.pop(0)[1])
                block=b''
        check(not seq and b'test-placeholder-local' not in alltext,'交互输入异常')
        check(os.waitpid(pid,0)[1]==0,'命令行返回错误')
    finally:
        os.close(fd)
if __name__=='__main__':
    os.umask(0o077)
    d=P(sys.argv[1]).resolve()
    results={}
    with tempfile.TemporaryDirectory(dir=d) as tmp:
        home=P(tmp)
        for version in TAGS:
            name=f'Yunfan-Work-{version}-macOS-arm64'
            f=d/(name+'.tar.xz')
            subprocess.run(['/usr/bin/tar','-xf',f],cwd=tmp,check=True)
            root=home/name
            prompt(root,home,version)
            config=root/'app/yunfan.env'
            check(config.stat().st_mode&0o777==0o600 and config.read_bytes().count(b'test-placeholder-local')==3,'账号权限或字段不正确')
            before=config.stat().st_mtime_ns
            prompt(root,home,version,True)
            check(before==config.stat().st_mtime_ns,'取消后不应写入配置')
            results[version]=sha(f)
            print(version,'终端隐藏输入、权限、取消覆盖均通过',flush=True)
    (d/'tty-tests.json').write_text(json.dumps(results))
