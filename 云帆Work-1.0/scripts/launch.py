from pathlib import Path
import os, socket, subprocess, sys, re
from account import load, ROOT, FIELDS, SetupError
from profile import build

runtime = Path('/Applications/DeepSeek Harness.app/Contents/Resources/runtime')
dsh = runtime/'cli/bin/dsh'
work = ROOT/'办公区'
def start():
    os.umask(0o077)
    if not os.access(dsh, os.X_OK):
        raise SetupError('请先在「应用程序」安装 DeepSeek Harness。')
    if not os.access(runtime/'primary-runtime/dependencies/python/bin/python3', os.X_OK):
        raise SetupError('DeepSeek Harness 缺少办公文件所需的 Python 运行环境。')
    cfg=load()
    if any(not cfg.get(key) for key in FIELDS):
        raise SetupError('请先通过「配置课堂账号」补齐课堂密钥。')
    build()
    env={k:os.environ[k] for k in ('HOME','PATH','LANG','TMPDIR','USER','LOGNAME','SHELL','TERM','LC_ALL') if k in os.environ}
    env.update(cfg,DSH_HOME=str(ROOT/'home'),AGENTS_HOME=str(ROOT/'home/agents'),YF_PYTHON=str(runtime/'primary-runtime/dependencies/python/bin/python3'),YF_WORK=str(work),DSH_PERMISSION_MODE='workspace-write')
    if '--probe' in sys.argv:
        env['YF_PROBE']=sys.argv[sys.argv.index('--probe')+1]
    args=[str(dsh),'--profile','yunfan']
    if '--check' in sys.argv:
        result=subprocess.run([*args,'--dump-config'],cwd=work,env=env,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
        print('配置解析通过' if not result.returncode else '配置解析失败')
        return result.returncode
    with socket.socket() as s:
        try: s.bind(('127.0.0.1',3090))
        except OSError: s.bind(('127.0.0.1',0))
        port=s.getsockname()[1]
    cmd=[*args,'--port',str(port),'--host','127.0.0.1']
    if '--no-open' in sys.argv or '--probe' in sys.argv: cmd.append('--no-open')
    print(f'云帆 Work 1.0  ·  课堂模拟，提交需本人授权  ·  本机端口 {port}。关闭服务请按 Control+C。',flush=True)
    with subprocess.Popen(cmd,cwd=work,env=env,stdout=subprocess.PIPE,stderr=subprocess.STDOUT) as proc:
        try:
            for raw in proc.stdout:
                line=raw.decode('utf-8','replace')
                for key,val in cfg.items():
                    if key.endswith('KEY'): line=line.replace(val,'[已隐藏]')
                line=re.sub(r'(?i)(Bearer\s+|yf_|sk-)[\w.=+\-/]+', '[已隐藏]',line)
                if re.search(r'(?i)api[-_]?key|access[-_]?token|authorization:|cookie:|https?://\S+[?#]',line):
                    continue
                print(line.strip(),flush=True)
        finally:
            if proc.poll() is None:
                proc.terminate()
        return proc.wait()
if __name__=='__main__':
    try: sys.exit(start())
    except SetupError as exc: sys.exit(str(exc))
    except KeyboardInterrupt: pass
