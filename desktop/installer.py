"""Compile the per-build, current-user installer; it never runs during packaging."""
import hashlib,os,sys,subprocess,json,tempfile
from pathlib import Path
folder=Path(sys.argv[1]).resolve();src=Path(__file__).resolve().parent
names=['Tide.exe','resources/app.asar','resources/dive/runtime/python.exe','resources/dive/runtime/python312.dll','resources/dive/tide_dictate.py','resources/dive/openskydive_bridge/__main__.py','resources/dive/openskydive_bridge/gate.py','resources/dive/openskydive_bridge/arbiter.py','resources/dive/openskydive_bridge/scope.py','resources/dive/openskydive_bridge/hands_off.py','resources/app.asar.unpacked/out/renderer/index.html','resources/app.asar.unpacked/out/renderer/assets/App-B2mvEcb7.js','resources/app.asar.unpacked/out/renderer/assets/OnboardingFlow-BM954q-m.js','resources/bin/orca-terminal-host.exe','resources/bin/orca-sidecar.exe']
values={k:hashlib.sha256((folder/k).read_bytes()).hexdigest() for k in names}
code='using System.Collections.Generic;static class Core {public const string Id="'+values['resources/app.asar'][:12]+'";public static readonly Dictionary<string,string> Files=new Dictionary<string,string>{'+','.join('{"'+n+'","'+v+'"}' for n,v in values.items())+'};}'
exe=folder.parent/'Install-Tide.exe'
with tempfile.TemporaryDirectory() as td:
    binding=Path(td)/'Core.cs';binding.write_text(code,encoding='utf8')
    csc=Path(os.environ['WINDIR'])/'Microsoft.NET/Framework64/v4.0.30319/csc.exe'
    subprocess.run([csc,'/nologo','/target:winexe','/platform:x64','/optimize+','/codepage:65001','/out:'+str(exe),'/win32icon:'+str(src.parent/'windows/Tide.ico'),'/reference:Microsoft.CSharp.dll','/reference:System.Windows.Forms.dll','/reference:System.Web.Extensions.dll','/reference:System.Drawing.dll',src/'Setup.cs',binding],check=True)
values={'Install-Tide.exe':hashlib.sha256(exe.read_bytes()).hexdigest(),**{'Tide-Windows-x64/'+k:v for k,v in values.items()}}
(folder.parent/'SHA256SUMS.txt').write_text(''.join(v+'  '+k+'\n' for k,v in values.items()),encoding='utf8')
print('Installer compiled; core files pinned:',len(names))
