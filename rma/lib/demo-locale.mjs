const demoNames={
 '雾镇手记':['Fogtown Journal','霧の町の手記','안개 마을 수첩'],
 '钟楼街':['Clocktower Street','時計塔通り','시계탑 거리'],
 '诊所大厅':['Clinic Lobby','診療所の待合室','진료소 로비'],
 '报刊亭':['Newsstand','新聞売り場','신문 가판대'],
 '旧路标':['Old Signpost','古い道しるべ','낡은 이정표']
}
const label=(name,language)=>Object.hasOwn(demoNames,name)?demoNames[name][['en','ja','ko'].indexOf(language)]??name:name
function event(item,mapId,language){
 const id=item.eventId??item.id
 if(mapId!==1||item.added||![1,2].includes(id))return item
 return {...item,name:label(item.name,language)}
}
export function cellLabels(p,mapId,cell,language){
 if(!p.demo)return cell
 return {...cell,events:cell.events.map(e=>event(e,mapId,language))}
}
export function displayState(data){
 const {language,info,view}=data
 if(language==='zh-CN')return data
 const title=row=>row.root===''?{...row,project:label(row.project,language)}:row
 const result={...data,threads:data.threads.map(title),tasks:data.tasks.map(title)}
 if(!info.demo)return result
 result.info={...info,title:label(info.title,language),maps:info.maps.map(m=>({...m,name:label(m.name,language)}))}
 result.view={...view,events:view.events.map(e=>event(e,view.id,language))}
 return result
}
