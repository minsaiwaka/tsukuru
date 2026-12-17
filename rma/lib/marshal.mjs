// Data-only subset of Ruby Marshal 4.8 used by RGSS. No constructors or Ruby callbacks run.
const fail=reason=>{throw Error('RGSS Marshal: '+reason)}
const node=(tag,attrs={})=>Object.assign(Object.create(null),{tag},attrs)
export const object=(name,fields)=>node('o',{name,fields:Object.assign(Object.create(null),fields)})
export const string=(s,utf8=true)=>node('"',{raw:Buffer.from(s),iv:utf8?{E:true}:undefined})
export const value=x=>x?.tag==='"'?x.raw.toString('utf8'):x
export function unpack(data){
 let at=0,nodes=0
 const links=[],symbols=[]
 const bytes=n=>{
  if(n<0||at+n>data.length)fail('truncated at '+at)
  const b=data.subarray(at,at+n);at+=n;return b
 }
 const byte=()=>bytes(1)[0]
 function int(){
  let n=bytes(1).readInt8()
  if(!n)return 0
  if(n>4||n< -4)return n-Math.sign(n)*5
  const b=bytes(Math.abs(n))
  return b.readUIntLE(0,b.length)-(n<0?2**(8*b.length):0)
 }
 function count(){
  const n=int()
  if(n<0||n>2000000||n>data.length-at)fail('invalid count')
  return n
 }
 function symbol(){
  const ch=byte()
  if(ch===59)return symbols[int()]??fail('invalid symbol')
  if(ch!==58)fail('expected symbol at '+at)
  const s=bytes(int()).toString('utf8');symbols.push(s);return s
 }
 function fields(depth){
  const o=Object.create(null)
  for(let n=count();n--;){const k=symbol();o[k]=read(depth+1)}
  return o
 }
 function read(depth){
  if(depth>140||++nodes>3500000)fail('limit')
  const tag=String.fromCharCode(byte())
  if(tag==='0')return null
  if(tag==='T'||tag==='F')return tag==='T'
  if(tag==='i')return int()
  if(tag==='@')return links[int()]??fail('invalid object link')
  if(tag===':'||tag===';'){at--;return node(':',{name:symbol()})}
  if(tag==='I'){const x=read(depth+1);if(!x||typeof x!=='object')fail('ivar');x.iv=fields(depth);return x}
  const x=tag==='['?[]:node(tag)
  links.push(x)
  switch(tag){
   case '[':for(let n=count();n--;)x.push(read(depth+1));break
   case '{':case '}':
    x.pairs=new Map()
    for(let n=count();n--;)x.pairs.set(read(depth+1),read(depth+1))
    if(tag==='}')x.default=read(depth+1)
    break
   case 'o':x.name=symbol();x.fields=fields(depth);break
   case 'u':x.name=symbol();x.raw=bytes(int());break
   case 'f':case '"':x.raw=bytes(int());break
   case 'l':x.sign=byte();x.raw=bytes(2*int());break
   default:fail('unsupported type '+tag+' at '+at)
  }
  return x
 }
 if(byte()!==4||byte()!==8)fail('header')
 const result=read(0)
 if(at!==data.length)fail('trailing bytes')
 return result
}
export function pack(root){
 let buf=Buffer.alloc(4096),at=0
 const links=new Map(),symbols=new Map()
 function grow(n){
  if(at+n>64000000)fail('output limit')
  if(at+n<=buf.length)return
  const next=Buffer.alloc(Math.max(buf.length*2,at+n));buf.copy(next,0,0,at);buf=next
 }
 const byte=x=>{grow(1);buf[at++]=x}
 const type=c=>byte(c.charCodeAt(0))
 function int(n){
  if(!Number.isSafeInteger(n)||n< -1073741824||n>1073741823)fail('fixnum')
  if(n>=-123&&n<=122){byte(n? n+Math.sign(n)*5:0);return}
  const negative=n<0
  let k=0,v=n
  do{k++;v>>=8}while(v!==(negative?-1:0))
  byte(negative?-k:k)
  while(k--){byte(n);n>>=8}
 }
 function raw(b){grow(b.length);b.copy(buf,at);at+=b.length}
 function blob(b){int(b.length);raw(b)}
 function sym(s){
  if(symbols.has(s)){type(';');int(symbols.get(s));return}
  symbols.set(s,symbols.size);type(':');blob(Buffer.from(s))
 }
 function fields(o){const pairs=Object.entries(o);int(pairs.length);for(const [k,v] of pairs){sym(k);write(v)}}
 function write(x){
  if(x===null){type('0');return}
  if(typeof x==='boolean'){type(x?'T':'F');return}
  if(typeof x==='number'){type('i');int(x);return}
  if(x?.tag===':'){sym(x.name);return}
  if(links.has(x)){type('@');int(links.get(x));return}
  links.set(x,links.size)
  if(x.iv)type('I')
  const tag=Array.isArray(x)?'[':x.tag
  type(tag)
  switch(tag){
   case '[':int(x.length);for(const v of x)write(v);break
   case '{':case '}':
    int(x.pairs.size);for(const [k,v] of x.pairs){write(k);write(v)}
    if(tag==='}')write(x.default)
    break
   case 'o':sym(x.name);fields(x.fields);break
   case 'u':sym(x.name);blob(x.raw);break
   case '"':case 'f':blob(x.raw);break
   case 'l':byte(x.sign);int(x.raw.length/2);raw(x.raw);break
   default:fail('cannot encode '+tag)
  }
  if(x.iv)fields(x.iv)
 }
 byte(4);byte(8);write(root)
 return buf.subarray(0,at)
}
export function table(t){
 if(t?.name!=='Table'||t.raw.length<20)fail('expected Table')
 const dims=[4,8,12].map(k=>t.raw.readUInt32LE(k))
 const n=t.raw.readUInt32LE(16)
 if(dims[0]*dims[1]*dims[2]!==n||n>4000000||20+n*2!==t.raw.length)fail('invalid Table')
 return {dims,cells:Array.from({length:n},(_,i)=>t.raw.readUInt16LE(20+2*i))}
}
