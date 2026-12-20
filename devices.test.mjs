import test from 'node:test'
import assert from 'node:assert/strict'
import {Shadow} from './shadow.mjs'
import {host,snap,job,edge} from './fixtures.mjs'
import {samples,evaluate} from './observer.mjs'
const always={mode:'always-on'}
function start(profiles){
 const e=new Shadow(':memory:',undefined,profiles)
 const s=snap(),r=e.submit(job(),s)
 e.event('a',r.fence,'start',s)
 return e
}
for(const minutes of [15,3])test('automatic pause and same-host resume at '+minutes+' minutes',()=>{
 const e=start(minutes===15?{}:{pc:{mode:'personal',idleMinutes:minutes}})
 let seq=1
 const tick=(idle,patch={})=>e.tick(snap([host({idle,seq:++seq,...patch}),edge]))[0]
 for(const idle of [0,minutes*60-1,0,minutes*60-1])assert.equal(tick(idle).state,'paused')
 for(const patch of [{free:1},{slots:0},{native:false},{activityAt:0},{idle:null}])
  assert.equal(tick(minutes*60,patch).state,'paused')
 const r=tick(minutes*60)
 assert.deepEqual([r.state,r.host,r.fence],['running','pc',1])
 e.close()
})
test('always-on ignores activity, not stale capacity or locality',()=>{
 const e=start({pc:always}),s=snap([host({seq:2,idle:null,activityAt:null})])
 assert.equal(e.event('a',1,'activity',s).state,'running')
 assert.equal(e.tick(s)[0].state,'running')
 assert.equal(e.tick(snap([host({seq:3,capAt:0})]))[0].state,'paused')
 e.close()
 const l=new Shadow(':memory:',undefined,{pc:always})
 assert.equal(l.submit(job('x',{portable:false}),snap()).state,'queued')
 l.close()
})
test('local personal device obeys activity; telemetry cannot override owner',()=>{
 const e=new Shadow()
 assert.equal(e.submit(job(),snap([{...edge,idle:0,mode:'always-on'}])).state,'queued')
 e.close()
})
test('reject malformed profiles',()=>{
 for(const pc of [null,{mode:'server'},...[-1,0,1.2,1441,null,'5'].map(idleMinutes=>({mode:'personal',idleMinutes}))])
  assert.throws(()=>new Shadow(':memory:',undefined,{pc}))
})
test('observer ordinal policy, no activity required on always-on',()=>{
 const feed=samples({0:always,1:{mode:'personal',idleMinutes:2}})
 for(const [k,idle,result] of [[0,null,'same'],[1,119,'hold'],[1,120,'same'],[2,899,'hold'],[2,900,'same']]){
  assert.ok(feed.ingest(k,host({boot:1,verifiedBoot:1,valid:true,idle,activityAt:k?100:null,seq:idle??1}),100))
  assert.equal(evaluate({kind:'child',used:0,need:512,hosts:[{s:feed.read(k,100),slots:1,debt:0}]}).result,result)
 }
})
test('direct activity invalidates old idle evidence',()=>{
 const e=start({})
 e.event('a',1,'activity',snap())
 assert.equal(e.tick(snap())[0].state,'paused')
 assert.throws(()=>e.event('a',1,'idle',snap()),/hold/)
 e.close()
})
