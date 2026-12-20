import {replay} from './native-lab.mjs'
import {scenarios} from './scenarios.mjs'
import assert from 'node:assert/strict'
import {setImmediate as tick} from 'node:timers/promises'
const policies=['guarded','weighted','reserve']
const seeds=process.argv.includes('--validate')?[22301,39667,54217,81281,99787]:[12192026]
const stats=()=>({accepted:0,fatal:0,revokedOnly:0,retryOnly:0,mixed:0,calls:0,
  slackMiB:0,thin:0,netSlots:0,admissions:0,wins:0,losses:0,changedFirst:0,changedFinal:0,
  bothAccepted:0,pairedSlackDelta:0,pairedThinDelta:0,pairedNetSlotsDelta:0,pairedAdmissionsDelta:0})
const result=()=>({trials:0,eligible:0,held:0,multipleSafe:0,...Object.fromEntries(policies.map(p=>[p,stats()]))})
const total=result()
for(const seed of seeds){
  const generate=scenarios(seed),row=result()
  for(let i=0;i<2000;i++){
    if(i%32===0)await tick()
    const {hosts,request}=generate()
    const room=k=>Math.min(hosts[k].free,hosts[k].commit)-hosts[k].debt-2048-request.need
    const slots=k=>hosts[k].available-hosts[k].pending
    const adm=k=>hosts[k].admissions
    const outcomes=[]
    for(const policy of policies)outcomes.push(await replay(hosts,{request,policy}))
    const [base]=outcomes
    row.trials++
    for(const r of outcomes){
      assert.deepEqual(r.order,base.order)
      assert.equal(r.hold,base.hold)
    }
    if(!base.order)continue
    row.eligible++
    const safe=base.order.filter(k=>request.used<6&&hosts[k].idle>=900&&hosts[k].at>=70&&room(k)>=0)
    if(base.hold){assert.equal(safe.length,0);row.held++;continue}
    assert.deepEqual(base.plan,safe.slice(0,3))
    if(safe.length>1)row.multipleSafe++
    for(const [j,r] of outcomes.entries()){
      const t=row[policies[j]],k=r.final,b=base.final
      assert.ok(safe.includes(r.plan[0]))
      assert.deepEqual(r.plan,[r.plan[0],...safe.filter(id=>id!==r.plan[0])].slice(0,3))
      assert.ok(r.calls.every(id=>r.plan.includes(id)&&!hosts[id].revoked))
      assert.equal(r.releases,1)
      t.calls+=r.calls.length
      if(r.plan[0]!==base.plan[0])t.changedFirst++
      if(Boolean(k)!==Boolean(b))assert.equal(k?base.error:r.error,"fatal")
      if(k&&!b)t.wins++
      if(!k&&b)t.losses++
      if(!k){
        if(r.error==='fatal')t.fatal++
        else {
          assert.match(r.error,/automatic device placement failed/)
          assert.ok(r.plan.every(id=>hosts[id].revoked||hosts[id].retry))
          if(!r.calls.length)t.revokedOnly++
          else if(r.calls.length===r.plan.length)t.retryOnly++
          else t.mixed++
        }
        continue
      }
      t.accepted++
      t.slackMiB+=room(k)
      t.netSlots+=slots(k)
      t.admissions+=adm(k)
      if(room(k)<1024)t.thin++
      if(b){
        t.bothAccepted++
        if(b!==k)t.changedFinal++
        t.pairedSlackDelta+=room(k)-room(b)
        t.pairedThinDelta+=Number(room(k)<1024)-Number(room(b)<1024)
        t.pairedNetSlotsDelta+=slots(k)-slots(b)
        t.pairedAdmissionsDelta+=adm(k)-adm(b)
      }
    }
  }
  for(const [key,v] of Object.entries(row)){
    if(typeof v==='number')total[key]+=v
    else for(const [k,n] of Object.entries(v))total[key][k]+=n
  }
  console.log(JSON.stringify({seed,...row}))
}
if(seeds.length>1)console.log(JSON.stringify({seed:'all',...total}))
