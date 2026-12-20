// Execute the trusted patch's new TS modules, replacing only imports with explicit test bindings.
// No Gateway, credential, network or live state path.
import test from 'node:test'
import assert from 'node:assert/strict'
import {stripTypeScriptTypes,createRequire} from 'node:module'
import {createHash} from 'node:crypto'
import {readFileSync,mkdtempSync,rmSync,readdirSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import path from 'node:path'
import {previewPolicy} from './work-balancer.ts'
const root=process.env.OPENCLAW_DIST??path.resolve(path.dirname(process.execPath),'../lib/node_modules/openclaw/dist')
const fromDist=createRequire(path.resolve(root,'index.js'))
const json=fromDist('@openclaw/fs-safe/json')
const locks=fromDist('@openclaw/fs-safe/file-lock')
const patch=readFileSync(new URL('owner-rpc.patch',import.meta.url),'utf8')
function compile(name,symbol,bindings){
 const block=patch.split('--- /dev/null\n').find(x=>x.split('\n')[0].endsWith('/'+name))
 const ts=block.split('\n').slice(2).filter(line=>line.startsWith('+')).map(line=>line.slice(1)).join('\n')
 const js=stripTypeScriptTypes(ts).replace(/^import .*;$/gm,'').replace(/^export /gm,'')
 return Function(...Object.keys(bindings),'"use strict";\n'+js+'\nreturn '+symbol)(...Object.values(bindings))
}
const editor=compile('balance-client.ts','createBalanceEditor',{previewPolicy})
const owner=()=>({recoveryScope:'synthetic-hello-scope',authenticatedUserProfile:{profileId:'gateway-owner'},isDeviceTokenAuth:false,connect:{device:{id:'d1'}},
 internal:{authenticatedOperator:true,authenticatedControlUi:true,controlUiAdmin:true,operatorDeviceTokenIdentity:{deviceId:'d1',key:'k'}}})
const device='node:one', personal={mode:'personal',idleMinutes:19},always={mode:'always-on'}
const set={device,expected:0,policy:personal}
function setup(t){
 const dir=mkdtempSync(path.join(tmpdir(),'awb-rpc-'))
 t.after(()=>rmSync(dir,{recursive:true,force:true}))
 const env={client:owner(),current:true,paired:['one','two'],guard:()=>{},onList:()=>{}}
 function load(){
  const handlers=compile('nodes.balance.ts','balanceHandlers',{
   createHash,path,GATEWAY_OWNER_PROFILE_ID:'gateway-owner',
   ErrorCodes:{INVALID_REQUEST:'denied',UNAVAILABLE:'unavailable'},errorShape:(code,message)=>({code,message}),
   resolveStateDir:()=>dir,
   listNodePairing:async()=>{env.onList();return {paired:env.paired.map(nodeId=>({nodeId}))}},
   readGatewayRequestMutationAuthority:()=>({assertCurrent:()=>env.guard()}),
   JsonFileReadError:json.JsonFileReadError,readJsonSync:json.readJsonSync,writeJsonSync:json.writeJsonSync,
   withFileLock:(file,o,fn)=>locks.withFileLock(file,{retry:o.retries,staleMs:o.stale,
    staleRecovery:o.staleRecovery,payload:()=>({pid:process.pid}),shouldReclaim:()=>false},fn)
  })
  return async(method,params)=>{
   let response
   await handlers[method]({params,client:env.client,hasCurrentClientAuthority:()=>env.current,
    respond:(ok,data,error)=>{assert.equal(response,undefined);response={ok,data,error}}})
   if(!response.ok)throw Error(response.error.code)
   return response.data
  }
 }
 const request=load()
 return {dir,env,load,request,get:(id=device)=>request('node.balance.get',{device:id}),
   save:(params=set)=>request('node.balance.set',params)}
}

test('catalog registers both admin methods and marks writes as control plane',()=>{
 for(const op of ['get','set'])assert.ok(patch.includes('["node.balance.'+op+'", "nodes", "operator.admin"'))
 assert.match(patch,/node\.balance\.set.*PROFILE_DEPENDENT.*CONTROL_PLANE_WRITE/)
 assert.match(patch,/\+  \.\.\.balanceHandlers,/)
})
test('deny anonymous, non-owner admin, unverified, synthetic, revoked and spoofed identity',async t=>{
 const {env,get,save,dir}=setup(t)
 for(const client of [null,{}, {...owner(),authenticatedUserProfile:{profileId:'other'}},
    {...owner(),internal:{...owner().internal,operatorDeviceTokenIdentity:null}},{...owner(),connect:{device:{id:'d2'}}},{...owner(),connect:{}},{...owner(),invalidated:true},
    ...['authenticatedOperator','authenticatedControlUi','controlUiAdmin','syntheticClient','agentRuntimeIdentity']
     .map(k=>({...owner(),internal:{...owner().internal,[k]:!owner().internal[k]}}))]){
   env.client=client
   await assert.rejects(get(),/denied/)
   await assert.rejects(save(),/denied/)
 }
 env.client=owner()
 for(const p of [{owner:'gateway-owner'},{device:'node:unknown'},{device:'../other'},
    {expected:-1},{policy:{mode:'always-on',idleMinutes:3}},...['1',0,1.1,1441].map(idleMinutes=>({policy:{...personal,idleMinutes}}))])
   await assert.rejects(save({...set,...p}),/denied/)
 env.onList=()=>{env.current=false}
 await assert.rejects(save(),/denied/)
 env.current=true;env.onList=()=>{}
 let checks=0
 env.guard=()=>{if(++checks===4)throw Error('retired')}
 await assert.rejects(save(),/unavailable/)
 assert.equal(checks,4)
 assert.deepEqual(readdirSync(dir),[])
})
test('reload exact disk state across handlers, separate profiles, stale and Off revisions',async t=>{
 const {save,get,load,env}=setup(t)
 assert.deepEqual(await get(),{policy:null,revision:0})
 await save()
 await save({...set,device:'gateway',policy:always})
 await save({...set,device:'node:two',policy:null})
 const reload=load()
 for(const [id,policy] of [[device,personal],['gateway',always],['node:two',null]])
  assert.deepEqual(await reload('node.balance.get',{device:id}),{policy,revision:1})
 assert.deepEqual(await save(),{conflict:true})
 assert.deepEqual(await save({...set,expected:1,policy:null}),{policy:null,revision:2})
 assert.deepEqual(await save(),{conflict:true})
 env.paired=[]
 await assert.rejects(get(),/denied/)
})
test('concurrent same-revision saves have one winner; malformed disk state never resets',async t=>{
 const {save,get,dir}=setup(t)
 const result=await Promise.all([save(),save({...set,policy:always})])
 assert.equal(result.filter(x=>x.conflict).length,1)
 assert.deepEqual(await get(),result.find(x=>x.revision===1))
 const file=path.join(dir,readdirSync(dir)[0])
 for(const broken of ['{','null','{"revision":0,"policy":null}']){
  writeFileSync(file,broken)
  await assert.rejects(save(),/unavailable/)
  assert.equal(readFileSync(file,'utf8'),broken)
 }
})
test('patched client loads before saving, detects conflict, rejects retired device and connection',async t=>{
 const {request,get}=setup(t)
 let selected=device,current=true,applied,status
 const make=()=>editor(()=>selected,()=>({request,current:()=>current}),d=>{applied=d},s=>{status=s})
 const a=make(),b=make()
 const draft={mode:'personal',minutes:'19'}
 await a(draft);assert.equal(status,'failed')
 await a();await b()
 await a(draft);assert.equal(status,'saved')
 await b({mode:'always-on',minutes:'15'});assert.equal(status,'conflict')
 await b();assert.deepEqual(applied,draft)
 selected='node:two'
 await b(draft);assert.equal(status,'failed')
 await b();assert.equal(applied.mode,'off')
 current=false;await b(draft);assert.equal(status,'failed')
 assert.equal((await get(selected)).revision,0)
 current=true
 const pending=a();selected=device;await pending
 assert.equal(status,'failed')
 assert.equal((await get()).revision,1)
})
