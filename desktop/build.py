"""Offline assembly for the pinned Windows distribution. No changes to either input."""
from pathlib import Path
import hashlib, json, os, subprocess, sys, zipfile, shutil, struct, re, io

HERE = Path(__file__).resolve().parent
LOCAL = Path(os.environ['LOCALAPPDATA'])
ORCA = Path(os.getenv('TIDE_ORCA_ROOT', LOCAL / 'Programs/Orca')) / 'resources'
SKY = Path(os.getenv('TIDE_DIVE_ROOT', LOCAL / 'openSkydive'))
OUT = Path(sys.argv[1]).resolve()
RES = OUT / 'resources'
VERSION = '0.3.0'
ASAR = '8598ff14b3bdebc4890fff8d433d8b831b0dc8a0ffcddd076ce6810856400c5f'
ELECTRON = '995589212d0daceb6e37e828dcc565765c343aba9bf2b7acbc4f912c8b1be3b3'
MARK = OUT / 'Tide-build.json'

def digest(b): return hashlib.sha256(b).hexdigest()
def check(test, msg):
    if not test: raise ValueError(msg)

def sync(src, dest, skip):
    check(src.is_dir(),str(src))
    rc = subprocess.call(['robocopy',src,dest,'/E','/XJ','/R:1','/W:1','/MT:2','/NFL','/NDL','/NP','/NJH','/NJS',*skip])
    check(rc < 8, f'Copy failed: {rc} {src}')

def stage():
    check(not OUT.exists() or not any(OUT.iterdir()),'Choose an empty output directory')
    check(digest((ORCA/'app.asar').read_bytes()) == ASAR,'Unsupported Orca distribution')
    cache=LOCAL/'electron/Cache'
    z=Path(os.environ['TIDE_ELECTRON_ZIP']) if 'TIDE_ELECTRON_ZIP' in os.environ else next(cache.glob('*/electron-v45.8.2-win32-x64.zip'))
    check(digest(z.read_bytes())==ELECTRON, 'Unsupported Electron archive')
    check((SKY/'bridge/runtime/BUILD').read_text().strip()=='20261215','Wrong Dive runtime')
    rc=Path(os.environ['TIDE_RCEDIT']) if 'TIDE_RCEDIT' in os.environ else LOCAL/'electron-builder/Cache/winCodeSign/winCodeSign-2.6.0/rcedit-x64.exe'
    print('Extracting Electron 45.8.2',flush=True)
    with zipfile.ZipFile(z) as f:
        for n in f.namelist():
            if n not in ('resources/default_app.asar','version'): f.extract(n,OUT)
    (OUT/'electron.exe').rename(OUT/'Tide.exe')
    (OUT/'LICENSE').rename(OUT/'LICENSE.electron.txt')
    subprocess.run([rc, OUT/'Tide.exe','--set-icon',HERE.parent/'windows/Tide.ico','--set-version-string','CompanyName','hhxpoint','--set-version-string','ProductName','Tide','--set-version-string','FileDescription','Tide · 潮汐','--set-version-string','OriginalFilename','Tide.exe','--set-version-string','InternalName','Tide','--set-file-version',VERSION+'.0','--set-product-version',VERSION+'.0'],check=True)
    print('Copying desktop runtime',flush=True)
    sync(ORCA,RES,['/XD','node-compile-cache','/XF','app.asar','app-update.yml','elevate.exe'])
    print('Copying openSkydive engine',flush=True)
    sync(SKY/'bridge',RES/'dive',['/XD','__pycache__','.git','/XF','*.pyc','*.pyo','.env','.env.*'])
    shutil.copyfile(SKY/'THIRD_PARTY_LICENSES.txt',RES/'dive/THIRD_PARTY_LICENSES.txt')
    for f in ('LICENSE','ORCA-LICENSE.txt','DIVE-LICENSE.txt','NOTICE.md'):
        shutil.copyfile(HERE.parent/f if f=='LICENSE' else HERE/f, OUT/f)
    MARK.write_text(json.dumps(dict(name='Tide',version=VERSION,electron='45.8.2',orca='1.4.324',input=ASAR,openSkydive='0.3.3'),indent=2))
    print('Staged',flush=True)

if __name__=='__main__' and '--stage' in sys.argv: stage()

def exact(text, before, after, count=1):
    check(text.count(before)==count,'Incompatible desktop input: '+before[:55])
    return text.replace(before,after)

def pack():
    check(MARK.is_file() and json.loads(MARK.read_text())['input']==ASAR,'Stage required')
    data=(ORCA/'app.asar').read_bytes()
    check(digest(data)==ASAR,'Desktop input changed')
    _,size,_,length=struct.unpack_from('<4I',data)
    tree=json.loads(data[16:16+length]); start=8+size
    def find(name):
        item=tree
        for segment in name.split('/'): item=item['files'][segment]
        return item
    def source(name):
        item=find(name)
        if item.get('unpacked'):
            raw=(ORCA/'app.asar.unpacked'/name).read_bytes()
        else:
            a=start+int(item['offset']);raw=data[a:a+item['size']]
        check(digest(raw)==item['integrity']['hash'], 'Input hash mismatch: '+name)
        return raw.decode('utf8')
    edits={}
    def put(name, text):
        blob=text.encode() if isinstance(text,str) else text
        item=find(name); block=4194304
        item['integrity']=dict(algorithm='SHA256',hash=digest(blob),blockSize=block,blocks=[digest(blob[i:i+block]) for i in range(0,len(blob),block)])
        if item.get('unpacked'): (RES/'app.asar.unpacked'/name).write_bytes(blob)
        else: edits[name]=blob
        item['size']=len(blob)
    pkg=json.loads(source('package.json'))
    check(pkg['version']=='1.4.324','Unexpected workspace version')
    pkg.update(name='tide',productName='Tide',description='Tide · 潮汐',author='hhxpoint',homepage='https://github.com/hhxpoint/tide',version=VERSION,shortVersion=VERSION,shortVersionWindows=VERSION+'.0')
    pkg.pop('orcaSigningProvider',None)
    put('package.json',json.dumps(pkg,ensure_ascii=False))
    name='out/main/index.js'
    put(name,exact(source(name),"module.exports = require('./main-runtime.js')", "require('./tide.cjs');\nmodule.exports = require('./main-runtime.js')"))
    for file in ('tide.cjs','engine.cjs'):
        name='out/main/'+file;find('out/main')['files'][file]={};put(name,(HERE/file).read_bytes())
    name='out/main/main-runtime.js'
    text=exact(source(name),'e.isDefaultProtocolClient(`orca`)','true /* Tide does not register orca: */')
    put(name,exact(text,'e.setAsDefaultProtocolClient(`orca`)','false'))
    chunks='out/main/chunks/'
    name=chunks+'main-startup-DV4rXSh0.js'
    text=exact(source(name),'var Eb=`Orca`,e8=`com.stablyai.orca`','var Eb=`Tide`,e8=`io.hhxpoint.tide`')
    put(name,text.replace('`Orca`','`Tide`'))
    name=chunks+'main-lazy-backend-ready-BkU6cqcT.js'
    put(name,source(name).replace('`Orca`','`Tide`').replace(' Orca`',' Tide`').replace('`Orca is still running','`Tide is still running'))
    name=chunks+'main-lazy-deferred-rsk_1QQz.js'
    text=source(name)
    for call in ['$.setupAutoUpdater(e,t)','$.checkForUpdates()','$.checkForUpdatesFromMenu(e)','$.applyAutomaticUpdatesSetting()','$.downloadUpdate()','$.quitAndInstall(`manual`)']:
        text=exact(text,call,'void 0',2 if 'applyAutomatic' in call else 1)
    put(name,text)
    name=chunks+'packed-backend-startup-ku44nblI.js'
    text,n=re.subn('phc_[a-zA-Z0-9_-]{18,}','',source(name));check(n==1,'Telemetry binding changed');put(name,text)
    name='out/preload/index.js'
    put(name,source(name)+'\n;(()=>{\n'+(HERE/'preload.js').read_text('utf8').replace('__TIDE_HTML__',json.dumps((HERE/'panel.html').read_text('utf8')))+'\n})();\n')
    name='out/renderer/index.html';put(name,exact(source(name),'<title>Orca</title>','<title>Tide</title>'))
    asset='out/renderer/assets/'
    name=asset+'App-B2mvEcb7.js'
    text=exact(source(name),'children:[Pe,Fe,Ie,Le]','children:[Pe,Fe,window.tideWorkspace&&$.jsx(TideRail,{}),Ie,Le]')
    text=exact(text,'r(`auto.App.5096cbbc86`,`Orca`)','`Tide`',2)
    check(text.count('K.getState()')>=300,'Store binding changed')
    text=exact(text,'s_e=[`workspaces`,`activity`,`tasks`','s_e=[`workspaces`,`activity`,`tide-dive`,`tasks`')
    put(name,text+'\n'+(HERE/'rail.js').read_text('utf8'))
    name=asset+'OnboardingFlow-BM954q-m.js'
    text=exact(source(name),'n(`auto.components.onboarding.OnboardingFlow.a249f81538`,`Orca`)','`Tide`')
    text=exact(text,'n(`auto.components.onboarding.OnboardingFlow.1b5e182e9f`,`Welcome to Orca`)','`Tide · 潮汐`')
    text=exact(text,'$.jsx(`span`,{children:`Tide`})','$.jsx(`span`,{children:`Tide`}),$.jsx(`button`,{type:`button`,title:`Dive · Ctrl+Alt+D`,className:`ml-2 rounded-md border px-2 py-1 text-xs text-muted-foreground hover:bg-accent`,onClick:()=>window.dispatchEvent(new Event(`tide-toggle`)),children:`Dive`})')
    put(name,text)
    ico=(HERE.parent/'windows/Tide.ico').read_bytes();put('resources/build/icon.ico',ico)
    count=struct.unpack_from('<H',ico,4)[0];entries=[struct.unpack_from('<II',ico,14+i*16) for i in range(count)]
    length,offset=max(entries);png=ico[offset:offset+length];check(png.startswith(b'\x89PNG'),'Expected PNG icon')
    for f in ['resources/build/icon.png','resources/icon.png','resources/app-icons/orca-blue.png']:put(f,png)
    shutil.copyfile(HERE/'dictate.py',RES/'dive/tide_dictate.py')
    stream=io.BytesIO()
    def append(tree,prefix):
        for k,entry in tree['files'].items():
            path=prefix+k
            if 'files' in entry: append(entry,path+'/')
            elif not entry.get('unpacked') and 'link' not in entry:
                if path in edits: blob=edits[path]
                else:
                    a=start+int(entry['offset']);blob=data[a:a+entry['size']]
                entry['offset']=str(stream.tell());stream.write(blob)
    append(tree,'');raw=json.dumps(tree,separators=(',',':'),ensure_ascii=False).encode();padding=bytes(-len(raw)%4)
    header=struct.pack('<4I',4,8+len(raw)+len(padding),4+len(raw)+len(padding),len(raw))+raw+padding
    tmp=RES/'tide-next.asar';tmp.write_bytes(header+stream.getvalue());tmp.replace(RES/'app.asar')
    print('Tide',VERSION,digest((RES/'app.asar').read_bytes()))

if __name__=='__main__' and '--stage' not in sys.argv:
    if '--pack' not in sys.argv: stage()
    pack()

