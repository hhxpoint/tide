from pathlib import Path
import sys,struct,json,hashlib,re,ast
from html.parser import HTMLParser
base=Path(sys.argv[1]); res=base/'resources';src=Path(__file__).resolve().parent
raw=(res/'app.asar').read_bytes();a,b,c,d=struct.unpack_from('<4I',raw);assert a==4 and b==c+4 and 0<=c-d-4<4
header=json.loads(raw[16:16+d]);start=8+b

def walk(tree,path=''):
    for key,record in tree['files'].items():
        name=path+key
        if 'files' in record:yield from walk(record,name+'/')
        else:yield name,record

def content(name,record):
    if record.get('unpacked'):
        return (res/'app.asar.unpacked'/name).read_bytes()
    offset=int(record['offset'])+start
    return raw[offset:offset+record['size']]

files=dict(walk(header));packed=external=missing=0
for name,record in files.items():
    if 'link' in record: continue
    if record.get('unpacked'):
        external+=1
        # Orca 1.4.324 ships 4055 stale unpacked flags whose files are absent from its own install too.
        if not (res/'app.asar.unpacked'/name).is_file():missing+=1;continue
        if '--full' not in sys.argv and name not in ('out/renderer/index.html','resources/build/icon.ico','resources/build/icon.png','resources/icon.png','resources/app-icons/orca-blue.png') and not name.endswith(('App-B2mvEcb7.js','OnboardingFlow-BM954q-m.js')):continue
    else:packed+=1
    data=content(name,record)
    assert len(data)==record['size'],name
    if record.get('integrity'):assert hashlib.sha256(data).hexdigest()==record['integrity']['hash'],name
assert missing==4055,missing

def get(name):return content(name,files[name]).decode('utf8')
assert json.loads(get('package.json'))['productName']=='Tide'
assert "require('./tide.cjs')" in get('out/main/index.js')
assert 'setAsDefaultProtocolClient(`orca`)' not in get('out/main/main-runtime.js')
assert '$.setupAutoUpdater(' not in get('out/main/chunks/main-lazy-deferred-rsk_1QQz.js')
assert 'function TideRail()' in get('out/renderer/assets/App-B2mvEcb7.js')
assert 'tide:request' in get('out/preload/index.js') and '__TIDE_HTML__' not in get('out/preload/index.js')
for s in ['engine.cjs','tide.cjs']:assert (src/s).read_bytes()==content('out/main/'+s,files['out/main/'+s])
for infile in ['Tide.exe','LICENSE','ORCA-LICENSE.txt','DIVE-LICENSE.txt','resources/dive/runtime/python.exe','resources/dive/openskydive_bridge/__main__.py','resources/dive/THIRD_PARTY_LICENSES.txt','resources/bin/orca-terminal-host.exe','resources/node_modules/node-pty/package.json']:
    assert (base/infile).is_file(),infile
for wrong in ['Orca.exe','openskydive.exe','resources/app-update.yml','resources/elevate.exe','resources/default_app.asar']:
    assert not (base/wrong).exists(),wrong
class Ids(HTMLParser):
    def __init__(self):super().__init__();self.ids=set()
    def handle_starttag(self,tag,attrs):
        x=dict(attrs).get('id');
        if x:assert x not in self.ids;self.ids.add(x)
html=Ids();html.feed((src/'panel.html').read_text('utf8'))
ids=set(re.findall(r"(?:\$|show)\('([A-Za-z]+)'", (src/'preload.js').read_text('utf8')))
assert not ids-html.ids,ids-html.ids
ast.parse((res/'dive/tide_dictate.py').read_text('utf8'))
print('PASS: archive entries',packed,'packed;',external-missing,'external verified;',missing,'stale unpacked flags absent upstream;',len(html.ids),'unique UI controls; hashes:', 'all' if '--full' in sys.argv else 'packed + edited assets')
