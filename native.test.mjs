import test from 'node:test'
import assert from 'node:assert/strict'
import {changeDraft,draftFor,previewPolicy} from './native/work-balancer.ts'
import {threshold} from './policy.mjs'
test('Systems drafts are device-local and match engine minutes',()=>{
 let m=new Map()
 const read=id=>previewPolicy(draftFor(m,id))
 assert.equal(read('pc'),null)
 m=changeDraft(m,'pc',{mode:'personal'})
 assert.equal(threshold({pc:read('pc')},'pc'),900)
 m=changeDraft(m,'pc',{minutes:'8'})
 m=changeDraft(m,'server',{mode:'always-on'})
 assert.equal(threshold({pc:read('pc')},'pc'),480)
 assert.equal(threshold({server:read('server')},'server'),0)
 m=changeDraft(m,'server',{mode:'off'})
 assert.equal(read('server'),null)
 assert.equal(read('pc').idleMinutes,8)
})
test('Systems rejects invalid idle drafts',()=>{
 for(const minutes of ['','0','-1','0.5','1441','Infinity'])assert.equal(previewPolicy({mode:'personal',minutes}),undefined)
})
