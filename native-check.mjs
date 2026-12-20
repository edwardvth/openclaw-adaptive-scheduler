import test from 'node:test'
import assert from 'node:assert/strict'
import {setImmediate as tick} from 'node:timers/promises'
import {host,job,replay} from './native-lab.mjs'
import {observer,samples,snapshot,evaluate} from './observer.mjs'
const h=host('a')
const candidates=[{deviceId:'a',availableSlots:2}]
function inputs(){
  const feed=samples()
  feed.ingest(0,h,100)
  return [job,candidates,()=>({k:0,debt:0}),feed]
}
test('native eligibility, reclaimable idle, pending once, admission ratio and tie order',async()=>{
  const r=await replay([host('z',{available:0,reclaimable:2,pending:1}),host('b',{admissions:1}),
    host('a',{admissions:1,total:8}),host('c',{pending:3}),host('d',{denied:true}),
    host('e',{disconnected:true}),host('f',{update:true}),host('y',{available:1})])
  assert.deepEqual(r.order,['y','z','a','b'])
  assert.equal(r.final,'y')
})
test('native retries, revoked, changed generation, fatal errors, three attempts; parity',async()=>{
  const watch=observer({enabled:true})
  for(const [props,expected] of [[{revoked:true},['b']],[{retry:true},['a','b']],
    [{retry:true,changed:true},['a']],[{fatal:true},['a']]]){
    const hosts=[host('a',props),host('b')]
    const r=await replay(hosts,{watch})
    assert.deepEqual(r,await replay(hosts))
    assert.deepEqual(r.calls,expected)
    assert.equal(r.grants,expected.length)
    assert.equal(r.releases,1)
  }
  const r=await replay(['a','b','c','d'].map(id=>host(id,{retry:true})),{watch})
  assert.deepEqual(r.calls,['a','b','c'])
  assert.match(r.error,/after 3 attempts/)
  await tick()
  assert.equal(watch.stats().retried,2)
  assert.equal(watch.stats().failed,3)
})
test('weighted selection inside native retry: never try pressured fallback',async()=>{
  const hosts=[host('a',{free:3000}),host('b',{retry:true,commit:9000,free:9000}),host('c')]
  assert.deepEqual((await replay(hosts,{weighted:true})).calls,['b','c'])
  assert.equal((await replay([host('a',{idle:899})],{weighted:true})).hold,'hold')
  assert.equal((await replay([h],{weighted:true})).final,'a')
  for(const p of [{at:69},{at:101},{activityAt:69},{capAt:101},{online:false},{valid:false},
    {commit:undefined},{cpu:101},{debt:undefined}]){
    assert.equal((await replay([host('a',p)],{weighted:true})).hold,'unknown')
  }
  for(const p of [{commit:3071},{free:3072,debt:1}]){
    assert.equal((await replay([host('a',p)],{weighted:true})).hold,'hold')
  }
})
test('telemetry sequence conflicts, verified reboot and independent counters',()=>{
  const args=inputs(),feed=args[3]
  assert.equal(feed.ingest(0,{...h,available:0},100),true)
  assert.equal(feed.read(0,130).free,5000)
  assert.equal(feed.read(0,131),undefined)
  assert.equal(feed.ingest(0,{...h,free:3000},100),false)
  assert.equal(feed.ingest(0,h,100),false)
  assert.equal(feed.ingest(0,{...h,boot:2},100),false)
  assert.equal(feed.ingest(0,{...h,boot:2,verifiedBoot:2,seq:0},100),true)
  assert.equal(feed.ingest(0,h,100),false)
  assert.equal(feed.read(0,100),undefined)
})
test('exclude non-auto, hidden, pinned, paused/resumed and non-slot; preserve caps',()=>{
  const [, ...rest]=inputs()
  for(const p of [{autoDevice:false},{pinned:true},{visible:false},{resumed:true},
    {newBackground:false},{consumesWorkerSlot:false},{kind:'child',worktree:false}]){
    assert.equal(snapshot({...job,...p},...rest),undefined)
  }
  for(const [kind,used] of [['child',4],['session',6]]){
    assert.equal(evaluate(snapshot({...job,kind,used,worktree:true},...rest)).result,'lane')
  }
  assert.throws(()=>snapshot({...job,need:undefined},...rest))
})
test('off, malformed, consumer crash, no retention of IDs, cancellation',async()=>{
  const args=inputs()
  assert.equal(observer().begin(...args),undefined)
  const watch=observer({enabled:true,consume:()=>{throw Error()}})
  watch.begin(null)
  watch.begin(...args)(0)
  await tick()
  assert.equal(watch.stats().errors,2)
  assert.ok(!JSON.stringify(snapshot(...args)).includes('deviceId'))
  const finish=watch.begin(...args)
  watch.stop()
  finish(0)
  assert.equal(watch.stats().pending,0)
})
test('bounded even before completion, duplicate callback ignored',async()=>{
  const watch=observer({enabled:true}),args=inputs()
  const jobs=Array.from({length:300},()=>watch.begin(...args))
  assert.equal(jobs.filter(Boolean).length,256)
  jobs.forEach(done=>{done?.(0);done?.(0)})
  assert.equal(watch.stats().dropped,44)
  while(watch.stats().pending)await tick()
  assert.equal(watch.stats().same,256)
})
test('concurrent native replay unchanged under saturation and crashes',async()=>{
  const watch=observer({enabled:true,consume:()=>{throw Error()}})
  for(let i=0;i<75;i++){
    await Promise.all(Array.from({length:4},async(_,k)=>{
      const hosts=[host('a',{retry:k===1,revoked:k===2,fatal:k===3}),host('b')]
      assert.deepEqual(await replay(hosts,{watch}),await replay(hosts))
    }))
  }
  assert.equal(watch.stats().dropped,44)
  while(watch.stats().pending)await tick()
  assert.equal(watch.stats().errors,256)
})
test('one stale device no longer masks a fresh alternative; unknown debt still blocks',async()=>{
  for(const props of [{at:69},{valid:false},{online:false},{commit:undefined}])
    assert.deepEqual((await replay([host('a',props),host('b')],{weighted:true})).calls,['b'])
  assert.equal((await replay([host('a',{debt:undefined}),host('b')],{weighted:true})).hold,'unknown')
})
test('snapshot frozen by value before async processing, telemetry-only freshness',async()=>{
  const args=inputs()
  const watch=observer({enabled:true})
  const done=watch.begin(...args)
  args[3].clear()
  done(0)
  await tick()
  assert.equal(watch.stats().same,1)
})
test('reserve preserves native preference unless an alternative crosses 1 GiB; ignores future failures',async()=>{
  const a=host('a',{free:4095}),b=host('b',{free:4096}),c=host('c',{free:7000})
  for(const faults of [{},{retry:true},{fatal:true},{revoked:true}]){
    const r=await replay([a,{...b,...faults},c],{policy:'reserve'})
    assert.deepEqual(r.plan,['b','a','c'])
  }
  assert.deepEqual((await replay([{...a,free:4096},b,c],{policy:'reserve'})).plan,['a','b','c'])
  assert.deepEqual((await replay([a,{...b,free:4000}],{policy:'reserve'})).plan,['a','b'])
})
test('matched guardrails and retry ceilings with four safe candidates',async()=>{
  for(const policy of ['guarded','weighted','reserve']){
    const hosts=[0,1,2,3].map(i=>host(String(i),{free:3500+1000*i,retry:true}))
    const r=await replay(hosts,{policy})
    assert.equal(r.calls.length,3)
    assert.deepEqual(r.calls,r.plan)
    assert.equal((await replay(hosts,{policy,request:{...job,used:6}})).hold,'lane')
    assert.equal((await replay(hosts,{policy,request:{...job,resumed:true}})).hold,'excluded')
    hosts[0].debt=undefined
    assert.equal((await replay(hosts,{policy})).hold,'unknown')
  }
})
