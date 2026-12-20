import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {ownerStore} from './native/owner-store.mjs'
import {ownerShadow} from './native/owner-shadow.mjs'
import {host,job,replay} from './native-lab.mjs'
import {changeDraft,draftFor} from './native/work-balancer.ts'
const owner=()=>({gateway:'lab',owner:'one',isOwner:true,devices:new Set(['a','b'])})
const draft=(mode,minutes='15')=>draftFor(changeDraft(changeDraft(new Map(),'a',{mode}),'a',{minutes}),'a')
test('owner scope, revocation, invalid input and Off tombstones',()=>{
 const a=owner(),s=ownerStore(':memory:',()=>a)
 assert.throws(()=>s.write('c',draft('personal'),0),/denied/)
 assert.throws(()=>s.write('a',draft('personal','0'),0),/invalid/)
 s.write('a',draft('personal'),0)
 a.owner='two';assert.equal(s.read('a').revision,0)
 a.owner='one';a.gateway='other';assert.equal(s.read('a').revision,0)
 a.gateway='lab';a.isOwner=false
 assert.throws(()=>s.read('a'),/denied/)
 assert.throws(()=>s.write('a',draft('always-on'),1),/denied/)
 a.isOwner=true;s.write('a',{mode:'off',minutes:'15'},1)
 assert.deepEqual(s.read('a'),{revision:2,policy:null})
 assert.throws(()=>s.write('a',draft('personal'),0),/conflict/)
 s.close()
})
test('restart, stale writer, device reorder, fresh activity and unchanged native trace',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'awb-')),p=join(dir,'fixture.db')
 const a=owner(),open=()=>ownerStore(p,()=>a)
 let s=open()
 const other=open()
 t.after(()=>{s.close();other.close();rmSync(dir,{recursive:true})})
 s.write('a',draft('personal','3'),0)
 assert.throws(()=>other.write('a',draft('always-on'),0),/conflict/)
 s.write('b',draft('always-on'),0)
 s.close();s=open()
 for(const idle of [179,180]){
  const hosts=[host('b',{idle:0}),host('a',{idle})]
  const {trace,stats}=await ownerShadow(s,hosts)
  assert.deepEqual(trace,await replay(hosts))
  assert.equal(stats[idle===179?'active':'same'],1)
 }
 const hosts=[host('a'),host('b')]
 for(const patch of [{used:6},{used:4,kind:'child',worktree:true}]){
  assert.equal((await ownerShadow(s,hosts,{...job,...patch})).stats.lane,1)
 }
 assert.equal((await ownerShadow(s,hosts,{...job,resumed:true})).stats.accepted,0)
 a.devices.delete('a')
 assert.equal((await ownerShadow(s,hosts)).enabled,false)
 a.devices.add('a')
 s.write('a',{mode:'off',minutes:'15'},1)
 const result=await ownerShadow(s,hosts)
 assert.equal(result.stats.accepted,0)
 assert.deepEqual(result.trace,await replay(hosts))
})

test('pinned Auto: grant revocation before dispatch and between retries never falls through',async t=>{
 const a=owner()
 a.devices.add("c")
 const s=ownerStore(":memory:",()=>a)
 t.after(()=>s.close())
 for(const id of a.devices)s.write(id,draft('always-on'),0)
 for(const stage of ['prepare','profile','grant','lifetime']){
  for(const afterCalls of stage==='prepare'?[0]:[0,1]){
   const request={...job,checkWorkerHooks:true,revoke:{stage,afterCalls}}
   const hosts=[host('a',{retry:true}),host("b"),host("c")]
   const {trace,stats}=await ownerShadow(s,hosts,request)
   assert.deepEqual(trace,await replay(hosts,{request}))
   assert.deepEqual(trace.plan,["a","b","c"])
   assert.equal(trace.error,'fixture revoked: '+stage)
   assert.deepEqual(trace.calls,afterCalls?['a']:[])
   assert.equal(trace.releases,stage==='prepare'?0:1)
   assert.equal(stats.failed,1)
   assert.equal(stats.comparable,0)
   assert.equal(stats.pending,0)
  }
 }
})

test('pinned Auto: slot race at first attempt and retry preserves order and cleanup',async t=>{
 const a=owner()
 a.devices.add('c')
 const s=ownerStore(':memory:',()=>a)
 t.after(()=>s.close())
 for(const id of a.devices)s.write(id,draft('always-on'),0)
 for(const kind of ['session','child']){
  const request={...job,kind,worktree:true,used:kind==='session'?5:3}
  for(const [first,expected] of [[{pendingAtAttempt:3},['c']],[{retry:true},['a','c']]]){
   const hosts=[host('a',first),host('b',{pendingAtAttempt:3}),host('c',{pendingAtAttempt:2})]
   const {trace,stats}=await ownerShadow(s,hosts,request)
   assert.deepEqual(trace,await replay(hosts,{request}))
   assert.deepEqual(trace.order,['a','b','c'])
   assert.deepEqual(trace.calls,expected)
   assert.equal(trace.final,'c')
   assert.equal(trace.releases,1)
   assert.equal(stats.finalDiff,1)
   assert.equal(stats.comparable,1)
   assert.equal(stats.pending,0)
  }
 }
 const hosts=['a','b','c'].map(id=>host(id,{pendingAtAttempt:3}))
 const {trace,stats}=await ownerShadow(s,hosts,job)
 assert.deepEqual(trace,await replay(hosts))
 assert.deepEqual(trace.calls,[])
 assert.match(trace.error,/at-capacity/)
 assert.equal(trace.releases,1)
 assert.equal(stats.failed,1)
})
