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
