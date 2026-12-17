using System;
using System.IO;
using System.Drawing;
using System.Management;
using System.Diagnostics;
using System.Threading;
using System.Collections.Generic;
using System.Text;
using System.Runtime.InteropServices;
using H=System.IntPtr;

public static class RgssEditor {
 [StructLayout(LayoutKind.Sequential, CharSet=CharSet.Unicode)]
 struct Startup {
  public int size;
  public string reserved,desktop,title;
  public int x,y,cx,cy,cols,rows,fill,flags;
  public short show,pad;
  public H reserved2,input,output,error;
 }
 [StructLayout(LayoutKind.Sequential)] struct Info {public H process,thread;public int pid,tid;}
 [StructLayout(LayoutKind.Sequential)] struct Rect {public int x,y,right,bottom;}
 [StructLayout(LayoutKind.Sequential)] struct Gui {public int size,flags; public H active,focus,capture,menu,move,caret;public Rect rc;}
 [DllImport("user32.dll")] static extern bool GetGUIThreadInfo(int id,ref Gui gui);
 delegate bool Visit(H window,H arg);
 [DllImport("user32.dll",CharSet=CharSet.Unicode,SetLastError=true)] static extern H CreateDesktop(string n,H a,H b,int flags,uint access,H sec);
 [DllImport("user32.dll")] static extern bool CloseDesktop(H d);
 [DllImport("user32.dll")] static extern bool SetThreadDesktop(H d);
 [DllImport("user32.dll")] static extern bool EnumDesktopWindows(H d,Visit f,H arg);
 [DllImport("user32.dll")] static extern bool EnumChildWindows(H w,Visit f,H arg);
 [DllImport("user32.dll")] static extern int GetWindowThreadProcessId(H h,out int pid);
 [DllImport("user32.dll")] static extern bool IsWindowVisible(H w);
 [DllImport("user32.dll")] static extern bool IsWindowEnabled(H w);
 [DllImport("user32.dll")] static extern bool GetWindowRect(H h,out Rect r);
 [DllImport("user32.dll")] static extern bool PrintWindow(H h,H dc,int mode);
 [DllImport("user32.dll")] static extern H GetDlgItem(H h,int id);
 [DllImport("user32.dll",CharSet=CharSet.Unicode)] static extern int GetClassName(H h,StringBuilder s,int n);
 [DllImport("user32.dll",CharSet=CharSet.Unicode)] static extern H SendMessageTimeout(H h,int m,int wp,StringBuilder lp,int flags,int ms,out H ret);
 [DllImport("user32.dll",CharSet=CharSet.Unicode)] static extern bool PostMessage(H h,int m,int wp,int lp);
 [DllImport("kernel32.dll",CharSet=CharSet.Unicode,SetLastError=true)] static extern bool CreateProcess(string exe,StringBuilder args,H a,H b,bool inherit,int flags,H env,string cwd,ref Startup si,out Info pi);
 [DllImport("kernel32.dll")] static extern bool CloseHandle(H handle);
 static H desk;
 static int pid;
 static string folder;
 static Process editor,game;
 static H frame;
 static List<H> windows(int id) {
  List<H> list=new List<H>();
  EnumDesktopWindows(desk,delegate(H w,H x){int owner;GetWindowThreadProcessId(w,out owner);if(id==owner&&IsWindowVisible(w))list.Add(w);return true;},H.Zero);
  return list;
 }
 static List<H> children(H parent,string kind) {
  List<H> list=new List<H>();
  EnumChildWindows(parent,delegate(H w,H x){if(cls(w)==kind&&IsWindowVisible(w))list.Add(w);return true;},H.Zero);
  return list;
 }
 static string cls(H w){var b=new StringBuilder(120);GetClassName(w,b,b.Capacity);return b.ToString();}
 static string text(H w){
  var b=new StringBuilder(512);H status;
  SendMessageTimeout(w,13,b.Capacity,b,2,350,out status);
  return b.ToString();
 }
 static void field(H w,string value){
  H status;
  if(SendMessageTimeout(w,12,0,new StringBuilder(value),2,1500,out status)==H.Zero||text(w)!=value)
   throw new Exception("New Project dialog rejected a field.");
 }
 static void log(string name,string detail){
  Console.WriteLine(DateTime.UtcNow.ToString("o")+"\t"+name+"\t"+detail.Replace('\n',' ').Replace('\r',' ').Replace('\t',' '));
  Console.Out.Flush();
 }
 static void shot(H w,string name){
  if(String.IsNullOrEmpty(folder))return;
  Rect r;
  if(!GetWindowRect(w,out r)||r.right-r.x<=0||r.bottom-r.y<=0||r.right-r.x>4800||r.bottom-r.y>3600)return;
  using(var bmp=new Bitmap(r.right-r.x,r.bottom-r.y)){
   using(var g=Graphics.FromImage(bmp)){
    H dc=g.GetHdc();bool ok=PrintWindow(w,dc,2);g.ReleaseHdc(dc);
    if(!ok)return;
   }
   bmp.Save(Path.Combine(folder,name+".png"),System.Drawing.Imaging.ImageFormat.Png);
  }
 }
 static void until(string step,Func<bool> test,int ms){
  var sw=Stopwatch.StartNew();
  while(sw.ElapsedMilliseconds<ms){
   if(test())return;
   if(editor.HasExited)throw new Exception(step+": editor exited "+editor.ExitCode);
   Thread.Sleep(90);
  }
  foreach(H w in windows(pid)){
   log("window",cls(w)+" "+text(w));
   foreach(H label in children(w,"Static"))log("dialog",text(label));
  }
  throw new Exception("Timed out: "+step);
 }
 static int pos(H w){Rect r;GetWindowRect(w,out r);return r.y*10000+r.x;}
 static void create(string root,string marker,string title){
  if(Directory.Exists(root)||File.Exists(root))throw new Exception("Project path exists.");
  int newCommand=marker.EndsWith(".rxproj",StringComparison.OrdinalIgnoreCase)?33001:6001;
  log("command","Ctrl+N / "+newCommand);
  PostMessage(frame,273,newCommand,0);
  H dialog=H.Zero;
  List<H> fields=null;
  until("New Project",delegate{
   foreach(H w in windows(pid)){
    if(cls(w)!="#32770")continue;
    fields=children(w,"Edit");
    if(fields.Count==3){dialog=w;return true;}
   }return false;
  },6000);
  fields.Sort((a,b)=>pos(a).CompareTo(pos(b)));
  field(fields[0],Path.GetFileName(root));
  field(fields[1],title);
  field(fields[2],root);
  Thread.Sleep(200);
  if(text(fields[2])!=root || text(fields[0])!=Path.GetFileName(root)||text(fields[1])!=title||Directory.Exists(root))
   throw new Exception("New Project confirmation did not match.");
  log("new",text(dialog)+" / "+text(fields[0])+" / "+text(fields[1]));
  shot(dialog,"01-new");
  H ok=GetDlgItem(dialog,1);
  if(ok==H.Zero||!IsWindowEnabled(ok))throw new Exception("New Project disabled");
  PostMessage(ok,245,0,0);
  until("native project files",delegate{return File.Exists(marker)&&File.Exists(Path.Combine(root,"Game.ini"))&&IsWindowEnabled(frame);},22000);
 }
 static void play(string root,string nonce) {
  string exe=Path.Combine(root,"Game.exe");
  string evidence=Path.Combine(root,"Tsukuru-"+nonce+".log");
  if(File.Exists(evidence))throw new Exception("Stale test log.");
  Thread.Sleep(700);
  int owner;
  var gui=new Gui();gui.size=Marshal.SizeOf(gui);
  H keyWindow=frame;
  if(GetGUIThreadInfo(GetWindowThreadProcessId(frame,out owner),ref gui)&&gui.focus!=H.Zero){
   GetWindowThreadProcessId(gui.focus,out owner);
   if(owner==pid)keyWindow=gui.focus;
  }
  log("F12","VK_F12 0x7B "+cls(keyWindow));
  if(!PostMessage(keyWindow,256,123,0x00580001)||!PostMessage(keyWindow,257,123,unchecked((int)0xc0580001)))throw new Exception("F12 delivery failed");
  var timer=Stopwatch.StartNew();bool retried=false;
  until("editor child Game.exe",delegate{
   using(var q=new ManagementObjectSearcher("SELECT ProcessId,ExecutablePath,CommandLine FROM Win32_Process WHERE ParentProcessId="+pid+" AND Name='Game.exe'"))
   using(var all=q.Get())foreach(ManagementObject p in all){
    if(!String.Equals((string)p["ExecutablePath"],exe,StringComparison.OrdinalIgnoreCase))continue;
    game=Process.GetProcessById(Convert.ToInt32(p["ProcessId"]));
    log("child",game.Id+" parent="+pid+" "+p["CommandLine"]);return true;
   }
   if(!retried && timer.ElapsedMilliseconds>5500 && IsWindowEnabled(frame) && !File.Exists(evidence)){
    int cmd=File.Exists(Path.Combine(root,"Game.rxproj"))?33601:6051;
    log("accelerator","F12 WM_COMMAND "+cmd);PostMessage(frame,273,65536+cmd,0);retried=true;
   }
   return false;
  },13000);
  until("RGSS map frame",delegate{
   if(File.Exists(evidence)){
    string logText;
    try{
     using(var f=new FileStream(evidence,FileMode.Open,FileAccess.Read,FileShare.ReadWrite|FileShare.Delete))
     using(var reader=new StreamReader(f))logText=reader.ReadToEnd();
    }catch(IOException){return false;}
    if(logText.Contains("ERROR "))throw new Exception(logText);
    if(logText.Contains("READY "+nonce+" "+game.Id)){
     foreach(H w in windows(game.Id))if(cls(w)!="#32770"){shot(w,"03-play");log("map",text(w));return true;}
    }
   }
   if(game.HasExited)throw new Exception("Game exited before map verification.");
   foreach(H w in windows(game.Id))if(cls(w)=="#32770"){
    var info=new StringBuilder(text(w));
    foreach(H label in children(w,"Static"))info.Append(" "+text(label));
    throw new Exception(info.ToString());
   }
   return false;
  },24000);
 }
 public static void Run(string exe,string root,string filename,string op,string title,string logdir,string nonce) {
  Exception error=null;
  var thread=new Thread(delegate(){
   string name="TsukuruRGSS"+nonce;
   desk=CreateDesktop(name,H.Zero,H.Zero,0,0x1ff,H.Zero);
   try{
    if(desk==H.Zero||!SetThreadDesktop(desk))throw new Exception("Desktop unavailable");
    folder=logdir;
    string marker=Path.Combine(root,filename);
    var si=new Startup();si.size=Marshal.SizeOf(si);si.desktop=name;
    Info pi;
    var args=new StringBuilder("\""+exe+"\""+(op=="create"?"":" \""+marker+"\""));
    if(!CreateProcess(exe,args,H.Zero,H.Zero,false,0,H.Zero,op=="create"?Path.GetDirectoryName(exe):root,ref si,out pi))throw new Exception("Editor launch failed "+Marshal.GetLastWin32Error());
    pid=pi.pid;
    CloseHandle(pi.thread);CloseHandle(pi.process);
    editor=Process.GetProcessById(pid);
    log("editor",pid+" "+exe);
    until("editor",delegate{
     foreach(H w in windows(pid))if(cls(w).StartsWith("Afx:")&&IsWindowEnabled(w)&&text(w).Length>0){frame=w;return true;}
     return false;
    },12500);
    if(op=="create")create(root,marker,title);
    until("project title",delegate{return IsWindowEnabled(frame)&&text(frame).IndexOf(title,StringComparison.OrdinalIgnoreCase)>=0;},9000);
    log("loaded",text(frame));
    if(op=="create"){
     PostMessage(frame,273,0xe103,0);Thread.Sleep(480);
     log("save","ID_FILE_SAVE "+filename);
    }
    shot(frame,"02-editor");
    if(op=="test")play(root,nonce);
   }catch(Exception e){error=e;}
   finally{
    if(game!=null&&!game.HasExited){
     foreach(H w in windows(game.Id))PostMessage(w,16,0,0);
     if(!game.WaitForExit(2200))game.Kill();
    }
    if(editor!=null&&!editor.HasExited){
     if(frame!=H.Zero)PostMessage(frame,16,0,0);
     if(!editor.WaitForExit(2500))editor.Kill();
    }
    log("closed",pid.ToString());
   }
  });
  thread.Start();thread.Join();
  if(desk!=H.Zero)CloseDesktop(desk);
  if(error!=null)throw error;
 }
}
