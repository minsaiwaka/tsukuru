using System;
using System.Diagnostics;
using System.IO;
using System.Drawing;
using System.Runtime.InteropServices;
using System.Windows.Forms;
using System.Threading.Tasks;
using System.Text;
using System.Linq;
using Microsoft.Web.WebView2.WinForms;
using Microsoft.Web.WebView2.Core;

internal sealed class Desktop : Form {
 readonly WebView2 web=new WebView2();
 readonly Timer poll=new Timer{Interval=350};
 readonly string placement=Path.Combine(Bootstrap.Root,"window.txt");
 readonly string[] args;
 Process backend;
 bool closed,loaded;
 string origin;
 IntPtr smallMark,largeMark;
 [DllImport("user32.dll")]static extern uint GetDpiForWindow(IntPtr hwnd);
 [DllImport("user32.dll")]static extern int GetSystemMetricsForDpi(int index,uint dpi);
 [DllImport("user32.dll")]static extern IntPtr SendMessage(IntPtr hwnd,uint msg,IntPtr wParam,IntPtr lParam);
 [DllImport("user32.dll")]static extern bool DestroyIcon(IntPtr icon);
 void SetMark(int kind,int size,ref IntPtr owned){
  using(var bmp=Mark.BitmapAt(size)){
   IntPtr next=bmp.GetHicon();
   SendMessage(Handle,0x80,new IntPtr(kind),next);
   if(owned!=IntPtr.Zero)DestroyIcon(owned);
   owned=next;
  }
 }
 void UpdateMarks(){
  if(IsDisposed||!IsHandleCreated)return;
  uint dpi=GetDpiForWindow(Handle);
  SetMark(0,GetSystemMetricsForDpi(49,dpi),ref smallMark);
  SetMark(1,GetSystemMetricsForDpi(11,dpi),ref largeMark);
 }
 protected override void WndProc(ref Message m){
  base.WndProc(ref m);
  if(m.Msg==0x2E0&&IsHandleCreated)BeginInvoke(new Action(UpdateMarks));
 }
 protected override void OnHandleDestroyed(EventArgs args){
  base.OnHandleDestroyed(args);
  if(smallMark!=IntPtr.Zero)DestroyIcon(smallMark);
  if(largeMark!=IntPtr.Zero)DestroyIcon(largeMark);
  smallMark=largeMark=IntPtr.Zero;
 }
 public Desktop(string[] argv){
  args=argv;
  Text="Tsukuru";
  Shown+=(o,e)=>UpdateMarks();
  BackColor=Color.White;
  float scale;
  using(var g=CreateGraphics())scale=g.DpiX/96f;
  StartPosition=FormStartPosition.CenterScreen;
  var area=Screen.PrimaryScreen.WorkingArea;
  MinimumSize=new Size(Math.Min(area.Width,(int)(790*scale)),Math.Min(area.Height,(int)(540*scale)));
  Size=new Size(Math.Min((int)(1320*scale),(int)(area.Width*.92)),Math.Min((int)(900*scale),(int)(area.Height*.92)));
  try{
   var v=File.ReadAllText(placement).Split(',').Select(Int32.Parse).ToArray();
   var bounds=new Rectangle(v[0],v[1],v[2],v[3]);
   var available=Screen.FromRectangle(bounds).WorkingArea;
   if(available.Contains(new Point(bounds.X+70,bounds.Y+20))&&bounds.Width>=MinimumSize.Width&&bounds.Height>=MinimumSize.Height&&bounds.Width<=available.Width&&bounds.Height<=available.Height){
    StartPosition=FormStartPosition.Manual;Bounds=bounds;
   }
   if(v[4]==1)WindowState=FormWindowState.Maximized;
  }catch{}
  var label=new Label{Dock=DockStyle.Fill,Text="Tsukuru",TextAlign=ContentAlignment.MiddleCenter,Font=new Font("Segoe UI",20,FontStyle.Bold),ForeColor=Color.FromArgb(34,34,34)};
  Controls.Add(label);
  web.Dock=DockStyle.Fill;web.Visible=false;web.DefaultBackgroundColor=Color.White;
  Controls.Add(web);
  Startup.FadeIn(this,210);
  Shown+=Start;
  FormClosing+=ClosingApp;
  poll.Tick+=delegate{
   if(Bootstrap.Wake.WaitOne(0)){if(WindowState==FormWindowState.Minimized)WindowState=FormWindowState.Normal;Activate();BringToFront();}
   if(loaded&&backend!=null&&backend.HasExited){
    poll.Stop();MessageBox.Show(this,"本地服务已退出，请重新启动 Tsukuru。","Tsukuru");Close();
   }
  };
  poll.Start();
 }
 async Task<string> Launch(){
  var host=Path.Combine(Bootstrap.App,"host","TsukuruHost.exe");
  var ps=new ProcessStartInfo(host,"--no-open"){
   WorkingDirectory=Bootstrap.App,UseShellExecute=false,CreateNoWindow=true,
   RedirectStandardOutput=true,RedirectStandardInput=true,RedirectStandardError=true,
   StandardOutputEncoding=Encoding.UTF8,StandardErrorEncoding=Encoding.UTF8
  };
  foreach(var arg in args){
   if(arg=="--demo")ps.Arguments+=" --demo";
   else if(!arg.StartsWith("-")&&arg.IndexOf('"')<0&&(File.Exists(arg)||Directory.Exists(arg))){
    var p=Path.GetFullPath(arg);
    if(p.EndsWith("\\"))p+=".";
    ps.Arguments+=" \""+p+"\"";
   }
  }
  foreach(var key in new[]{"NODE_OPTIONS","NODE_PATH","NODE_DEBUG","NODE_V8_COVERAGE","NODE_REDIRECT_WARNINGS"})ps.EnvironmentVariables.Remove(key);
  ps.EnvironmentVariables["TSUKURU_DESKTOP"]="1";
  ps.EnvironmentVariables["LOCALAPPDATA"]=Path.GetDirectoryName(Bootstrap.Root);
  var ffmpeg=Path.Combine(Bootstrap.App,"runtime","ffmpeg.exe");
  if(File.Exists(ffmpeg))ps.EnvironmentVariables["TSUKURU_FFMPEG"]=ffmpeg;
  backend=Process.Start(ps);
  backend.ErrorDataReceived+=delegate{};backend.BeginErrorReadLine();
  var endpoint=backend.StandardOutput.ReadLineAsync();
  if(await Task.WhenAny(endpoint,Task.Delay(22000))!=endpoint)throw new TimeoutException("本地服务启动超时。");
  var url=await endpoint;
  Uri target;
  if(!Uri.TryCreate(url,UriKind.Absolute,out target)||target.Scheme!="http"||target.Host!="127.0.0.1"||target.Fragment.Length!=57)throw new IOException("本地服务未正常启动。");
  origin=target.GetLeftPart(UriPartial.Authority);
  return url;
 }
 async void Start(object sender,EventArgs ev){
  try{
   CoreWebView2Environment.SetLoaderDllFolderPath(Path.Combine(Bootstrap.App,"runtime"));
   web.CreationProperties=new CoreWebView2CreationProperties{
    UserDataFolder=Path.Combine(Bootstrap.Root,"webview"),IsInPrivateModeEnabled=true
   };
   var launch=Launch();
   await web.EnsureCoreWebView2Async();
   string url=await launch;
   if(closed)return;
   var view=web.CoreWebView2;
   view.Settings.AreDefaultContextMenusEnabled=false;
   view.Settings.AreDevToolsEnabled=false;view.Settings.AreBrowserAcceleratorKeysEnabled=false;
   view.Settings.IsStatusBarEnabled=false;view.Settings.IsPasswordAutosaveEnabled=false;
   view.Settings.IsGeneralAutofillEnabled=false;
   view.Settings.IsSwipeNavigationEnabled=false;
   view.NewWindowRequested+=(s,e)=>{
    e.Handled=true;
    Uri target;
    if(e.IsUserInitiated&&Uri.TryCreate(e.Uri,UriKind.Absolute,out target)&&target.Scheme=="https"&&target.UserInfo.Length==0)
     Process.Start(new ProcessStartInfo(target.AbsoluteUri){UseShellExecute=true});
   };
   view.NavigationStarting+=(s,e)=>{if(!e.Uri.StartsWith(origin+"/",StringComparison.Ordinal))e.Cancel=true;};
   view.WebMessageReceived+=(s,e)=>{
    if(!e.Source.StartsWith(origin+"/",StringComparison.Ordinal))return;
    string msg;
    try{msg=e.TryGetWebMessageAsString();}catch{return;}
    if(msg=="config")Process.Start(new ProcessStartInfo(Path.Combine(Bootstrap.Root,"config")){UseShellExecute=true});
    else if(msg=="zoom-in")web.ZoomFactor=Math.Min(2,web.ZoomFactor+.1);
    else if(msg=="zoom-out")web.ZoomFactor=Math.Max(.65,web.ZoomFactor-.1);
    else if(msg=="zoom-reset")web.ZoomFactor=1;
   };
   view.NavigationCompleted+=(s,e)=>{
    if(closed)return;
    if(!e.IsSuccess){MessageBox.Show(this,"无法显示本地工作区。","Tsukuru");Close();return;}
    web.Visible=true;web.BringToFront();web.Focus();loaded=true;
   };
   view.Navigate(url);
  }catch(WebView2RuntimeNotFoundException){
   if(!closed){
    if(MessageBox.Show(this,"此电脑缺少 Microsoft Edge WebView2，打开微软安装页？","Tsukuru",MessageBoxButtons.YesNo)==DialogResult.Yes)
     Process.Start(new ProcessStartInfo("https://developer.microsoft.com/microsoft-edge/webview2/"){UseShellExecute=true});
    Close();
   }
  }catch(Exception e){
   if(!closed){MessageBox.Show(this,"启动失败\n"+e.GetBaseException().Message,"Tsukuru",MessageBoxButtons.OK,MessageBoxIcon.Error);Close();}
  }
 }
 void ClosingApp(object sender,FormClosingEventArgs ev){
  if(closed)return;
  closed=true;poll.Stop();poll.Dispose();
  try{
   var rect=WindowState==FormWindowState.Normal?Bounds:RestoreBounds;
   File.WriteAllText(placement,string.Join(",",new[]{rect.X,rect.Y,rect.Width,rect.Height,WindowState==FormWindowState.Maximized?1:0}));
  }catch{}
  if(backend!=null){
   try{backend.StandardInput.Close();}catch{}
   try{if(!backend.WaitForExit(3600)&&!backend.HasExited)backend.Kill();}catch{}
   backend.Dispose();
  }
  web.Dispose();
 }
}
