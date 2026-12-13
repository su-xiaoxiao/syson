"""Overlay static reader assets on a local SysON distribution. Never edits the input."""
from pathlib import Path
from zipfile import ZipFile, ZIP_STORED, ZIP_DEFLATED
import base64
import hashlib
import io
import json
import sys
import tarfile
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
with ZipFile(work/'base.jar') as old, ZipFile(bundle,'w') as new:
    frontend, = [n for n in old.namelist() if '/lib/syson-frontend-' in n and n.endswith('.jar')]
    for entry in old.infolist():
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
                    dst.writestr(item,b)
                for name, payload in assets.items():
                    dst.writestr('static/reader/'+name,payload)
            data = mem.getvalue()
            entry.compress_type = ZIP_STORED
        new.writestr(entry,data)
with ZipFile(bundle) as check:
    if check.testzip() is not None:
        raise ValueError('JAR CRC failed')
    with ZipFile(io.BytesIO(check.read(frontend))) as fe:
        if fe.read('static/index.html').count(b'/reader/start.js') != 1:
            raise ValueError('Invalid entry')
        for name, payload in assets.items():
            if payload != fe.read('static/reader/'+name):
                raise ValueError(name)
(out/'Dockerfile').write_text('FROM syson-zh:latest\nCOPY syson-application.jar /syson-application.jar\n','utf8')
print('Verified',len(assets),'assets in',bundle)
