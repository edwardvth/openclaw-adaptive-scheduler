import {readFileSync} from 'node:fs'
import {Shadow} from './shadow.mjs'
import {host,edge,snap,job} from './fixtures.mjs'
import {threshold} from './policy.mjs'
const profiles=JSON.parse(readFileSync(new URL('./devices.json',import.meta.url)))
const lab=new Shadow(':memory:',undefined,profiles)
const delay=threshold(profiles,'pc')||900
let seq=0
function frame(idle,now){
 seq++
 return snap([host(),edge].map(h=>({...h,seq,idle,at:now,capAt:now,activityAt:now})),now)
}
const first=frame(86400,86400)
for(const id of ['pc','edge']){
 const r=lab.submit(job(id,{allowed:[id]}),first)
 lab.event(id,r.fence,'start',first)
}
console.log('Simulation only. Both jobs started.')
for(const idle of [0,delay-1,delay]){
 const rows=lab.tick(frame(idle,86401+idle))
 console.log(idle+'s idle:',rows.map(r=>r.host+' '+r.state).join(', '))
}
lab.close()
