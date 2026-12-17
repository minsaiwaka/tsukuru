using System;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.IO;
using System.Linq;

using System.Xml;
using System.Reflection;
using System.Globalization;
using System.Runtime.InteropServices;

// This intentionally accepts just the polygon/polyline subset of the embedded logo.
// Browser, splash, live window icons and the PE resources use the very same SVG.
internal static class Mark {
 static readonly XmlElement group=Load();
 static XmlElement Load(){
  var doc=new XmlDocument{XmlResolver=null};
  using(var svg=Assembly.GetExecutingAssembly().GetManifestResourceStream("tsukuru.svg"))doc.Load(svg);
  if(doc.DocumentElement.GetAttribute("viewBox")!="0 0 48 48")throw new InvalidDataException("Logo viewBox");
  return (XmlElement)doc.GetElementsByTagName("g")[0];
 }
 static float Num(string n){return float.Parse(n,CultureInfo.InvariantCulture);}
 static void Paint(Graphics g,int pixels,bool tile){
  float margin=tile?4:0, scale=pixels/(48+2*margin);
  g.SmoothingMode=SmoothingMode.None;
  g.PixelOffsetMode=PixelOffsetMode.Half;
  g.ScaleTransform(scale,scale);
  g.TranslateTransform(margin,margin);
  if(tile)using(var shape=new GraphicsPath()){
   shape.AddArc(-3,-3,22,22,180,90);shape.AddArc(29,-3,22,22,270,90);
   shape.AddArc(29,29,22,22,0,90);shape.AddArc(-3,29,22,22,90,90);
   shape.CloseFigure();g.FillPath(Brushes.White,shape);
  }
  using(var pen=new Pen(ColorTranslator.FromHtml(group.GetAttribute("stroke")),Num(group.GetAttribute("stroke-width")))){
   pen.LineJoin=LineJoin.Round;pen.StartCap=pen.EndCap=LineCap.Round;
   foreach(XmlElement el in group.ChildNodes){
    var pts=el.GetAttribute("points").Split(' ').Select(x=>x.Split(',')).Select(p=>new PointF(Num(p[0]),Num(p[1]))).ToArray();
    if(el.LocalName=="polygon")g.DrawPolygon(pen,pts);
    else if(el.LocalName=="polyline")g.DrawLines(pen,pts);
    else throw new InvalidDataException("Unsupported logo primitive");
   }
  }
 }
 // Integer area coverage, preserving transparent corners without a dark halo.
 public static Bitmap BitmapAt(int n,bool tile=true){
  const int k=8;
  int w=n*k;
  byte[] input=new byte[4*w*w],output=new byte[4*n*n];
  using(var large=new Bitmap(w,w,PixelFormat.Format32bppArgb)){
   using(var g=Graphics.FromImage(large))Paint(g,w,tile);
   var data=large.LockBits(new Rectangle(0,0,w,w),ImageLockMode.ReadOnly,PixelFormat.Format32bppArgb);
   Marshal.Copy(data.Scan0,input,0,input.Length);large.UnlockBits(data);
  }
  for(int y=0;y<n;y++)for(int x=0;x<n;x++){
   int a=0,b=0,g=0,r=0,o=(y*n+x)*4;
   for(int j=0;j<k;j++){
    int p=((y*k+j)*w+x*k)*4;
    for(int i=0;i<k;i++,p+=4){
     int alpha=input[p+3];a+=alpha;b+=alpha*input[p];g+=alpha*input[p+1];r+=alpha*input[p+2];
    }
   }
   if(a==0)continue;
   output[o]=(byte)((b+a/2)/a);output[o+1]=(byte)((g+a/2)/a);output[o+2]=(byte)((r+a/2)/a);
   output[o+3]=(byte)((a+32)/64);
  }
  var bmp=new Bitmap(n,n,PixelFormat.Format32bppArgb);
  var area=bmp.LockBits(new Rectangle(0,0,n,n),ImageLockMode.WriteOnly,PixelFormat.Format32bppArgb);
  Marshal.Copy(output,0,area.Scan0,output.Length);bmp.UnlockBits(area);
  return bmp;
 }
}
#if ICON_BUILD
class BuildIcon {
 static byte[] Render(int n) {
  using(var bmp=Mark.BitmapAt(n))
  using(var m=new MemoryStream()){bmp.Save(m,ImageFormat.Png);return m.ToArray();}
 }
 public static void Main(string[] args){
  int[] sizes={16,20,24,28,30,32,36,40,42,44,48,56,60,64,72,80,84,96,112,128,144,160,192,224,256};
  var png=sizes.Select(Render).ToArray();
  using(var f=new BinaryWriter(File.Create(args[0]))){
   f.Write((short)0);f.Write((short)1);f.Write((short)sizes.Length);
   int pos=6+sizes.Length*16;
   for(int i=0;i<sizes.Length;i++){
    var n=(byte)sizes[i];f.Write(n);f.Write(n);f.Write((short)0);
    f.Write((short)1);f.Write((short)32);f.Write(png[i].Length);f.Write(pos);pos+=png[i].Length;
   }
   foreach(var image in png)f.Write(image);
  }
 }
}

#endif
