export function run({id},{system,maps,common}){
 if(!Number.isInteger(id)||id<1)throw Error('请输入普通开关编号。')
 const refs=[]
 function inspect(list,location){
  list.forEach(({code,parameters:p},index)=>{
   if(code===121&&p[0]<=id&&p[1]>=id)refs.push({location,index,action:p[2]===0?'开启':'关闭'})
   if(code===111&&p[0]===0&&p[1]===id)refs.push({location,index,action:'条件分支'})
  })
 }
 for(const [mapId,m] of maps)for(const e of m.events)if(e)e.pages.forEach((page,j)=>{
  const loc='#'+mapId+' 事件 '+e.id+' P'+(j+1)
  const c=page.conditions
  if(c.switch1Valid&&c.switch1Id===id||c.switch2Valid&&c.switch2Id===id)refs.push({location:loc,action:'出现条件'})
  inspect(page.list,loc)
 })
 for(const c of common)if(c){
  if(c.trigger&&c.switchId===id)refs.push({location:'公共事件 '+c.id,action:'启动条件'})
  inspect(c.list,'公共事件 '+c.id)
 }
 return {id,name:system.switches?.[id]||'未命名',count:refs.length,refs:refs.slice(0,60),limit:'不含脚本、战斗页和插件内部引用。'}
}
