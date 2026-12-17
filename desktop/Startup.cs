using System;
using System.Drawing;
using System.Diagnostics;
using System.Windows.Forms;
using System.Threading.Tasks;
using System.Runtime.InteropServices;

internal static class Startup {
 [DllImport("user32.dll")]static extern bool SystemParametersInfo(uint action,uint param,out bool value,uint flags);
 static bool Animated(){
  bool enabled;
  return !SystemInformation.HighContrast && SystemParametersInfo(0x1042,0,out enabled,0) && enabled;
 }
 public static void FadeIn(Form window,int duration){
  if(!Animated())return;
  window.Opacity=0;
  var timer=new Timer{Interval=15};
  var watch=new Stopwatch();
  timer.Tick+=(o,e)=>{
   double t=Math.Min(1,watch.Elapsed.TotalMilliseconds/duration);
   window.Opacity=1-Math.Pow(1-t,3);
   if(t>=1)timer.Stop();
  };
  window.Shown+=(o,e)=>{watch.Start();timer.Start();};
  window.FormClosed+=(o,e)=>timer.Dispose();
 }
 public static void Prepare(Action install){
  Exception error=null;
  using(var card=new Form()){
   card.Text="Tsukuru";
   card.FormBorderStyle=FormBorderStyle.None;
   card.BackColor=Color.White;
   card.StartPosition=FormStartPosition.CenterScreen;
   card.ShowInTaskbar=false;
   card.ControlBox=false;
   float s;
   using(var g=card.CreateGraphics())s=g.DpiX/96f;
   card.ClientSize=new Size((int)(316*s),(int)(164*s));
   using(var icon=Mark.BitmapAt((int)Math.Round(52*s),false))
   using(var font=new Font("Segoe UI",18,FontStyle.Bold)){
    card.Paint+=(o,e)=>{
     var g=e.Graphics;
     g.DrawRectangle(Pens.Gainsboro,0,0,card.ClientSize.Width-1,card.ClientSize.Height-1);
     g.DrawImageUnscaled(icon,(card.ClientSize.Width-icon.Width)/2,(int)Math.Round(39*s));
     TextRenderer.DrawText(g,"Tsukuru",font,new Rectangle(0,(int)(92*s),card.ClientSize.Width,(int)(33*s)),Color.FromArgb(26,26,26),TextFormatFlags.HorizontalCenter|TextFormatFlags.VerticalCenter);
    };
    bool ready=false;
    card.FormClosing+=(o,e)=>{if(!ready&&e.CloseReason==CloseReason.UserClosing)e.Cancel=true;};
    FadeIn(card,310);
    card.Shown+=async (o,e)=>{
     try{await Task.Run(install);}catch(Exception ex){error=ex;}
     ready=true;
     if(!card.IsDisposed)card.Close();
    };
    Application.Run(card);
   }
  }
  if(error!=null)throw error;
 }
}
