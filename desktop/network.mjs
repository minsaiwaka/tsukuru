import {research} from '../rma/lib/research.mjs'
import assert from 'node:assert/strict'
const web=research({},'en')
for(const [tool,args] of [['web_search',{source:'github',query:'rpgmaker mv'}],['web_search',{source:'wiki',query:'RPG Maker'}],['web_read',{url:'https://developer.rpgmakerweb.com/rpg-maker-mz/Bitmap.html',keyword:'blt'}]]){
 const result=await web.run(tool,args)
 console.log(tool,result.at,result.results?.length||result.excerpt?.length,result.url||result.results[0]?.url)
 if(tool==='web_search')assert.ok(result.results.length)
 else assert.match(result.excerpt,/blt/i)
}
console.log('PASS live public sources, no project files or API keys')
