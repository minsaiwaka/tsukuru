param([int]$EditorId,[ValidateSet('open','play','close')][string]$Operation)
$ErrorActionPreference='Stop'
[Console]::OutputEncoding=[System.Text.Encoding]::UTF8
Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @'
using System;
using System.Drawing;
using System.Runtime.InteropServices;
public static class MVWindow {
 [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
 [DllImport("user32.dll")] public static extern bool IsWindowEnabled(IntPtr hwnd);
 [DllImport("user32.dll")] static extern bool PrintWindow(IntPtr h,IntPtr dc,int flags);
 [DllImport("user32.dll")] static extern bool GetClientRect(IntPtr hwnd,out Rectangle rect);
 [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr h,int message,int w,int l);
 [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h,out int pid);
 static bool Green(Color c){return c.G>100 && c.G-c.R>25 && c.G-c.B>50;}
 public static string Play(IntPtr h,int pid){
  Rectangle r;
  GetClientRect(h,out r);
  if(r.Width<380||r.Height<160) return "";
  using(var image=new Bitmap(Math.Min(r.Width,2600),Math.Min(132,r.Height))){
   using(var g=Graphics.FromImage(image)){
    IntPtr dc=g.GetHdc();
    bool ok=PrintWindow(h,dc,3);
    g.ReleaseHdc(dc);
    if(!ok)return "";
   }
   // Match the right-pointing green play glyph within the toolbar, independent of window origin.
   for(int x=image.Width-18;x>380;--x)for(int y=15;y<image.Height-16;++y){
    if(!Green(image.GetPixel(x,y)) || Green(image.GetPixel(x-1,y)))continue;
    for(int s=6;s<=14;s++){
     if(y<s+2||y+s+2>=image.Height||x+2*s>=image.Width)continue;
     bool found=true;
     foreach(int t in new int[]{-1,1}){
      if(!Green(image.GetPixel(x+1,y+t*(s-2))) ||
         Green(image.GetPixel(x+s,y+t*(s-1))) ||
         !Green(image.GetPixel(x+s/2,y+t*(s/3))))found=false;
     }
     if(!found || !Green(image.GetPixel(x+s+2,y)) || Green(image.GetPixel(x+2*s,y)) ||
        image.GetPixel(x-3,y).R<185 || image.GetPixel(x+s,y-s).R<185 || image.GetPixel(x+s,y+s).R<185)continue;
     int owner;
     GetWindowThreadProcessId(h,out owner);
     if(owner!=pid || !IsWindowEnabled(h))return "";
     int a=x+s/2, packed=(y<<16)|a;
     PostMessage(h,512,0,packed);
     PostMessage(h,513,1,packed);
     PostMessage(h,514,0,packed);
     return a.ToString()+","+y.ToString();
    }
   }
  }
  return "";
 }
}
'@
[void][MVWindow]::SetProcessDPIAware()
for($tryIndex=0;$tryIndex -lt 55;$tryIndex++){
 $p=Get-Process -Id $EditorId -ErrorAction Stop
 if($p.ProcessName -ne 'RPGMV' -or $p.Path -ne $env:TSUKURU_EDITOR_EXE){throw 'Unexpected editor instance'}
 $h=$p.MainWindowHandle
 if($h -ne 0 -and [MVWindow]::IsWindowEnabled($h) -and $p.MainWindowTitle.StartsWith($env:TSUKURU_EDITOR_TITLE+' - RPG Maker MV')){
  $xy=''
  if($Operation -eq 'play'){
   $xy=[MVWindow]::Play($h,$EditorId)
   if(!$xy){Start-Sleep -Milliseconds 200;continue}
  }
  if($Operation -eq 'close'){[void][MVWindow]::PostMessage($h,16,0,0)}
  [pscustomobject]@{pid=$p.Id;title=$p.MainWindowTitle;toolbar=$xy;operation=$Operation}|ConvertTo-Json -Compress
  exit 0
 }
 Start-Sleep -Milliseconds 200
}
throw 'MV editor did not present the requested project or its play button.'
