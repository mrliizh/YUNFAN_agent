"""Build a clean Vercel bundle from the named web sources and the active desktop product."""
import json
import re
import sys
from pathlib import Path

web = Path(__file__).resolve().parent
root = web.parent
src = root / 'Yunfan-Work-Standard'
guard = src / 'plugins/yunfan-write-guard'
files = {}

def put(name, content):
    if re.search(r'(?:yf_|sk-|wk-|gh[pousr]_|github_pat_)[A-Za-z0-9._-]{12,}|/Users/|\bYF\d{4}\b|\b[A-Z]{2}-\d{8}-\d{3,}\b|BEGIN (?:RSA |OPENSSH )?PRIVATE KEY', content):
        raise ValueError('请核实来源 ' + name)
    files[name] = content

def js(name, value):
    return 'export const ' + name + '=' + json.dumps(value, ensure_ascii=False, indent=1) + ';\n'

version = (root/'VERSION').read_text().strip()
if not re.fullmatch(r'\d+\.\d+\.\d+(?:[+-][a-z0-9.-]+)?', version):
    raise ValueError('无效版本')
put('public/version.js', js('release', version))
for name in ('api/export.js','api/work.js','lib/agent.js','lib/identity.js','package-lock.json','package.json',
             'public/app.js','public/index.html','public/sail.svg','public/work.css','public/login.css',
             'public/horizon.svg','public/check.js','vercel.json'):
    put(name, (web/'site'/name).read_text().replace('__VERSION__',version))

brand = (src/'plugins/yunfan-brand/client.js').read_text()
assets = ''
for key in ['I','CHIPS','SUGGESTIONS']:
    data = re.search(r'    const '+key+r' = ([\[{].*?\n    [\]}]);',brand,re.S)[1]
    assets += 'export const '+key+'='+data+';\n'
put('public/brand.js',assets)
put('public/cards.css',':root{\n  --yf-ink:'+brand.split('  --yf-ink:',1)[1].split('}',1)[0]+'}\n.yf-home{display:block;'+brand.split('.yf-home{display:block;',1)[1].split('[class*="_composerHero"]',1)[0])
put('public/office.js',(guard/'office.js').read_text())
put('public/discount.js',(guard/'discount.js').read_text().split('// Command-line continuation',1)[0])
policy = (guard/'read-policy.js').read_text()
# Only pure evidence functions are browser-compatible. Fail closed on layout changes.
evidence = policy[policy.index('const normalize='):policy.index('function unpack(')] + policy[policy.index('export function identified('):policy.index('const evidence=')]
put('public/evidence.js',evidence)
skills = {}
for key in ['analysis','forms','policy','redlines','templates','travel']:
    skills[key] = (src/'home/skills'/('yunfan-'+key)/'SKILL.md').read_text().split('---',2)[2].strip()
put('lib/skills.js',js('skills',skills))
out = Path(sys.argv[1]).resolve()
out.mkdir(mode=0o700,parents=True,exist_ok=False)
for name, body in files.items():
    f = out/name
    f.parent.mkdir(exist_ok=True)
    f.write_text(body)
print(f'云帆 Work {version} · 已生成 {len(files)} 个发布文件')
