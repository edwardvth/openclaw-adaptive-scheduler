// TEST ONLY: execute hash-pinned excerpts from the local installation in memory.
// No Gateway imports, network, real auth or worker dispatch. Never load unpinned JS.
import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {resolve,dirname} from 'node:path'
import {evaluate,snapshot,samples} from './observer.mjs'
const dist=process.env.OPENCLAW_DIST??resolve(dirname(process.execPath),'../lib/node_modules/openclaw/dist')
function load(name,hash){
  const src=readFileSync(resolve(dist,name+'.mjs'),'utf8')
  if(createHash('sha256').update(src).digest('hex')!==hash) throw Error('unsupported bundle: '+name)
  return src
}
function cut(src,a,b){
  const start=src.indexOf(a),end=src.indexOf(b,start+1)
  if(start<0||end<0)throw Error('bundle drift')
  return src.slice(start,end)
}
const d=load('sessions-dispatch-DgWD1-tj','1882b918932d7c8b7c6304b923c21bf953d4f69fbebf777b5da7af38ffa1a7ac')
const f=load('placement-dispatch-failure-CpKi6DlC','c0f41eb197292af01ddb559ac6e6c5b9971ec7f935175deb0292807516f26a99')
const c=load('worker-capacity-CYt4uoL6','510772afbb6ead319336578200c913aa5ce5ed09abc726680be06ef32ad820b5')
const p=load('placement-target-DmLqLQeL','e1e5e603ac5f385bbd787888a4f82331b1329120b08c0254f030819b81df7e0c')
const source=[
  cut(c,'function availableWorkerSlots','function parseWorkerCapacity'),
  cut(f,'var DevicePlacementUnavailableError','//!src/gateway/worker-environments/placement-authorization'),
  cut(f,'function composePlacementAuthorization','//!src/gateway/worker-environments/placement-dispatch'),
  cut(f,'function canRetryDeviceDispatch','function workerDisappearanceError'),
  cut(p,'function isFailedWorkerPlacementEnvironmentGone','export{'),
  cut(d,'async function selectDevicePlacementCandidates','//!src/gateway/'),
  cut(d,'async function withWorkerPlacementAuthorization','//!src/gateway/'),
  cut(d,'const MAX_AUTO_DEVICE_PLACEMENT_ATTEMPTS',';const REQUIRED_SANDBOX'),
  'return {selectDevicePlacementCandidates,DevicePlacementUnavailableError,run:async ({o,T,assertCloudProfileAllowed,_,S,n,y,b,x,c,d,f,u,w,r,a,i,p,h=false})=>'+
    cut(d,'await withWorkerPlacementAuthorization(o,async',';if(`invalid`in e)')+'}'
].join(';\n')
const api={
  resolveDeviceWorkerAvailability:(service,id)=>service.lookup(id),
  resolveNodeWorkerExecutionIssue:()=>undefined,resolveNodeCommandAllowlist:()=>new Set(),
  readNodeSessionWithheldCommands:()=>[],resolveRequiredNodeCommandAuthority:()=>undefined,
  deviceUnavailableText:(id,x)=>x.unavailableReason??'unavailable',
  resolveWorkerPlacementDestination:({deviceId})=>({ok:true,value:{deviceId}}),
  emitSessionsChanged:()=>{},readSessionWorkerPlacementAsync:({context})=>context.current,
  formatErrorMessage:e=>e.message,SessionMutationAuthorizationChangedError:class extends Error{}
}
const native=Function(...Object.keys(api),'"use strict";'+source)(...Object.values(api))
const limit=Number(d.match(/MAX_AUTO_DEVICE_PLACEMENT_ATTEMPTS=(\d+)/)[1])
export const job={autoDevice:true,visible:true,newBackground:true,pinned:false,resumed:false,
  consumesWorkerSlot:true,kind:'session',now:100,used:0,need:1024}
export const host=(id,props={})=>({id,total:4,available:3,pending:0,admissions:0,debt:0,
  boot:1,verifiedBoot:1,seq:1,at:100,capAt:100,valid:true,online:true,
  free:5000,commit:8000,cpu:50,idle:900,activityAt:100,...props})
export async function replay(hosts,{watch,weighted=false,policy=weighted?"weighted":"raw",request=job,profiles={},strict=false}={}){
  const map=new Map(hosts.map((h,k)=>[h.id,{...h,k,reads:0}]))
  const feed=samples(profiles)
  for(const h of map.values())feed.ingest(h.k,h,request.now)
  const lookup=id=>map.get(id)
  const service={get:()=>undefined,lookup(id){
    const h=lookup(id)
    return {available:!h.denied&&!(h.reads++ && h.revoked),node:{nodeId:id,commands:[],
      workerHost:{capacity:{total:h.total,available:h.available,reclaimableIdle:h.reclaimable}}}}
  }}
  const calls=[],u={sessionId:'fixture',sessionKey:'key',agentId:'a'}
  const n={nodeRegistry:new Map(),workerEnvironmentService:service}
  const x={consumesWorkerSlot:request.consumesWorkerSlot,requiredNodeCommands:[]}
  // The pinned selector reads pending first; the native retry loop checks it again.
  const pending=(id,sessionId)=>sessionId===u.sessionId
    ? lookup(id).pendingAtAttempt??lookup(id).pending : lookup(id).pending
  const selected=await native.selectDevicePlacementCandidates({
    environments:hosts.map(h=>({id:'node:'+h.id,type:'node',sessionHost:true,status:h.disconnected?'offline':'available',
      issues:h.update?[{code:'update-required'}]:[]})),
    nodeRegistry:n.nodeRegistry,environmentService:service,executionMode:'worker-turn',requirement:x,
    getPendingDispatchCount:pending,getAdmittedSessionCounts:()=>new Map(hosts.map(h=>[h.id,h.admissions]))
  })
  if(!selected.ok)return {error:selected.error,calls}
  const order=selected.candidates.map(h=>h.deviceId)
  if(strict&&order.some(id=>!feed.read(lookup(id).k,request.now)))feed.clear()
  const finish=watch?.begin(request,selected.candidates,lookup,feed)
  let S=order.slice(0,limit)
  // Counterfactual lab mode only: prefer best safe candidate, retain native
  // order among safe retries. No calls for unknown/held or excluded requests.
  if(!['raw','guarded','weighted','reserve'].includes(policy))throw Error('unknown policy')
  if(policy!=='raw'){
    let frame
    try{frame=snapshot(request,selected.candidates,lookup,feed)}catch{}
    const best=frame&&evaluate(frame)
    if(best?.index===undefined)return {order,hold:best?.result??'excluded',calls}
    const safe=order.filter((_,i)=>evaluate({...frame,hosts:[frame.hosts[i]]}).index===0)
    let first=policy==='weighted'?order[best.index]:safe[0]
    if(policy==='reserve'){
      first=safe.find(id=>{
        const {s,debt}=frame.hosts[order.indexOf(id)]
        return Math.min(s.free,s.commit)-2048-debt-frame.need>=1024
      })??safe[0]
    }
    S=[first,...safe.filter(id=>id!==first)].slice(0,limit)
  }
  const trace={order,plan:S,calls,grants:0,releases:0}
  // Synthetic revocations exercise the pinned authorization wrapper and catch path.
  // No tokens, client session or external grant service.
  const check=stage=>{
    if(request.revoke?.stage===stage && request.revoke.afterCalls===calls.length)
      throw new api.SessionMutationAuthorizationChangedError('fixture revoked: '+stage)
  }
  const o={prepareWorkerGrant:()=>{
    check('prepare')
    return {assertCurrent:()=>check('grant'),assertLifetimeCurrent:()=>check('lifetime'),
      release(){trace.releases++}}
  }}
  const d={getPendingDeviceDispatchCount:pending,dispatch(e,notify,auth){
    auth()
    if(request.checkWorkerHooks){
      auth.assertWorkerGrant()
      auth.assertWorkerLifetime()
    }
    calls.push(e.deviceId)
    const h=lookup(e.deviceId)
    if(h.fatal)throw Error('fatal')
    if(h.retry){
      n.current={...u,state:'failed',environmentId:'mock',generation:1}
      notify(n.current)
      if(h.changed)n.current={...n.current,generation:2}
      throw new native.DevicePlacementUnavailableError(e.deviceId,'lost')
    }
    return {deviceId:e.deviceId}
  }}
  try{
    const out=await native.run({o,T:{deviceId:S[0]},assertCloudProfileAllowed(){trace.grants++;check('profile')},
      _:true,S,n,y:'openclaw',b:'worker-turn',x,c:{},d,f:u.sessionId,u,w:{kind:'fixture'}})
    trace.final=out.placement.deviceId
  }catch(e){trace.error=e.message}
  finish?.(trace.final===undefined?-1:order.indexOf(trace.final))
  return trace
}
