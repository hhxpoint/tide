using System;
using System.IO;
using System.Text;
using System.Diagnostics;
using System.Windows.Forms;
using System.Collections.Generic;
using System.Security.Cryptography;
using System.Web.Script.Serialization;
using System.Threading;
using System.Threading.Tasks;
using System.Reflection;
[assembly:AssemblyTitle("Tide · 安装与回退")]
[assembly:AssemblyVersion("0.3.0.0")]
[assembly:AssemblyCompany("hhxpoint")]
class Setup {
    static readonly string local = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
    static readonly string desktop = Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory);
    static readonly string source = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "Tide-Windows-x64");
    static readonly string baseDir = Path.Combine(local,"Programs","Tide");
    static readonly string install = Path.Combine(baseDir, "0.3.0-"+Core.Id);
    static readonly string exe = Path.Combine(install,"Tide.exe");
    static readonly string link = Path.Combine(desktop,"Tide.lnk");
    static readonly string backup = Path.Combine(baseDir,"Shortcuts-"+Core.Id);
    static readonly Dictionary<string,string> known = new Dictionary<string,string> {
        {"Orca.lnk",Path.Combine(local,"Programs","Orca","Orca.exe")},
        {"openSkydive.lnk",Path.Combine(local,"openSkydive","openskydive.exe")},
        {"Tide · 潮汐.lnk",Path.Combine(baseDir,"0.2.0","Tide.exe")}
    };
    static Form window;
    static Label status;
    static bool silent;
    static string logFile;
    static void Log(string text){
        if(string.IsNullOrEmpty(logFile))return;
        try{File.AppendAllText(logFile,"["+DateTime.Now.ToString("HH:mm:ss")+"] "+text.Replace("\r","").Replace("\n"," | ")+Environment.NewLine,Encoding.UTF8);}catch{}
    }
    static void Check(bool ok,string msg){if(!ok)throw new InvalidOperationException(msg);}
    static void Progress(string message){Log(message);if(window==null)return;window.BeginInvoke(new Action(()=>{status.Text=message;}));}
    static bool Same(string a,string b){return string.Equals(Path.GetFullPath(a),Path.GetFullPath(b),StringComparison.OrdinalIgnoreCase);}
    static string Hash(string file){using(var s=File.OpenRead(file))using(var h=SHA256.Create())return BitConverter.ToString(h.ComputeHash(s)).Replace("-","").ToLowerInvariant();}
    static void Verify(string folder){
        foreach(var p in Core.Files){var path=Path.Combine(folder,p.Key);Check(File.Exists(path)&&Hash(path)==p.Value,"无法校验文件："+p.Key+"。请使用完整的 Tide 目录。");}
    }
    static ProcessStartInfo Hidden(string file,string args,string cwd){
        return new ProcessStartInfo(file,args){WorkingDirectory=cwd,UseShellExecute=false,CreateNoWindow=true,WindowStyle=ProcessWindowStyle.Hidden};
    }
    static void Prepare(){
        Progress("正在核对 Tide 与内置引擎…");Verify(source);
        Directory.CreateDirectory(baseDir);
        Check(!File.Exists(link),"桌面已有其他 Tide.lnk。为避免覆盖，请先检查该快捷方式。");
        if(!Directory.Exists(install)){
            var stage=Path.Combine(baseDir,"Stage-"+Guid.NewGuid().ToString("N"));Directory.CreateDirectory(stage);
            Progress("正在复制客户端、终端和 Dive 引擎…");
            using(var p=Process.Start(Hidden(Path.Combine(Environment.SystemDirectory,"robocopy.exe"),"\""+source+"\" \""+stage+"\" /E /XJ /MT:2 /R:1 /W:1 /NP /NFL /NDL /NJH /NJS",baseDir))){
                if(!p.WaitForExit(600000)){p.Kill();throw new TimeoutException("文件复制超时。未切换快捷方式。");}
                Check(p.ExitCode<8,"复制不完整。请检查磁盘空间。");
            }
            Verify(stage);Directory.Move(stage,install);
        }
        Verify(install);
        var qa=Path.Combine(baseDir,"Checks",Guid.NewGuid().ToString("N"));Directory.CreateDirectory(qa);
        var info=Hidden(exe,"",install);
        info.EnvironmentVariables.Clear();
        string[] names={"TEMP","TMP","SYSTEMROOT","WINDIR","SYSTEMDRIVE","USERNAME","USERPROFILE","APPDATA","LOCALAPPDATA","PUBLIC","PROGRAMDATA","PROGRAMFILES","PROGRAMFILES(X86)","PROGRAMW6432","COMPUTERNAME","PROCESSOR_ARCHITECTURE","NUMBER_OF_PROCESSORS","PATH","PATHEXT","COMSPEC","OS"};
        foreach(var name in names){var value=Environment.GetEnvironmentVariable(name);if(!string.IsNullOrEmpty(value))info.EnvironmentVariables[name]=value;}
        info.EnvironmentVariables["TIDE_QA_DIR"]=qa;
        info.EnvironmentVariables["TIDE_SELF_CHECK"]="1";
        info.EnvironmentVariables["ORCA_BACKGROUND_LAUNCH"]="1";
        info.EnvironmentVariables["ORCA_TELEMETRY_DISABLED"]="1";
        Progress("正在后台验证主界面与两次模拟确认…\r\n不使用模型、麦克风或真实输入。最多 3 分钟。");
        var result=Path.Combine(qa,"Tide-smoke.json");
        using(var p=Process.Start(info)){
            if(!p.WaitForExit(200000)){p.Kill();throw new TimeoutException("启动检查超时。未切换快捷方式。\r\n"+qa);}
            Check(p.ExitCode==0&&File.Exists(result),"启动检查未通过。未切换快捷方式。\r\n检查目录："+qa);
        }
        var data=new JavaScriptSerializer().Deserialize<Dictionary<string,object>>(File.ReadAllText(result));
        Check((bool)data["ok"]&&(bool)data["hidden"]&&(bool)data["isolated"]&&(string)data["code"]=="desktop-and-bridge"&&(string)data["version"]=="0.3.0","工作区或引擎验收未通过。保留原快捷方式。\r\n"+result);
    }
    static dynamic Shell(){return Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell",true));}
    static bool PointsTo(string path,string target){dynamic shell=Shell();dynamic shortcut=shell.CreateShortcut(path);return Same((string)shortcut.TargetPath,target)&&string.IsNullOrWhiteSpace((string)shortcut.Arguments);}
    static void Swap(bool undo){
        Directory.CreateDirectory(backup);
        var moves=new List<KeyValuePair<string,string>>();var done=new Stack<KeyValuePair<string,string>>();
        var now=Guid.NewGuid().ToString("N");
        if(undo){Check(File.Exists(link)&&PointsTo(link,exe),"当前 Tide 快捷方式不是此版本创建的，未回退。");moves.Add(new KeyValuePair<string,string>(link,Path.Combine(backup,"Tide-"+now+".lnk")));}
        foreach(var item in known){
            var old=Path.Combine(desktop,item.Key);var saved=Path.Combine(backup,item.Key);
            var from=undo?saved:old;var to=undo?old:saved;
            if(!File.Exists(from))continue;
            Check(PointsTo(from,item.Value)&&!File.Exists(to),"快捷方式与预期不一致，已保留原状："+item.Key);
            moves.Add(new KeyValuePair<string,string>(from,to));
        }
        if(!undo){
            Check(!File.Exists(link),"已有其他 Tide 快捷方式，未覆盖。");
            var temp=Path.Combine(backup,"New-"+now+".lnk");dynamic shell=Shell();dynamic shortcut=shell.CreateShortcut(temp);
            shortcut.TargetPath=exe;shortcut.WorkingDirectory=install;shortcut.IconLocation=exe+",0";shortcut.Description="Tide · 潮汐 | Workspace + Dive";shortcut.Save();
            Check(PointsTo(temp,exe),"新快捷方式校验失败。");moves.Add(new KeyValuePair<string,string>(temp,link));
        }
        try{
            foreach(var move in moves){ File.Move(move.Key,move.Value);done.Push(move); }
        }catch{
            bool complete=true;
            while(done.Count>0){var move=done.Pop();try{File.Move(move.Value,move.Key);}catch{complete=false;}}
            if(!complete)throw new IOException("部分快捷方式还在备份目录，请手动恢复："+backup);
            throw;
        }
    }
    [STAThread] static void Main(string[] args){
        foreach(var a in args){
            if(a=="--silent")silent=true;
            else if(a.StartsWith("--log="))logFile=a.Substring(6);
        }
        Application.EnableVisualStyles();bool first;
        using(var mutex=new Mutex(true,"Local\\hhxpoint-TideSetup-030",out first)){
            if(!first){Log("another setup is already running");Environment.ExitCode=2;return;}
            if(silent){
                try{
                    bool undo=File.Exists(link)&&PointsTo(link,exe);
                    Log(undo?"mode=undo":"mode=install");
                    if(undo){Swap(true);Log("OK undo");}
                    else{Prepare();Swap(false);Log("OK install "+install);}
                    Environment.ExitCode=0;
                }catch(Exception e){Log("FAIL "+e.Message);Environment.ExitCode=1;}
                return;
            }
            try{
                bool undo=File.Exists(link)&&PointsTo(link,exe);
                string ask=undo?"要恢复之前的桌面快捷方式吗？\r\n仅切换入口，不删除 Tide 或项目数据。":"安装 Tide · 潮汐 0.3.0 本地预览版？\r\n\r\n需要约 1.5 GB 空间。验证通过后，桌面仅保留新的 Tide 入口。原 Orca、openSkydive 与 Tide 0.2.0 的快捷方式将移入备份，不卸载应用或迁移账号。\r\n\r\n再次运行本程序可恢复原入口。";
                if(MessageBox.Show(ask,"Tide · 潮汐",MessageBoxButtons.YesNo,MessageBoxIcon.Question,MessageBoxDefaultButton.Button2)!=DialogResult.Yes)return;
                if(undo){Swap(true);MessageBox.Show("已恢复之前的桌面入口。","Tide");return;}
                window=new Form{Text="Tide · 安装与验证",Width=430,Height=145,ControlBox=false,StartPosition=FormStartPosition.CenterScreen,FormBorderStyle=FormBorderStyle.FixedDialog};
                status=new Label{Left=20,Top=16,Width=380,Height=48,Text="正在准备…"};window.Controls.Add(status);
                window.Controls.Add(new ProgressBar{Left=20,Top=69,Width=370,Height=8,Style=ProgressBarStyle.Marquee});
                window.Shown+=async (s,e)=>{
                    try{await Task.Run((Action)Prepare);Swap(false);MessageBox.Show(window,"验证通过。请双击桌面 Tide。\r\n打开 Dive：Ctrl + Alt + D。\r\n\r\n备份："+backup,"Tide · 已安装");}
                    catch(Exception er){MessageBox.Show(window,er.Message,"Tide · 未完成",MessageBoxButtons.OK,MessageBoxIcon.Warning);}
                    finally{window.Close();}
                };Application.Run(window);
            }catch(Exception e){MessageBox.Show(e.Message,"Tide · 未完成",MessageBoxButtons.OK,MessageBoxIcon.Warning);}
        }
    }
}
