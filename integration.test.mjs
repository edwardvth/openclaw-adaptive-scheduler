import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {Worker} from 'node:worker_threads'
import {Shadow,observe} from './shadow.mjs'
import {job,host,edge,snap} from './fixtures.mjs'
test('opt-in, no live action',()=>{
 const e=new Shadow()
 assert.deepEqual(observe(e,job(),snap()),{action:'unchanged'})
 observe(e,job('x',{placement:'device'}),snap(),'shadow')
 assert.equal(e.read().rows.length,0)
 const d=observe(e,job(),snap(),'shadow')
 assert.equal(d.action,'unchanged');assert.equal(d.shadow.host,'pc')
})
test('hard gates',()=>{
 for(const patch of [{native:false},{sandbox:false},{freeTier:false},{at:69},{capAt:101},{idle:599},{activityAt:60},{idle:null},{online:false},{free:3071},{slots:0},{commit:3071},{cpu:NaN}]){
 assert.equal(new Shadow().submit(job(),snap([host(patch)])).state,'queued',JSON.stringify(patch))
 }
 for(const patch of [{visible:false},{worktree:false},{portable:false},{allowed:['edge']}])
 assert.equal(new Shadow().submit(job('a',patch),snap([host(),edge])).host,'edge')
})
test('idle gate and same-host recovery through loss',()=>{
 const e=new Shadow(),s=snap([host(),edge])
 const {fence:f}=e.submit(job(),s)
 e.event('a',f,'start',s)
 const active=snap([host({seq:2,idle:0}),edge])
 assert.equal(e.tick(active)[0].state,'paused')
 assert.throws(()=>e.event('a',f,'idle',active))
 e.event('a',f,'lost',active)
 assert.equal(e.tick(snap([edge]))[0].state,'uncertain')
 e.event('a',f,'found',active)
 assert.equal(e.event('a',f,'idle',snap([host({seq:3}),edge])).host,'pc')
})
test('stale lease, replay, conflict and peak history',()=>{
 const e=new Shadow(),s=snap()
 const a=e.submit(job(),s)
 assert.deepEqual(e.submit(job(),s),a)
 assert.throws(()=>e.submit(job('a',{mib:2048}),s))
 const late=snap([host({seq:2})],120)
 assert.throws(()=>e.event('a',a.fence,'start',late))
 const b=e.tick(late)[0]
 assert.notEqual(b.fence,a.fence)
 assert.throws(()=>e.event('a',a.fence,'start',late))
 assert.throws(()=>e.tick(snap([host()],120)))
 e.event('a',b.fence,'start',late)
 for(let i=0;i<2;i++)e.event('a',b.fence,'finish',late,2000)
 assert.deepEqual(e.read().history['code:laptop'],[2000])
 assert.equal(e.submit(job('b'),late).need,2400)
})
test('resident usage counted once, commit independently',()=>{
 for(const commit of [0,512]){
 const e=new Shadow(),s=snap()
 const {fence}=e.submit(job(),s);e.event('a',fence,'start',s)
 const next=snap([host({seq:2,free:3584,commit:3584,reflected:{a:{fence,ram:512,commit}}})])
 assert.equal(e.submit(job('b'),next).state,commit?'reserved':'queued')
 }
})
test('six sessions and four children; FIFO recovery',()=>{
 const e=new Shadow(),s=snap([host({slots:20,free:30000,commit:30000})])
 for(const [kind,max] of [['session',6],['child',4]]){
 for(let i=0;i<max+2;i++)assert.equal(e.submit(job(kind+i,{kind}),s).state,i<max?'reserved':'queued')
 }
 e.event('session0',1,'cancel',s)
 const rows=e.tick(s)
 assert.equal(rows.find(x=>x.key==='session6').state,'reserved')
 assert.equal(rows.find(x=>x.key==='session7').state,'queued')
})
test('two independent SQLite clients contend for last GiB, reopen',async()=>{
 const path=join(mkdtempSync(join(tmpdir(),'as-lab-')),'test.db')
 new Shadow(path).close()
 const barrier=new SharedArrayBuffer(4)
 const results=await Promise.all(['x','y'].map(key=>new Promise((resolve,reject)=>{
 const w=new Worker(new URL('./race.mjs',import.meta.url),{workerData:{key,path,barrier}})
 w.on('error',reject);w.on('message',resolve)
 })))
 assert.deepEqual(results.sort(),['queued','reserved'])
 const e=new Shadow(path)
 assert.equal(e.read().rows.filter(r=>r.state==='reserved').length,1)
 e.close()
})
import {compareAuto} from './adapter.mjs'
test('native ratio first, net pending, shadow divergence',()=>{
 const devices=[host({total:6,available:6,pending:1,admissions:1,idle:0}),{...edge,total:6,available:6,pending:0,admissions:2}]
 const d=compareAuto(new Shadow(),job(),{...snap(),devices},'shadow')
 assert.equal(d.baseline,'pc');assert.equal(d.shadow.host,'edge')
 devices[0].pending=6
 assert.equal(compareAuto(new Shadow(),job(),{...snap(),devices},'shadow').baseline,'edge')
})
test('post-reserve activity and pressure block start; no new admissions under external lane saturation',()=>{
 const e=new Shadow(),s=snap()
 const {fence}=e.submit(job(),s)
 for(const patch of [{idle:1},{free:2500},{native:false},{slots:0}]){
 assert.throws(()=>e.event('a',fence,'start',snap([host({seq:2,...patch})])))
 }
 const b=new Shadow()
 s.used.child=4
 assert.equal(b.submit(job(),s).state,'queued')
 assert.throws(()=>b.event('a',undefined,'reserve',s))
})
