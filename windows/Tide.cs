using System;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Reflection;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Markup;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using System.Security.Cryptography;
using System.Text;
using System.Web.Script.Serialization;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Globalization;
[assembly: AssemblyTitle("Tide · 潮汐")]
[assembly: AssemblyCompany("hhxpoint")]
[assembly: AssemblyVersion("0.2.0.0")]
[assembly: AssemblyDescription("Tide • Orca workspace and supervised Windows verification")]
internal static partial class Tide {
    static readonly string Local = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
    static readonly string Orca = Path.Combine(Local, @"Programs\Orca\Orca.exe");
    static readonly string Cli = Path.Combine(Local, @"Programs\Orca\resources\bin\orca.exe");
    static readonly string Sky = Path.Combine(Local, @"openSkydive\openskydive.exe");
    const string Pin = "f3010856feb101850453b41d1c9b9fecb366b08e31476244b3ee9409088e00dc";
    [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr h);
    [DllImport("user32.dll")] static extern bool ShowWindowAsync(IntPtr h,int cmd);
    [DllImport("user32.dll")] static extern bool IsIconic(IntPtr h);
    static Window window;
    static FrameworkElement home;
    static T Find<T>(string name) where T:class {return (T) (home==null ? window.FindName(name) : home.FindName(name) ?? window.FindName(name));}
    static void Tell(string s){Find<TextBlock>("Notice").Text=s;}
    static void Start(string file) {
        Process.Start(new ProcessStartInfo(file){UseShellExecute=false, WorkingDirectory=Path.GetDirectoryName(file)});
    }
    static bool Verified() {
        if(!File.Exists(Sky))return false;
        using(var s=File.OpenRead(Sky)) using(var h=SHA256.Create())
          return BitConverter.ToString(h.ComputeHash(s)).Replace("-","").ToLowerInvariant()==Pin;
    }
    sealed class Status {public string name {get;set;} public string status {get;set;} }
    sealed class Problem {public string code {get;set;} }
    sealed class Response {public bool ok {get;set;} public Problem error {get;set;} public Status[] checks {get;set;} }
    static async Task<Response> Run(string file,string args,int timeout) {
        var psi=new ProcessStartInfo(file,args){UseShellExecute=false,CreateNoWindow=true,WorkingDirectory=Path.GetDirectoryName(file),RedirectStandardOutput=true,RedirectStandardError=true, StandardOutputEncoding=Encoding.UTF8};
        using(var p=Process.Start(psi)) {
            var output=p.StandardOutput.ReadToEndAsync();var errors=p.StandardError.ReadToEndAsync();
            if(!await Task.Run(()=>p.WaitForExit(timeout))) {try {p.Kill();}catch{} throw new TimeoutException();}
            await Task.WhenAll(output,errors);
            return new JavaScriptSerializer().Deserialize<Response>(output.Result);
        }
    }
    static async Task<string> OpenPanel() {
        if(!File.Exists(Cli)||!File.Exists(Orca))return "请先安装 Orca 1.4.324，安装后重新打开 Tide。";
        var result=await Run(Cli,"plugin open local.tide --panel tide --environment local --json",25000);
        if(!result.ok && result.error!=null && (result.error.code=="runtime_unavailable" || result.error.code=="runtime_not_running")) {
            Start(Orca);
            for(int i=0;i<9;i++) {
                await Task.Delay(1800+i*400);
                result=await Run(Cli,"plugin open local.tide --panel tide --environment local --json",22000);
                if(result.ok || (result.error!=null && !result.error.code.StartsWith("runtime_")))break;
            }
        }
        if(result.ok)return null;
        var code=result.error==null?"unknown":result.error.code;
        if(code=="no_workspace")return "请在 Orca 里打开一个本地工作区，离开全屏设置页，再点「进入 Tide 工作台」。";
        if(code.StartsWith("runtime_"))return "Orca 还没有就绪，请打开 Orca 并等待启动完成，再试一次。";
        return "未能打开面板（"+code+"）。可直接使用「本地工作台」。侧栏需另行审阅并授权 local.tide，详见使用指南。";
    }
    static void Foreground() {
        foreach(var p in Process.GetProcessesByName("Orca"))using(p){
            var h=p.MainWindowHandle;if(h==IntPtr.Zero)continue;
            if(IsIconic(h))ShowWindowAsync(h,9);
            SetForegroundWindow(h);return;
        }
    }
    static void ActionButton(string name,Func<Task> action) {
        var btn=Find<Button>(name);
        btn.Click+=async (sender,e)=>{
            var names=new[]{"Enter","Panel","Doctor","OpenOrca","OpenSky"};
            foreach(var n in names)Find<Button>(n).IsEnabled=false;
            try {await action();}
            catch(TimeoutException){Tell("检查超时。请等待引擎就绪，再试一次。本次没有派发任务。");}
            catch(Exception){Tell("未能连接。请检查当前用户的安装位置及版本，或查看使用指南。");}
            finally{foreach(var n in names)Find<Button>(n).IsEnabled=true;}
        };
    }
    static async Task Diagnose() {
        Tell("正在校验本机桌面引擎和模型配置，冷启动可能需要两分钟。不会调用云模型或开麦。");
        if(!await Task.Run(()=>Verified())){Tell("缺少兼容的 openSkydive 0.3.3 或程序已变化。可继续使用手动验收。");return;}
        var r=await Run(Sky,"--doctor --json",170000);
        if(r==null||r.checks==null)throw new InvalidDataException();
        bool key=r.checks.Any(x=>x.name=="model_key" && x.status=="ok");
        bool runtime=r.checks.Any(x=>x.name=="agent_runtime" && x.status=="ok");
        Find<TextBlock>("SkyState").Text=runtime?(key?"配置已检测":"待配模型"):"需检查运行时";
        Tell((runtime?"运行时正常。":"运行时未就绪，请稍后重试。")+(key?"检测到模型配置，未测试云端。":"请在 Models 设置模型，或使用手动记录。")+"在 Privacy and safety 中启用 MCP 后，在 Tide 的桌面页测试连接。");
    }
    static void Paint(){
        var c=Find<Canvas>("Sea");
        for(int j=0;j<23;j++){
            double t=j/22.0;var line=new System.Windows.Shapes.Path();
            line.Stroke=new SolidColorBrush(Color.FromArgb((byte)(198-j*6),101,219,201));line.StrokeThickness=j==0?1.85:1;
            string d=String.Format(CultureInfo.InvariantCulture,"M0 {0} C106 {1} 126 {2} 211 {3} S316 {4} 357 {5}",162+22*t,157+14*t,64+143*t,87+85*t,154+32*t,106+70*t);
            line.Data=Geometry.Parse(d); c.Children.Add(line);
        }
        using(var res=Assembly.GetExecutingAssembly().GetManifestResourceStream("Tide.ico")) {
            var dec=new IconBitmapDecoder(res,BitmapCreateOptions.None, BitmapCacheOption.OnLoad);
            Find<Image>("Brand").Source=dec.Frames.Last();window.Icon=dec.Frames.Last();
        }
        Find<TextBlock>("OrcaState").Text=File.Exists(Cli)?"Orca 已安装":"未安装";
        Find<TextBlock>("SkyState").Text=File.Exists(Sky)?"已安装 · 待检查":"未安装";
        Tell("本地工作台无需密钥或插件，不会自动操作电脑。Orca 侧栏是可选扩展，需单独审阅并授权。");
    }
    [STAThread] static int Main(string[] args) {
        try {
            if(args.Length==1 && args[0]=="--check-panel")return OpenPanel().GetAwaiter().GetResult()==null?0:2;
            var app=new Application();using(var res=Assembly.GetExecutingAssembly().GetManifestResourceStream("Shell.xaml"))window=(Window)XamlReader.Load(res);
            Paint(); home=(FrameworkElement)window.Content; SetupDesk();
            if(args.Length==1 && (args[0]=="--preview"||args[0]=="--preview-desk")) {
                if(args[0]=="--preview-desk"){window.Content=desk; SelectTemplate(0);}
                var g=(FrameworkElement)window.Content;g.Measure(new Size(790,536));g.Arrange(new Rect(0,0,790,536));g.UpdateLayout();
                var bmp=new RenderTargetBitmap(790,536,96,96,PixelFormats.Pbgra32);var scene=new DrawingVisual();
                using(var dc=scene.RenderOpen()){dc.DrawRectangle(window.Background,null,new Rect(0,0,790,536));dc.DrawRectangle(new VisualBrush(g),null,new Rect(0,0,790,536));}
                bmp.Render(scene);var enc=new PngBitmapEncoder();enc.Frames.Add(BitmapFrame.Create(bmp));using(var file=File.Create(args[0]=="--preview"?"shell-preview.png":"desk-preview.png"))enc.Save(file);return 0;
            }
            Find<Button>("Enter").Click+=(sender,e)=>{window.Content=desk;Box("Task").Focus();};
            ActionButton("Panel",async ()=>{
                Tell("正在打开本机 Orca 工作区和 Tide 侧栏…");var error=await OpenPanel();
                if(error!=null){Tell(error);return;}
                Tell("Tide 已在 Orca 侧栏打开。");Foreground();window.WindowState=WindowState.Minimized;
            });
            ActionButton("OpenSky",async ()=>{if(!await Task.Run(()=>Verified())){Tell("桌面引擎缺失或版本变化。已阻止启动，请核对 0.3.3 安装包。");return;} Start(Sky); Tell("已请求打开 openSkydive，请在系统托盘查看。没有派发任务。");});
            ActionButton("OpenOrca",()=>{Start(Orca);Tell("请在 Orca 选定本地工作区，粘贴并确认编码任务。");return Task.FromResult(0);});
            ActionButton("Doctor",Diagnose);
            ActionButton("Help",()=>{Process.Start(new ProcessStartInfo("https://hhxpoint.github.io/work/tide/"){UseShellExecute=true});return Task.FromResult(0);});
            if(args.Length==1 && args[0]=="--self-test"){
                Find<Button>("Enter").RaiseEvent(new RoutedEventArgs(Button.ClickEvent));
                if(window.Content!=desk)return 4;
                Field<Button>("Back").RaiseEvent(new RoutedEventArgs(Button.ClickEvent));
                if(window.Content!=home)return 5;
                return ExerciseDesk();
            }
            return app.Run(window);
        } catch(Exception e){
            if(args.Length>0){Console.Error.WriteLine(e.ToString());return 3;}
            MessageBox.Show("无法启动 Tide，请核对 Windows .NET Framework 4.8 及安装文件。","Tide · 潮汐");return 1;
        }
    }
}
