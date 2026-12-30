"""独立安装版启动器。仅写入本版的应用目录与办公区。"""
from pathlib import Path
import argparse, getpass, hashlib, json, os, re, socket, subprocess, sys, tempfile

ROOT = Path(__file__).resolve().parent
APP = ROOT / "app"
RUNTIME = Path(os.environ["YUNFAN_HARNESS_APP"]) / "Contents/Resources/runtime"
CLI = RUNTIME / "cli/bin/dsh"
PYTHON = RUNTIME / "primary-runtime/dependencies/python/bin/python3"
WORK = ROOT / "办公区"
VERSION = (ROOT / "VERSION").read_text().strip()
PORT = {"1.0": 3090, "2.0": 3091, "2.1": 3092}[VERSION]
CONFIG = APP / "yunfan.env"
KEYS = {"YUNFAN_OA_KEY": "课堂 OA", "YUNFAN_KB_KEY": "知识库", "AIHUBMIX_API_KEY": "AIHubMix 模型"}
HOST = "118.24.193.151"
URLS = {"YUNFAN_OA_URL": f"http://{HOST}:8001/mcp", "YUNFAN_KB_URL": f"http://{HOST}:8002"}

def validate(cfg):
    for k, name in KEYS.items():
        if not re.fullmatch(r"[A-Za-z0-9_./+=:@~-]{6,512}", cfg.get(k, "")):
            raise SystemExit(f"{name} Key 缺失或格式不正确。请重新运行 ./yunfan configure。")
    return {k: cfg[k] for k in KEYS}

def configure():
    if not sys.stdin.isatty():
        raise SystemExit("请使用交互式终端运行 ./yunfan configure。")
    if CONFIG.is_symlink():
        raise SystemExit("账号文件不能是符号链接。")
    print("仅用于课堂模拟。OA 和知识库使用明文 HTTP。请勿输入真实企业凭证。")
    print("仅保存在本机本版，输入时不显示。按 Control+C 可取消。")
    if CONFIG.exists() and input("将替换本版原配置，输入 YES 继续  ").strip() != "YES":
        return
    cfg = validate({k: getpass.getpass(label + " Key  ").strip() for k,label in KEYS.items()})
    with tempfile.NamedTemporaryFile(mode="w", dir=APP, prefix=".new-", delete=False) as f:
        os.fchmod(f.fileno(), 0o600)
        for k,v in cfg.items():
            f.write(f"{k}={v}\n")
    os.replace(f.name, CONFIG)
    print("配置已保存，尚未联网验证。运行 ./yunfan 启动。")

def load():
    if CONFIG.is_symlink() or not CONFIG.is_file():
        raise SystemExit("请先运行 ./yunfan configure，填入本人的三项课堂密钥。")
    if CONFIG.stat().st_uid != os.getuid() or CONFIG.stat().st_mode & 0o077:
        raise SystemExit("配置权限异常，请重新运行 ./yunfan configure。")
    fields = {}
    for line in CONFIG.read_text().splitlines():
        k, _, v = line.partition("=")
        if k in fields or k not in KEYS:
            raise SystemExit("账号文件格式异常，请重新配置。")
        fields[k] = v
    return validate(fields)

def prepare():
    (WORK / "云帆Work产出").mkdir(parents=True, exist_ok=True)
    if VERSION == "1.0":
        import runpy
        runpy.run_path(str(APP / "scripts/profile.py"))["build"]()
    for profile in (["yunfan"] if VERSION == "1.0" else ["yunfan","desktop"]):
        base = APP / "home/profiles" / profile
        if not (base / "cordis.patch.yml").is_file():
            raise SystemExit("缺少工作台配置。")
        for name, path in (("dsh-yunfan-brand","yunfan-brand"), ("dsh-yunfan-write-guard","yunfan-write-guard"), ("@wxg-prc-cpg/dsh-weknora","weknora")):
            dest = base / "node_modules" / name
            target = APP / "plugins" / path
            if not (target / "package.json").is_file():
                raise SystemExit("缺少工作台插件。")
            dest.parent.mkdir(parents=True, exist_ok=True)
            if not dest.is_symlink() and not dest.exists():
                dest.symlink_to(os.path.relpath(target, dest.parent))
            if dest.resolve() != target:
                raise SystemExit("工作台插件路径异常。")

def command(keys, check=False, no_open=False):
    prepare()
    env = {k: os.environ[k] for k in ("HOME","LANG","TMPDIR","USER","LOGNAME","SHELL","TERM","LC_ALL") if k in os.environ}
    env.update(URLS, **keys, DSH_HOME=str(APP/"home"), AGENTS_HOME=str(APP/"home/agents"),
               PATH=str(PYTHON.parent)+":/usr/bin:/bin:/usr/sbin:/sbin", PYTHONDONTWRITEBYTECODE="1",
               YF_PYTHON=str(PYTHON), YF_WORK=str(WORK), YUNFAN_OFFICE=str(WORK),
               DSH_PERMISSION_MODE="workspace-write", NO_PROXY="localhost,127.0.0.1,"+HOST)
    if subprocess.check_output([CLI,"--version"], cwd=WORK, env=env, text=True).strip() not in {"0.3.0-rc.1", "0.3.0-rc.2", "0.3.0-rc.4"}:
        raise SystemExit("需要 DeepSeek Harness 0.3.0-rc.1、rc.2 或 rc.4，请查看 README.md。")
    args = [CLI,"--profile","yunfan"]
    if check:
        r = subprocess.run(args+["--dump-config"], cwd=WORK, env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        if r.returncode:
            raise SystemExit("工作台配置解析失败。")
        print(f"云帆 Work {VERSION} 本机检查通过。未验证线上账号。")
        return
    with socket.socket() as s:
        try: s.bind(("127.0.0.1",PORT))
        except OSError: s.bind(("127.0.0.1",0))
        port = s.getsockname()[1]
    print(f"云帆 Work {VERSION} · 端口 {port}。使用自动打开的页面，退出按 Control+C。",flush=True)
    args += ["--host","127.0.0.1","--port",str(port)]
    if no_open: args.append("--no-open")
    # 登录链接和连接错误可能含个人信息，不在终端展示宿主日志。
    with subprocess.Popen(args, cwd=WORK, env=env, stdout=subprocess.DEVNULL, stderr=subprocess.STDOUT) as proc:
        try:
            code = proc.wait()
        except KeyboardInterrupt:
            if proc.poll() is None: proc.terminate()
            return
        if code:
            raise SystemExit("工作台已退出，请运行 ./yunfan check并核对配置。")

def integrity():
    manifest = json.loads((ROOT / "manifest.json").read_text())
    for name, expected in manifest["sha256"].items():
        file = ROOT / name
        if ROOT not in file.resolve().parents or not file.is_file() or hashlib.sha256(file.read_bytes()).hexdigest() != expected:
            raise SystemExit(f"文件校验值不符，请重新解压到空目录。{name}")

def main():
    os.umask(0o077)
    parser = argparse.ArgumentParser()
    modes = parser.add_mutually_exclusive_group()
    for flag in ("configure","check","no-open","version"):
        modes.add_argument("--"+flag,action="store_true")
    opt = parser.parse_args()
    if opt.version: print(VERSION)
    elif opt.configure: configure()
    elif opt.check:
        integrity()
        command({k:"offline" for k in KEYS}, check=True)
    else: command(load(),no_open=opt.no_open)

if __name__ == "__main__":
    try: main()
    except (EOFError,KeyboardInterrupt): print("\n已取消。")
    except (OSError,UnicodeError,subprocess.SubprocessError):
        sys.exit("启动失败。请核对安装目录和文件权限，必要时重新安装。")
