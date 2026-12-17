// Query the current draft as well as the original MV/MZ data. A range test for
// commands 121/122 avoids expanding arbitrary IDs found in a project.
export function references(p,{kind,id,offset=0}){
 const rows=[]
 let count=0,dynamic=0
 const record=(at,mode,reason)=>{
  if(count>=offset&&rows.length<60)rows.push({...at,mode,reason})
  count++
 }
 function inspect(list,site){
  for(const [index,c] of list.entries()){
   if(!c)continue
   const x=c.parameters||[],code=c.code
   const at={...site,line:index+1,code}
   const hit=(type,n,mode,reason)=>{
    if(kind===type&&n===id)record(at,mode,reason)
   }
   const variable=(n,label)=>hit('variable',n,'read',label)
   switch(code){
    case 103: case 104:hit('variable',x[0],'write','input');break
    case 111:
     if(x[0]===0)hit('switch',x[1],'read','branch')
     if(x[0]===1){
      variable(x[1],'branch.left')
      if(x[2]===1)variable(x[3],'branch.right')
     }
     if(x[0]===4)hit('actor',x[1],'read','branch')
     if(x[0]===12)dynamic++
     break
    case 117:hit('common',x[0],'call','common event');break
    case 121:
     if(kind==='switch'&&id>=x[0]&&id<=x[1])record(at,'write',x[2]===0?'on':'off')
     break
    case 122:
     if(kind==='variable'&&id>=x[0]&&id<=x[1])record(at,x[2]===0?'write':'read/write','range')
     if(x[3]===1)variable(x[4],'operand')
     if(x[3]===4)dynamic++
     break
    case 129:hit('actor',x[0],'write','party');break
    case 201:case 202:{
     const i=code===201?0:1
     if(x[i]===0)hit('map',x[i+1],'target','('+x[i+2]+','+x[i+3]+')')
     else{
      variable(x[i+1],'map');variable(x[i+2],'x');variable(x[i+3],'y')
      if(kind==='map')dynamic++
     }
     break
    }
    case 203:if(x[1]===1){variable(x[2],'x');variable(x[3],'y')}break
    case 285:
     hit('variable',x[0],'write','location info')
     if(x[2]===1){variable(x[3],'x');variable(x[4],'y')}
     break
    case 303:case 319:case 320:case 321:case 322:case 324:case 325:
     hit('actor',x[0],'write','actor')
     if(code===321)hit('class',x[1],'target','change class')
     break
    case 311:case 312:case 313:case 314:case 315:case 316:case 317:case 318:case 326:
     if(x[0]===0)hit('actor',x[1],'write','actor')
     else variable(x[1],'actor id')
     break
    case 355:case 356:case 357:dynamic++;break
    case 401:case 405:
     for(const m of String(x[0]).matchAll(/\\([VN])\[(\d+)\]/gi))
      hit(m[1].toUpperCase()==='V'?'variable':'actor',Number(m[2]),'read','message')
     break
   }
  }
 }
 if(kind==='map'&&p.system.startMapId===id)record({file:'data/System.json'},'target','start')
 if(kind==='actor'&&p.system.partyMembers?.includes(id))record({file:'data/System.json'},'read','initial party')
 if(kind==='class')for(const actor of p.db.Actors||[]){
  if(actor?.classId===id)record({file:'data/Actors.json',actorId:actor.id},'read',actor.name)
 }
 for(const [mapId,m] of p.maps){
  for(const e of m.events){
   if(!e)continue
   for(const [i,page] of e.pages.entries()){
    const at={mapId,eventId:e.id,page:i+1}
    const cond=page.conditions||{}
    for(const key of ['switch1','switch2','variable','actor']){
     if(cond[key+'Valid']&&key.replace(/\d/g,'')===kind&&cond[key+'Id']===id)record(at,'read','condition.'+key)
    }
    inspect(page.list,at)
   }
  }
 }
 for(const e of p.common){
  if(!e)continue
  const at={commonEventId:e.id}
  if(kind==='switch'&&e.trigger>0&&e.switchId===id)record(at,'read','trigger')
  inspect(e.list,at)
 }
 return {kind,id,count,rows,next:offset+rows.length<count?offset+rows.length:null,dynamic,
  scope:'地图、事件页、公共事件及部分数据库字段。仅已识别的静态引用。脚本、插件、动态编号和未支持的指令需另查。'}
}
