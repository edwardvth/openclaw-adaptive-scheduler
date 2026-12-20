import {Shadow,choose} from './shadow.mjs'
import {compareAuto} from './adapter.mjs'
import {host,edge,snap,job} from './fixtures.mjs'
const j=job(),s=snap([host(),edge])
const scenarios=[{}, {idle:0},{free:2500},{at:50},{commit:2200},{slots:0}]
const replay=scenarios.map(p=>{
 const devices=[host(p),edge].map((h,i)=>({...h,total:6,available:h.slots,pending:0,admissions:i}))
 const e=new Shadow()
 const {baseline,shadow}=compareAuto(e,j,{...s,devices},'shadow')
 e.close()
 return {patch:p,baseline,adaptive:shadow.host,reasons:shadow.reasons}
})
function measure(n,f){
 const times=[]
 for(let i=0;i<n;i++){
 const start=performance.now();f(i);times.push(1000*(performance.now()-start))
 }
 times.sort((a,b)=>a-b)
 return {n,p50us:times[Math.floor(n*.5)],p95us:times[Math.floor(n*.95)]}
}
for(let i=0;i<500;i++)choose(j,s,[])
const db=new Shadow()
console.log(JSON.stringify({node:process.version,arch:process.arch,replay,
 twoHostPure:measure(10000,()=>choose(j,s,[])),
 sqliteMemorySubmitCancel:measure(100,i=>{const r=db.submit(job('k'+i),s);db.event(r.key,r.fence,'cancel',s)})},null,2))
db.close()
