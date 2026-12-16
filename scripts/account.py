"""配置仅供个人使用的课堂密钥。此模块不执行服务返回的文本。"""
from pathlib import Path
import getpass, http.client, hmac, json, os, re, sys, tempfile

ROOT = Path(__file__).resolve().parents[1]
FILE = ROOT / "yunfan.env"
HOST = "118.24.193.151"
URLS = {"YUNFAN_OA_URL": f"http://{HOST}:8001/mcp", "YUNFAN_KB_URL": f"http://{HOST}:8002"}
OA, KB, MODEL = "YUNFAN_OA_KEY", "YUNFAN_KB_KEY", "AIHUBMIX_API_KEY"
FIELDS = (MODEL, "YUNFAN_OA_URL", OA, "YUNFAN_KB_URL", KB)

class SetupError(Exception):
    pass

def validate_secret(value):
    if not isinstance(value, str) or not re.fullmatch(r"[A-Za-z0-9_./+=:@~-]{6,512}", value):
        raise SetupError("密钥为空、含空格或格式异常。请只粘贴课堂密钥本身。")
    return value

def parse_config(raw, key):
    config = {**URLS, OA: validate_secret(key)}
    if raw.lstrip().startswith("{"):
        obj = json.loads(raw)
        if not isinstance(obj, dict):
            raise SetupError("配置格式异常。")
        for field in ("data", "env", "content"):
            if isinstance(obj, dict) and field in obj:
                obj = obj[field]
        if isinstance(obj, str):
            return parse_config(obj, key)
        if not isinstance(obj, dict):
            raise SetupError("配置格式异常。")
        entries = [(k,v) for k,v in obj.items() if k in FIELDS]
    else:
        entries = []
        for line in raw.splitlines():
            line = line.strip().removeprefix('export ').strip()
            name, sep, val = line.partition('=')
            name, val = name.strip(), val.strip()
            if not sep or name not in FIELDS:
                continue
            if len(val)>1 and val[0] in ("'",'"') and val[-1] == val[0]:
                val=val[1:-1]
            entries.append((name, val))
    seen = set()
    for name, value in entries:
        if name in seen:
            raise SetupError("配置有重复字段，已停止。")
        seen.add(name)
        if name in URLS:
            if value != URLS[name]:
                raise SetupError("服务地址与老师模板不符，已停止。")
        elif name == OA:
            if value and not hmac.compare_digest(validate_secret(value), key):
                raise SetupError("返回的 OA 身份不一致，已停止。")
        elif value:
            config[name] = validate_secret(value)
    return config

def request(path, key):
    con = http.client.HTTPConnection(HOST, 8001, timeout=12)
    try:
        con.request("GET", "/api/v1/" + path, headers={"Authorization": "Bearer "+validate_secret(key)})
        res = con.getresponse()
        if res.status in (401,403):
            raise SetupError("OA 未接受这个课堂 Key 或权限不足，未更改配置。")
        if path == "kit/env" and res.status in (404, 405, 503):
            return ""
        if res.status != 200:
            raise SetupError(f"课堂服务返回 HTTP {res.status}，未更改配置。")
        return res.read(32768).decode("utf-8-sig")
    finally:
        con.close()

def save(config, dest=FILE):
    data = ''.join(f'{k}={config.get(k,"")}\n' for k in FIELDS)
    parse_config(data, config[OA])
    with tempfile.NamedTemporaryFile(mode="w", dir=dest.parent, delete=False, prefix=".private-", suffix=".env") as tmp:
        os.fchmod(tmp.fileno(), 0o600)
        tmp.write(data)
    os.replace(tmp.name, dest)

def load(dest=FILE):
    if dest.is_symlink() or not dest.is_file() or dest.stat().st_mode & 0o077 or dest.stat().st_uid != os.getuid():
        raise SetupError("未找到本人专用配置，请先运行「配置课堂账号」。")
    raw = dest.read_text(encoding="utf-8")
    key = re.search(r"(?m)^YUNFAN_OA_KEY=(.+)$",raw)
    if not key:
        raise SetupError("还没有 OA Key。")
    return parse_config(raw, key[1])

def configure():
    if not sys.stdin.isatty() or not sys.stdout.isatty():
        raise SetupError("请在自己的 Mac 上双击「配置课堂账号」打开私密输入。")
    print("云帆 Work 1.0   ·   仅限教学模拟账号\n")
    print("本次使用老师的 HTTP 模拟 OA 验证身份并领取课堂配置。传输未加密。")
    print("请勿输入真实业务凭证。输入时屏幕不显示字符，按回车确认，按 Ctrl+C 取消。")
    if FILE.exists():
        current = load()
        if all(current.get(k) for k in FIELDS):
            print("已配置，保留现有账号。")
            return
        config = current
    else:
        key = validate_secret(getpass.getpass("粘贴本人的课堂 OA Key 后回车   ").strip())
        identity = json.loads(request("whoami",key))
        if not isinstance(identity, dict) or not identity.get("工号"):
            raise SetupError("无法核实 OA 身份，未保存。")
        config = parse_config(request("kit/env",key),key)
    if not config.get(KB) or not config.get(MODEL):
        print("课堂未统一发齐密钥，已保留通过验证的配置。其余密钥请向老师领取。")
        save(config)
        for field, title in ((KB, "知识库"),(MODEL, "模型")):
            if not config.get(field):
                extra = getpass.getpass(f"粘贴老师发的{title} Key，没有就按回车暂时跳过   ").strip()
                if extra:
                    config[field] = validate_secret(extra)
    save(config)
    print("配置已保存，回到 Codex 说“配置好了”。" if all(config.get(k) for k in FIELDS) else "配置尚未齐全，回到 Codex 说“缺密钥”。")

if __name__ == "__main__":
    os.umask(0o077)
    try:
        configure()
    except SetupError as exc:
        sys.exit(str(exc))
    except (KeyboardInterrupt,EOFError):
        sys.exit("已取消。")
    except (OSError, http.client.HTTPException, ValueError):
        sys.exit("课堂服务连接失败或返回内容异常，请回到 Codex 排查。")
