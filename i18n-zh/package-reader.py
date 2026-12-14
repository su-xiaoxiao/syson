"""Overlay reader assets and optionally the Studio read API. Never edits the input."""
from pathlib import Path
from zipfile import ZipFile, ZIP_STORED, ZIP_DEFLATED
import base64
import hashlib
import io
import json
import re
import subprocess
import sys
import tarfile
import tempfile
import urllib.request

root = Path(__file__).resolve().parents[1]
source = root / 'frontend/syson/public/reader'
work = Path(sys.argv[1]).resolve()
package = json.loads((root/'package-lock.json').read_text('utf8'))['packages']['node_modules/elkjs']
cache = work / 'elk.tgz'
if not cache.exists():
    with urllib.request.urlopen(package['resolved'], timeout=60) as r:
        cache.write_bytes(r.read())
digest = 'sha512-' + base64.b64encode(hashlib.sha512(cache.read_bytes()).digest()).decode()
if digest != package['integrity']:
    raise ValueError('elkjs digest mismatch')
assets = {p.name:p.read_bytes() for p in source.iterdir() if p.suffix in ('.css','.js','.html')}
start_url = b'/reader/start.js?v=' + hashlib.sha256(assets['start.js']).hexdigest()[:16].encode()
with tarfile.open(cache) as t:
    for name in ('lib/elk-api.js','lib/elk-worker.min.js','LICENSE.md'):
        assets[Path(name).name] = t.extractfile('package/'+name).read()
for name, data in assets.items():
    data.decode('utf8')
    if b'\x00' in data:
        raise ValueError('Invalid asset '+name)
out = work / 'image'
out.mkdir(exist_ok=True)
bundle = out/'syson-application.jar'
controller = 'org/eclipse/syson/studio/StudioReadController'

def compile_api(old):
    # Compile against the actual distribution, rather than a separate Maven dependency tree.
    src = root / 'backend/application/syson-application/src/main/java' / (controller+'.java')
    with tempfile.TemporaryDirectory(dir=work) as temp:
        for name in old.namelist():
            if name.startswith('BOOT-INF/lib/') and name.endswith('.jar'):
                (Path(temp) / Path(name).name).write_bytes(old.read(name))
        subprocess.run(['javac','-proc:none','--release','21','-encoding','UTF-8',
                        '-cp',str(Path(temp)/'*'),'-d',temp,str(src)],check=True)
        return (Path(temp) / (controller+'.class')).read_bytes()

with ZipFile(work/'base.jar') as old, ZipFile(bundle,'w') as new:
    frontend, = [n for n in old.namelist() if '/lib/syson-frontend-' in n and n.endswith('.jar')]
    api_path = 'BOOT-INF/classes/'+controller+'.class'
    api = compile_api(old) if '--studio-api' in sys.argv[2:] else None
    for entry in old.infolist():
        if api and entry.filename == api_path:
            continue
        data = old.read(entry)
        if entry.filename == frontend:
            mem = io.BytesIO()
            with ZipFile(io.BytesIO(data)) as z, ZipFile(mem,'w',compression=ZIP_DEFLATED) as dst:
                for item in z.infolist():
                    if item.filename.startswith('static/reader/'):
                        continue
                    b = z.read(item)
                    if item.filename == 'static/index.html':
                        if b'</body>' not in b:
                            raise ValueError('No HTML entry point')
                        if b'/reader/start.js' not in b:
                            b = b.replace(b'</body>',b'<script type="module" src="/reader/start.js"></script></body>')
                        # Browsers may reuse the entry module even when the HTML is revalidated.
                        b = re.sub(rb'/reader/start\.js(?:\?v=[0-9a-f]+)?(?=")', start_url, b)
                    dst.writestr(item,b)
                for name, payload in assets.items():
                    dst.writestr('static/reader/'+name,payload)
            data = mem.getvalue()
            entry.compress_type = ZIP_STORED
        new.writestr(entry,data)
    if api:
        new.writestr(api_path,api)
with ZipFile(bundle) as check:
    if api and check.read(api_path) != api:
        raise ValueError('Invalid Studio API')
    if check.testzip() is not None:
        raise ValueError('JAR CRC failed')
    with ZipFile(io.BytesIO(check.read(frontend))) as fe:
        index = fe.read('static/index.html')
        if index.count(b'/reader/start.js') != 1 or start_url not in index:
            raise ValueError('Invalid entry')
        for name, payload in assets.items():
            if payload != fe.read('static/reader/'+name):
                raise ValueError(name)
(out/'Dockerfile').write_text('FROM syson-zh:latest\nCOPY syson-application.jar /syson-application.jar\n','utf8')
print('Verified',len(assets),'assets in',bundle)
