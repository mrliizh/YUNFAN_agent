"""从冻结标签导出产品。只有显式允许的文件会进入发行包。"""
from pathlib import Path as P
import hashlib, io, json, os, re, subprocess, sys, tarfile
HERE = P(__file__).resolve().parent
TAGS = {"1.0":"3fb1a63470364ee4ed5bb5632f651c2b6d7974db",
        "2.0":"e5a862a2f6ee6b8858156709f2f475d45622f8cd",
        "2.1":"4ebabea08293892d619a0e0f35c9595be5037c43"}
KB = "3c91233ab69944128c1cf0d3ed2c16ef77fbf33d397fafd5e1e3734037b687fe"
NPM = "https://registry.npmjs.org/@wxg-prc-cpg/dsh-weknora/-/dsh-weknora-0.1.0.tgz"
def check(test, reason):
    if not test: raise SystemExit(reason)
def git(*args):
    return subprocess.check_output(["git","-c","core.quotepath=false",*args])
def sha(p):
    h=hashlib.sha256()
    with p.open("rb") as f:
        for chunk in iter(lambda:f.read(2**20),b""): h.update(chunk)
    return h.hexdigest()
def scan(data,name):
    check(not re.search(rb'(/Users/|/private/tmp/|github_pat_|gh[pousr]_[A-Za-z0-9_]{22}|(?:sk-|yf_)[A-Za-z0-9_-]{16,}|-----BEGIN [A-Z ]*PRIVATE KEY|(?m:^[A-Z0-9_]+_KEY=[^\s]+))', data), "检查敏感字段 "+name)
    check(".." not in P(name).parts and not P(name).is_absolute() and not set(P(name).parts)&{"办公区","sessions","storages",".git","node_modules","yunfan.env",".runtime"} and not name.endswith((".log",".env",".pem",".key")),"禁止的打包路径 "+name)
def product(v,out):
    commit=TAGS[v]
    check(git("rev-parse",f"v{v}^{{commit}}").decode().strip()==commit,"标签变动")
    base="云帆Work-2.1/Yunfan-Work-Standard/" if v=="2.1" else ""
    files={}
    patterns=[r'plugins/yunfan-(brand|write-guard)/[\w.-]+\.(js|json|yml)',r'home/profiles/(yunfan|desktop)/(package\.json|cordis(\.patch)?\.yml)',r'home/skills/yunfan-[\w-]+/SKILL\.md']
    if v=="1.0": patterns.extend([r'agents/(lead|policy|approval)\.md',r'config/cordis.patch.yml',r'scripts/(profile|office)\.py'])
    for full in git("ls-tree","-r","-z","--name-only",commit).decode().strip("\0").split("\0"):
        if not full.startswith(base):continue
        rel=full[len(base):]
        if any(re.fullmatch(p,rel) for p in patterns):
            files["app/"+rel]=git("show",commit+":"+full)
    check(len([x for x in files if x.endswith("/SKILL.md")])==(3 if v=="1.0" else 6),"技能数量异常")
    with tarfile.open(out/"weknora.tgz","r:gz") as tg:
        for obj in tg:
            if not obj.isfile():continue
            rel=obj.name.removeprefix("package/")
            if rel.startswith("dist/") and rel.endswith(".js") or rel in ("package.json","cordis.patch.yml","LICENSE"):
                files["app/plugins/weknora/"+rel]=tg.extractfile(obj).read()
    lic=git("show","v2.0:THIRD_PARTY_LICENSE.txt").decode()
    files["WeKnora-LICENSE.txt"]=lic.replace("Copyright (c) 2026 DeepSeek","@wxg-prc-cpg/dsh-weknora 0.1.0 · WeKnora contributors").encode()
    files["VERSION"]=(v+"\n").encode()
    files["run.py"]=(HERE/"run.py").read_bytes()
    files["yunfan"]=(HERE/"yunfan").read_bytes()
    files["README.md"]=(HERE/"guide.md").read_text().replace("@VERSION@",v).replace("@COMMIT@",commit).replace("@PORT@",{"1.0":"3090","2.0":"3091","2.1":"3092"}[v]).encode()
    meta=dict(version=v,tag="v"+v,commit=commit,platform="macOS-arm64",flavor="cli-web",
              sharedHost=dict(name="DeepSeek Harness",supported=["0.3.0-rc.1","0.3.0-rc.2","0.3.0-rc.4"],included=False),plugin=dict(version="0.1.0",url=NPM,sha256=KB),
              sha256={n:hashlib.sha256(b).hexdigest() for n,b in files.items()})
    files["manifest.json"]=(json.dumps(meta,indent=2,ensure_ascii=False)+"\n").encode()
    return files
def build(v,out):
    files=product(v,out)
    prefix=f"Yunfan-Work-{v}-macOS-arm64"
    archive=out/(prefix+".tar.xz")
    epoch=int(git("show","-s","--format=%ct",TAGS[v]))
    with tarfile.open(archive,"w:xz",format=tarfile.PAX_FORMAT,preset=6) as tg:
        for name,data in sorted(files.items()):
            scan(data,name)
            entry=tarfile.TarInfo(prefix+"/"+name)
            entry.size=len(data)
            entry.mode=0o755 if name=="yunfan" else 0o644
            entry.mtime=epoch
            tg.addfile(entry,io.BytesIO(data))
    digest=sha(archive)
    (out/(archive.name+".sha256")).write_text(digest+"  "+archive.name+"\n")
    print(v,len(files),"files",archive.stat().st_size,"bytes",digest,flush=True)
if __name__=="__main__":
    os.umask(0o077)
    out=P(sys.argv[1]).resolve()
    check(sha(out/"weknora.tgz")==KB, "下载内容与锁定哈希不一致")
    for v in sys.argv[2:] or TAGS: build(v,out)
