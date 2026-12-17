export function run({keyword},{maps,common}){
 if(typeof keyword!=='string'||!keyword.trim())throw Error('请提供非空关键词。')
 let count=0;const results=[]
 function search(list,where){
  list.forEach((c,i)=>{
   if(![401,405,402].includes(c.code))return
   const text=String(c.parameters[c.code===402?1:0])
   if(text.toLowerCase().includes(keyword.trim().toLowerCase())){
    count++;if(count<=45)results.push({...where,line:i+1,text:text.slice(0,260)})
   }
  })
 }
 for(const [mapId,m] of maps)for(const e of m.events)if(e)e.pages.forEach((p,i)=>search(p.list,{mapId,event:e.id,name:e.name,page:i+1}))
 for(const c of common)if(c)search(c.list,{common:c.id,name:c.name})
 return {keyword,count,results}
}
