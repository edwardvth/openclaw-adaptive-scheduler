// Test harness only: all dispatch callbacks in replay are synthetic.
import {replay} from '../native-lab.mjs'
import {observer} from '../observer.mjs'
import {setImmediate as tick} from 'node:timers/promises'
export async function ownerShadow(store,hosts,request){
 const profiles={},ids=new Set()
 let enabled=hosts.length>0 && hosts.length<=32
 for(const [k,h] of hosts.entries()){
  if(ids.has(h.id))throw Error('duplicate device')
  ids.add(h.id)
  if(!enabled)continue
  try{
   const {policy}=store.read(h.id)
   // Conservative mixed-mode rule: abstain rather than rank an Off device.
   if(!policy)enabled=false
   else profiles[k]=policy
  }catch{enabled=false}
 }
 const watch=observer({enabled})
 try{
  const trace=await replay(hosts,{request,watch,profiles,policy:'raw'})
  await tick()
  return {trace,enabled,stats:watch.stats()}
 }finally{watch.stop()}
}
