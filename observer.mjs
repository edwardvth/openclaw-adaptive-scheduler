import {threshold} from './policy.mjs'
// Dev only. Single clock in seconds. Keys are ephemeral integer ordinals assigned
// by a trusted producer, never device IDs. No dispatch or storage dependencies.
const nat = n => Number.isSafeInteger(n) && n >= 0
const key = n => nat(n) && n < 256
const unknown = {result:'unknown'}
const fresh = (at,now) => nat(at) && at<=now && now-at<=30
export function samples(profiles={}){
  profiles=structuredClone(profiles)
  const rows = new Map()
  return {
    // boot is a trusted increasing generation, not an arbitrary client token.
    ingest(k,s,now){
      if (!key(k) || !nat(now)) return false
      const old=rows.get(k)
      try {
        const {boot,seq,at,capAt,valid,online,free,commit,cpu,idle,activityAt}=s
        if (!nat(boot)||!nat(seq)||!nat(s.verifiedBoot)||s.verifiedBoot!==boot ||
            (old && (boot<old.boot || (boot===old.boot && seq<old.seq)))) throw Error()
        const delay=threshold(profiles,k)
        const data={delay,boot,seq,at,capAt,valid,online,free,commit,cpu,idle,activityAt}
        if (!fresh(at,now)||!fresh(capAt,now)||(delay&&(!fresh(activityAt,now)||!nat(idle)))||
            valid!==true||online!==true||![free,commit,cpu].every(nat)||cpu>100 ||
            (old && boot===old.boot && seq===old.seq &&
             (!old.ok || Object.keys(data).some(p=>old[p]!==data[p])))) {
          rows.set(k,{boot,seq,ok:false})
          return false
        }
        rows.set(k,{...data,ok:true})
        return true
      } catch {
        if (old) old.ok=false
        return false
      }
    },
    read(k,now){
      const r=rows.get(k)
      if(r?.ok && [r.at,r.capAt,r.delay?r.activityAt:r.at].every(t=>fresh(t,now))) return {...r}
    },
    clear(){ rows.clear() }
  }
}
export function snapshot(job,candidates,lookup,feed){
  if(job.autoDevice!==true||job.newBackground!==true||job.visible!==true||
     job.consumesWorkerSlot!==true||job.pinned!==false||job.resumed!==false||
     !['session','child'].includes(job.kind)||(job.kind==='child'&&job.worktree!==true)) return
  const {kind,used,need,now}=job
  if(!nat(now)||!nat(used)||!nat(need)||!need||!Array.isArray(candidates)||
     !candidates.length||candidates.length>32) throw Error()
  const seen=new Set()
  const hosts=candidates.map(({deviceId,availableSlots:slots})=>{
    const {k,debt}=lookup(deviceId)
    if(!key(k)||seen.has(k)||!nat(slots)||!slots||slots>1024) throw Error()
    seen.add(k)
    return {k,slots,debt:nat(debt)?debt:null,s:feed.read(k,now)}
  })
  return {kind,used,need,hosts}
}
export function evaluate({kind,used,need,hosts}){
  if(hosts.some(h=>h.debt===null)||hosts.every(h=>!h.s)) return unknown
  if(used>=(kind==='child'?4:6)) return {result:'lane'}
  let best=-Infinity,index=-1,reason
  for(const [i,{s,slots,debt}] of hosts.entries()){
    if(!s){if(i===0)reason='unavailable';continue}
    const room=Math.min(s.free,s.commit)-2048-debt-need
    const why=s.delay&&s.idle<s.delay?'active':room<0?'memory':null
    if(i===0) reason=why
    if(why) continue
    const score=room/1024+slots+(1-s.cpu/100)
    if(score>best){ best=score; index=i }
  }
  return index<0?{result:'hold'}:{result:index===0?'same':reason??'weight',index}
}
export function observer({enabled=false,consume=evaluate}={}){
  let queue=[],timer,serial=0
  const counts={accepted:0,dropped:0,errors:0,expired:0,failed:0,retried:0,finalDiff:0,comparable:0}
  const open=new Map()
  function expire(id){if(open.delete(id))counts.expired++}
  function complete(id,final){
    const row=open.get(id)
    if(!row)return
    open.delete(id)
    clearTimeout(row.expiry)
    if(!Number.isInteger(final)||final< -1||final>=row.frame.hosts.length){counts.errors++;return}
    row.final=final
    queue.push(row)
    counts.accepted++
    if(!timer)timer=setImmediate(drain)
  }
  function drain(){
    timer=undefined
    const work=queue.splice(0,32)
    for(const row of work){
      try{
        if(performance.now()-row.start>=86400000){counts.expired++;continue}
        const {result,index}=consume(row.frame)
        counts[result]=(counts[result]??0)+1
        if(row.final<0) counts.failed++
        else {
          if(row.final!==0) counts.retried++
          if(index!==undefined){
            counts.comparable++
            if(row.final!==index) counts.finalDiff++
          }
        }
      }catch{ counts.errors++ }
    }
    if(queue.length) timer=setImmediate(drain)
  }
  return {
    begin(job,candidates,lookup,feed){
      if(!enabled) return
      try{
        const frame=snapshot(job,candidates,lookup,feed)
        if(!frame) return
        if(queue.length+open.size>=256){counts.dropped++;return}
        const id=++serial
        const expiry=setTimeout(expire,60000,id).unref()
        open.set(id,{frame,id,start:performance.now(),expiry})
        return complete.bind(null,id)
      }catch{ counts.errors++ }
    },
    stats:()=>({...counts,pending:queue.length+open.size}),
    stop(){enabled=false;queue=[];clearImmediate(timer);for(const r of open.values())clearTimeout(r.expiry);open.clear()}
  }
}
