import {scenarios} from './scenarios.mjs'
import {host,job,replay} from './native-lab.mjs'
import {observer,samples} from './observer.mjs'
import assert from 'node:assert/strict'
import {setImmediate as tick} from 'node:timers/promises'
const seed=12192026
const strict=process.argv.includes("--strict")
const generate=scenarios(seed)
const watch=observer({enabled:true})
const report={seed,attempts:0,eligible:0,nativeAccepted:0,nativeBelowFloor:0,nativeActive:0,
  weightedAccepted:0,weightedBelowFloor:0,weightedActive:0,changedFinal:0,holds:{},weightedFailures:0,
  syntheticFalseHolds:0,traceMismatches:0}
async function trial({hosts,request}){
  report.attempts++
  const a=await replay(hosts,{strict,request})
  const b=await replay(hosts,{strict,request,watch})
  try{assert.deepEqual(b,a)}catch(e){report.traceMismatches++;throw e}
  if(!a.order)return
  report.eligible++
  const w=await replay(hosts,{strict,request,weighted:true})
  const below=h=>Math.min(h.free,h.commit)<2048+request.need+h.debt
  for(const [name,r] of [['native',a],['weighted',w]]){
    if(!r.final)continue
    const h=hosts[r.final]
    report[name+'Accepted']++
    if(below(h))report[name+'BelowFloor']++
    if(h.idle<900)report[name+'Active']++
  }
  for(const id of w.calls){
    const h=hosts[id]
    assert.ok(a.order.includes(id)&&!h.denied&&!h.revoked&&!below(h)&&h.idle>=900&&request.used<6&&h.at>=70)
  }
  assert.ok(w.calls.length<=3)
  if(w.final&&a.final&&w.final!==a.final)report.changedFinal++
  if(w.hold){
    report.holds[w.hold]=(report.holds[w.hold]??0)+1
    if(request.used<6&&a.order.some(k=>{
      const h=hosts[k]
      return !below(h)&&h.idle>=900&&h.at>=70&&!h.revoked&&!h.retry&&!h.fatal
    }))report.syntheticFalseHolds++
  }else if(!w.final) report.weightedFailures++
}
for(let i=0;i<500;i++){
  await Promise.all(Array.from({length:4},()=>trial(generate())))
  if(i%8===7)await tick()
}
while(watch.stats().pending)await tick()
report.shadow=watch.stats()
assert.equal(report.shadow.accepted,report.eligible)
assert.equal(report.shadow.errors,0)
assert.equal(report.shadow.dropped,0)
// Paired instrumentation microbenchmark: copy + correlate + enqueue, no consumer time.
const off=observer(),on=observer({enabled:true}),feed=samples()
const list=Array.from({length:4},(_,k)=>{
  feed.ingest(k,host(String(k)),100)
  return {deviceId:String(k),availableSlots:2}
})
const lookup=id=>({k:Number(id),debt:0})
function measure(o){
  const start=performance.now()
  o.begin(job,list,lookup,feed)?.(0)
  return performance.now()-start
}
const times=[]
for(let i=0;i<132;i++){
  for(let j=0;j<32;j++){
    const delta=j%2?measure(on)-measure(off): -measure(off)+measure(on)
    if(i>=4)times.push(delta)
  }
  await tick()
}
assert.equal(on.stats().dropped,0)
times.sort((a,b)=>a-b)
report.hookMs={pairs:times.length,p95:times[Math.ceil(.95*times.length)-1],p99:times[Math.ceil(.99*times.length)-1]}
console.log(JSON.stringify(report,null,2))
assert.ok(report.hookMs.p95<1)
