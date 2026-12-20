import {threshold} from './policy.mjs'
import {DatabaseSync} from 'node:sqlite'
import {rank} from './rank.mjs'
import {transition} from './lifecycle.mjs'
import {createHash} from 'node:crypto'
const id=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,64}$/.test(x)
const nat=x=>Number.isSafeInteger(x)&&x>=0
const fresh=(t,n)=>nat(t)&&t<=n&&n-t<=30
const digest=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex')
const live=x=>['reserved','running','paused','uncertain'].includes(x.state)
const managed=h=>h.type==='laptop'
function healthy(h,n,profiles){
 const delay=threshold(profiles,h.id)
 if(!fresh(h.at,n)||!fresh(h.capAt,n)||h.online!==true)return 'stale'
 if(delay&&(!fresh(h.activityAt,n)||!nat(h.idle)||h.idle<delay))return 'activity'
 if(![h.free,h.commit,h.slots,h.cpu].every(nat)||h.cpu>100)return 'invalid'
}
function authorized(h,j){
 return j.allowed.includes(h.id)&&h.native===true&&h.sandbox===true&&h.freeTier===true&&
 (h.type==='local'||(managed(h)&&j.portable===true&&j.visible===true&&j.worktree===true))
}
function capacity(h,leases){
 // External slots already net pending. Shadow leases are additional and disjoint.
 let ram=h.free,commit=h.commit
 for(const l of leases){
  const m=h.reflected?.[l.key]
  const valid=m?.fence===l.fence&&l.state!=='reserved'
  ram-=Math.max(0,l.need-(valid&&nat(m.ram)?m.ram:0))
  commit-=Math.max(0,l.need-(valid&&nat(m.commit)?m.commit:0))
 }
 return Math.min(ram,commit)-(managed(h)?2048:1536)
}
export function choose(j,s,rows,history={},weights={ram:1,slots:1,cpu:1},profiles){
 const reasons={},options=[],needs=new Map()
 const busy=rows.filter(live)
 const capped=busy.filter(x=>x.kind===j.kind).length+s.used[j.kind]>=(j.kind==='session'?6:4)
 for(const h of s.hosts){
  const leases=busy.filter(x=>x.host===h.id)
  const peaks=[...(history[j.cls+':'+h.type]??[])].sort((a,b)=>a-b)
  const need=Math.max(j.mib,Math.ceil((peaks[Math.ceil(peaks.length*.95)-1]??512)*1.2))
  const slots=h.slots-leases.length
  let why=!authorized(h,j)?'policy':healthy(h,s.now,profiles)??(capped?'lane':slots<=0?'slots':null)
  if(!why){
   const headroom=capacity(h,leases)-need
   if(headroom<0)why='memory'
   else {options.push({id:h.id,headroom,slots,cpu:h.cpu});needs.set(h.id,need)}
  }
  if(why)Object.defineProperty(reasons,h.id,{value:why,enumerable:true})
 }
 if(!options.length)return {reasons}
 // Already deducted host-specific predicted need; common offset preserves ranking.
 const best=rank(options,0,weights)[0]
 return {host:best.id,score:best.score,need:needs.get(best.id),reasons}
}
export class Shadow{
 constructor(path=':memory:',weights,profiles={}){
  this.profiles=structuredClone(profiles)
  for(const k of Object.keys(this.profiles))threshold(this.profiles,k)
  this.weights=weights
  this.db=new DatabaseSync(path)
  this.db.exec("PRAGMA busy_timeout=3000; CREATE TABLE IF NOT EXISTS lab(id INTEGER PRIMARY KEY, data TEXT)")
  this.db.prepare('INSERT OR IGNORE INTO lab VALUES(1,?)').run(JSON.stringify({rows:[],history:{},seq:0,now:0,seen:{}}))
 }
 close(){this.db.close()}
 read(){return JSON.parse(this.db.prepare('SELECT data FROM lab WHERE id=1').get().data)}
 tx(s,fn){
  this.db.exec('BEGIN IMMEDIATE')
  try{
   const d=this.read()
   if(!nat(s.now)||s.now<d.now||!nat(s.used.session)||!nat(s.used.child)||!Array.isArray(s.hosts))throw Error('snapshot')
   d.now=s.now
   const ids=new Set()
   for(const h of s.hosts){
    if(!id(h.id)||ids.has(h.id)||!nat(h.seq))throw Error('host')
    ids.add(h.id)
    const k='h:'+h.id,old=d.seen[k],hash=digest(h)
    if(old&&(old.seq>h.seq||(old.seq===h.seq&&old.hash!==hash)||old.type!==h.type))throw Error('replay')
    d.seen[k]={seq:h.seq,hash,type:h.type}
   }
   const result=fn(d)
   this.db.prepare('UPDATE lab SET data=? WHERE id=1').run(JSON.stringify(d))
   this.db.exec('COMMIT')
   return result
  }catch(e){this.db.exec('ROLLBACK');throw e}
 }
 submit(input,s){
  const {key,kind,cls,mib,allowed,portable,visible,worktree}=input
  if(!id(key)||!id(cls)||!['session','child'].includes(kind)||!nat(mib)||!mib||!Array.isArray(allowed)||!allowed.length||!allowed.every(id))throw Error('invalid or denied')
  const j={key,kind,cls,mib,allowed:[...new Set(allowed)].sort(),portable:portable===true,visible:visible===true,worktree:worktree===true}
  return this.tx(s,d=>{
   const prev=d.rows.find(x=>x.key===key)
   if(prev&&prev.hash!==digest(j))throw Error('conflict')
   const row=prev??{...j,hash:digest(j),state:'queued'}
   if(!prev)d.rows.push(row)
   this.drain(d,s)
   return row
  })
 }
 drain(d,s){
  for(const r of d.rows)if(r.state==='queued'){
   const p=choose(r,s,d.rows,d.history,this.weights,this.profiles)
   Object.assign(r,p)
   if(p.host)Object.assign(r,{state:transition(r.state,'reserve'),fence:++d.seq,until:s.now+20,type:s.hosts.find(h=>h.id===p.host).type})
  }
 }
 ready(r,d,s,event){
    const h=s.hosts.find(h=>h.id===r.host)
    const leases=d.rows.filter(x=>live(x)&&x.host===r.host)
    return !(!h||!authorized(h,r)||healthy(h,s.now,this.profiles)||capacity(h,leases)<0||h.slots<leases.length||
     d.rows.filter(x=>live(x)&&x.kind===r.kind).length+s.used[r.kind]>(r.kind==='child'?4:6)||
     (event==='start'&&s.now>=r.until))
 }
 tick(s){
  return this.tx(s,d=>{
   for(const r of d.rows.filter(live)){
    const h=s.hosts.find(h=>h.id===r.host)
    if(r.state==='reserved'&&s.now>=r.until){
     r.state=transition(r.state,'expire')
     for(const k of ['host','fence','until','score','need','type'])delete r[k]
    }else if(['running','paused'].includes(r.state)){
     if(!h||h.online!==true)r.state=transition(r.state,'lost')
     else if(r.state==='running'){
      const reason=!authorized(h,r)?'policy':healthy(h,s.now,this.profiles)
      if(reason){
       r.state=transition(r.state,'activity')
       r.auto=reason==='activity';r.pauseSeq=h.seq
      }
     }else if(r.auto&&h.seq>r.pauseSeq&&this.ready(r,d,s,'idle')){
      r.state=transition(r.state,'idle')
      delete r.auto
     }
    }
   }
   this.drain(d,s)
   return d.rows
  })
 }
 event(key,fence,event,s,peak){
  return this.tx(s,d=>{
   const r=d.rows.find(x=>x.key===key)
   if(!r||r.fence!==fence||['expire','reserve'].includes(event)||typeof event!=='string')throw Error('fence')
   if(r.state==='done'&&event===r.terminal)return r
   if(['idle','start'].includes(event)){
    if(!this.ready(r,d,s,event))throw Error('hold')
   }
   if(event==='activity'&&r.state==='running'){
    if(!threshold(this.profiles,r.host))return r
    r.auto=true;r.pauseSeq=d.seen['h:'+r.host].seq
   }
   if(event==='idle'&&r.auto&&d.seen['h:'+r.host].seq<=r.pauseSeq)throw Error('hold')
   if(event==='lost'||event==='idle')delete r.auto
   r.state=transition(r.state,event)
   if(r.state==='done'){
    r.terminal=event
    if(event==='finish'&&nat(peak)&&peak>0&&peak<1e7){
     const k=r.cls+':'+r.type
     d.history[k]=[...(d.history[k]??[]),peak].slice(-64)
    }
   }
   return r
  })
 }
}
// Caller passes only normalized snapshots; return values are diagnostics, never dispatch targets.
export function observe(engine,request,snapshot,mode='off'){
 if(mode!=='shadow'||request.placement!=='auto'||request.newBackground!==true||request.consumesSlot!==true)return {action:'unchanged'}
 try{return {action:'unchanged',shadow:engine.submit(request,snapshot)}}
 catch(e){return {action:'unchanged',error:e.message}}
}
