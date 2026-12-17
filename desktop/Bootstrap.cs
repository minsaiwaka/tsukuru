using System;
using System.IO;
using System.IO.Compression;
using System.Text;
using System.Collections.Generic;
using System.Threading;
using System.Diagnostics;
using System.Reflection;
using System.Runtime.CompilerServices;
using System.Security.Cryptography;
using System.Windows.Forms;
using System.Runtime.InteropServices;

[assembly: AssemblyTitle("Tsukuru")]
[assembly: AssemblyProduct("Tsukuru")]
[assembly: AssemblyDescription("RPG Maker desktop assistant")]
[assembly: AssemblyCompany("Tsukuru")]
[assembly: AssemblyVersion("0.8.0.0")]
[assembly: AssemblyFileVersion("0.8.0.0")]
[assembly: AssemblyInformationalVersion("0.8.0")]

internal static class Bootstrap {
 internal static readonly string Root=Path.GetFullPath(Path.Combine(Environment.GetEnvironmentVariable("LOCALAPPDATA")??Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"Tsukuru"));
 internal static string App;
 internal static EventWaitHandle Wake;
 static Assembly Exe {get{return typeof(Bootstrap).Assembly;}}
 [DllImport("kernel32.dll",CharSet=CharSet.Unicode)]static extern bool SetDefaultDllDirectories(uint flags);
 [DllImport("shell32.dll",CharSet=CharSet.Unicode)]static extern int SetCurrentProcessExplicitAppUserModelID(string id);
 static string Hex(byte[] hash){return BitConverter.ToString(hash).Replace("-","").ToLowerInvariant();}
 static string Digest(byte[] data){using(var h=new SHA256Cng())return Hex(h.ComputeHash(data));}
 static string DigestFile(string f){using(var h=new SHA256Cng())using(var s=File.OpenRead(f))return Hex(h.ComputeHash(s));}
 static void Ensure(string dir){
  Directory.CreateDirectory(dir);
  if((File.GetAttributes(dir)&FileAttributes.ReparsePoint)!=0)throw new IOException("应用目录不能是链接。");
 }
 static void Put(string file,Action<Stream> writer,string hash){
  if(File.Exists(file)&&(File.GetAttributes(file)&FileAttributes.ReparsePoint)==0&&DigestFile(file)==hash)return;
  string temp=file+"."+Guid.NewGuid().ToString("N")+".tmp";
  try{
   using(var target=new FileStream(temp,FileMode.CreateNew,FileAccess.Write,FileShare.None,262144)){
    writer(target);target.Flush(true);
   }
   if(DigestFile(temp)!=hash)throw new InvalidDataException("应用文件校验失败。");
   if(File.Exists(file))File.Replace(temp,file,null);else File.Move(temp,file);
  }finally{if(File.Exists(temp))File.Delete(temp);}
 }
 static void Install(){
  Ensure(Root);
  string index;
  using(var input=new StreamReader(Exe.GetManifestResourceStream("tsukuru.manifest"),Encoding.UTF8))index=input.ReadToEnd();
  var version="0.8.0-"+Digest(Encoding.UTF8.GetBytes(index)).Substring(0,12);
  App=Path.Combine(Root,"app",version);
  Ensure(Path.Combine(Root,"app"));Ensure(App);
  var map=new Dictionary<string,string>(StringComparer.OrdinalIgnoreCase);
  foreach(string line in index.Split(new[]{'\n'},StringSplitOptions.RemoveEmptyEntries))map.Add(line.Substring(66),line.Substring(0,64));
  using(var zip=new ZipArchive(Exe.GetManifestResourceStream("tsukuru.bundle"),ZipArchiveMode.Read)){
   foreach(var item in zip.Entries){
    string name=item.FullName;
    string file=Path.GetFullPath(Path.Combine(App,name));
    if(!file.StartsWith(App+Path.DirectorySeparatorChar,StringComparison.OrdinalIgnoreCase)||!map.ContainsKey(name))throw new InvalidDataException();
    string dir=App;
    var parts=name.Split('/');
    for(int i=0;i<parts.Length-1;i++){dir=Path.Combine(dir,parts[i]);Ensure(dir);}
    Put(file,stream=>{using(var src=item.Open())src.CopyTo(stream,262144);},map[name]);
    map.Remove(name);
   }
   if(map.Count!=0)throw new InvalidDataException("应用包不完整。");
  }
  foreach(string dir in new[]{"config","skills","extensions","exports","webview"})Ensure(Path.Combine(Root,dir));
  byte[] reset=Encoding.ASCII.GetBytes("@echo off\r\ncall \"%~dp0..\\app\\"+version+"\\config\\reset.cmd\"\r\n");
  foreach(string name in new[]{"reset.cmd","重置密码.cmd"})
    Put(Path.Combine(Root,"config",name),stream=>stream.Write(reset,0,reset.Length),Digest(reset));
 }
 [MethodImpl(MethodImplOptions.NoInlining)]
 static void Show(string[] args){Application.Run(new Desktop(args));}
 static int NativeTask(string[] args){
  if(args.Length<5)return 2;
  var cmd=new StringBuilder("\""+Path.Combine(App,"rgss.mjs")+"\"");
  for(int i=1;i<args.Length;i++){
   cmd.Append(" \"");
   int slashes=0;
   foreach(char c in args[i]){
    if(c=='\\'){slashes++;continue;}
    cmd.Append('\\',c=='"'?slashes*2+1:slashes);
    slashes=0;
    cmd.Append(c);
   }
   cmd.Append('\\',slashes*2);
   cmd.Append('"');
  }
  var start=new ProcessStartInfo(Path.Combine(App,"runtime","node.exe"),cmd.ToString()){
   UseShellExecute=false,CreateNoWindow=true,WorkingDirectory=Environment.CurrentDirectory
  };
  foreach(var k in new[]{"NODE_OPTIONS","NODE_PATH","NODE_DEBUG","NODE_V8_COVERAGE","NODE_REDIRECT_WARNINGS"})start.EnvironmentVariables.Remove(k);
  using(var task=Process.Start(start)){task.WaitForExit();return task.ExitCode;}
 }
 [STAThread]static int Main(string[] args){
  Application.EnableVisualStyles();
  Application.SetCompatibleTextRenderingDefault(false);
  try{
   SetDefaultDllDirectories(0x800|0x400);
   SetCurrentProcessExplicitAppUserModelID("Tsukuru.Desktop");
   var id=@"Local\Tsukuru."+Digest(Encoding.UTF8.GetBytes(Root.ToUpperInvariant())).Substring(0,24);
   bool nativeTask=args.Length>0&&args[0]=="--rgss";
   if(nativeTask)id+=".RGSS";
   using(var mutex=new Mutex(false,id))
   using(Wake=new EventWaitHandle(false,EventResetMode.AutoReset,id+".Wake")){
    bool held;
    try{held=mutex.WaitOne(0);}catch(AbandonedMutexException){held=true;}
    if(!held){if(nativeTask)return 3;Wake.Set();return 0;}
    try{
     if(nativeTask){Install();return NativeTask(args);}
     Startup.Prepare(Install);
     for(int i=0;i<args.Length;i++){
      if(!args[i].StartsWith("-")&&(File.Exists(args[i])||Directory.Exists(args[i])))args[i]=Path.GetFullPath(args[i]);
     }
     Environment.CurrentDirectory=App;
     AppDomain.CurrentDomain.AssemblyResolve+=(src,e)=>{
      string name=new AssemblyName(e.Name).Name;
      if(name!="Microsoft.Web.WebView2.WinForms"&&name!="Microsoft.Web.WebView2.Core")return null;
      return Assembly.LoadFrom(Path.Combine(App,"runtime",name+".dll"));
     };
     Show(args);
    }finally{mutex.ReleaseMutex();}
   }
   return 0;
  }catch(Exception e){
   MessageBox.Show("Tsukuru 无法启动。\n"+e.GetBaseException().Message,"Tsukuru",MessageBoxButtons.OK,MessageBoxIcon.Error);return 1;
  }
 }
}
