// Lab harness for one personal two-host setup (local `heavy`/`lw` job tools, not part of OpenClaw).
// Read-only shadow observation against the two real hosts, using disposable no-op jobs.
// It never changes routing, caps, pause policy or the scheduler: jobs go through the normal
// `heavy run` path and the shadow decision is only recorded next to the real placement.
// Usage: node native/shadow-live.mjs OUT.jsonl [needGiB ...]
import {readFileSync,appendFileSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {cpus} from 'node:os'
import {samples,snapshot,evaluate} from '../observer.mjs'

const WS=process.env.HOME+'/.openclaw/workspace'
const HEAVY=WS+'/memguard/bin/heavy', LW=WS+'/laptop-worker/bin/lw'
const [out,...needs]=process.argv.slice(2)
if(!out)throw Error('usage: shadow-live.mjs OUT.jsonl [needGiB ...]')
const gib=(needs.length?needs:['1','2','4','8','12']).map(Number)
if(gib.some(n=>!Number.isInteger(n)||n<1||n>12))throw Error('needs must be 1..12 GiB')
const sec=()=>Math.floor(Date.now()/1000)
const bootInt=s=>parseInt(createHash('sha256').update(s).digest('hex').slice(0,8),16)
// Test-only owner profiles: Jetson is a server (always-on), laptop is personal with the 15 min default.
const profiles={0:{mode:'personal',idleMinutes:15},1:{mode:'always-on'}}
const feed=samples(profiles)
let seq=0

function jetson(now){
  const mi=Object.fromEntries(readFileSync('/proc/meminfo','utf8').trim().split('\n').map(l=>{const [k,v]=l.split(/:\s+/);return [k,parseInt(v)]}))
  const free=Math.floor(mi.MemAvailable/1024)
  const uid=process.getuid()
  const cg=`/sys/fs/cgroup/user.slice/user-${uid}.slice/user@${uid}.service/app.slice/`
  let commit
  try{
    const max=readFileSync(cg+'memory.max','utf8').trim(),cur=Number(readFileSync(cg+'memory.current','utf8'))
    commit=max==='max'?free:Math.max(0,Math.floor((Number(max)-cur)/1048576))
  }catch{commit=free}
  const load=Number(readFileSync('/proc/loadavg','utf8').split(' ')[0])
  const boot=bootInt(readFileSync('/proc/sys/kernel/random/boot_id','utf8').trim())
  return {boot,verifiedBoot:boot,seq:++seq,at:now,capAt:now,valid:true,online:true,free,commit,
    cpu:Math.min(100,Math.round(100*load/cpus().length)),idle:0,activityAt:now,
    raw:{memAvailMiB:free,cgroupHeadroomMiB:commit,load1:load}}
}
function laptop(now){
  let j
  try{j=JSON.parse(execFileSync(LW,['status','--json'],{encoding:'utf8',timeout:40000,stdio:['ignore','pipe','ignore']}))}
  catch{return null}
  if(!j.online)return null
  // lw has no boot epoch; host name is a stand-in, so reboot invalidation is not exercised here.
  const boot=bootInt('laptop:'+j.host)
  const at=Math.min(now,j.ts), act=now-(j.idle_watcher_age_s??1e9)
  return {boot,verifiedBoot:boot,seq:++seq,at,capAt:at,valid:true,online:true,free:j.avail_mb,
    commit:Math.max(0,j.commit_limit_mb-j.commit_used_mb),cpu:j.cpu_pct,idle:j.idle?.idle_s??0,activityAt:act,
    raw:{availMiB:j.avail_mb,commitFreeMiB:j.commit_limit_mb-j.commit_used_mb,cpu:j.cpu_pct,ownerIdleOver15m:(j.idle?.idle_s??0)>=900,running:j.runner?.running?.length??0}}
}
function heavyRow(id){
  const line=execFileSync(HEAVY,['ls'],{encoding:'utf8',timeout:30000}).split('\n').find(l=>l.startsWith(id+' '))
  return line?.trim().split(/\s+/)
}
const sleep=ms=>new Promise(r=>setTimeout(r,ms))
const names=['laptop','jetson']
for(const [i,g] of gib.entries()){
  const now=sec(), need=g*1024
  const tel=[laptop(now),jetson(now)]
  tel.forEach((s,k)=>{if(s){const {raw,...clean}=s;feed.ingest(k,clean,now)}})
  // Native heavy order: laptop first while up, then the Jetson. Debt = 0 (no unreflected reservations tracked here).
  const frame=snapshot({autoDevice:true,newBackground:true,visible:true,consumesWorkerSlot:true,pinned:false,resumed:false,
    kind:'session',used:0,need,now},[{deviceId:'laptop',availableSlots:1},{deviceId:'jetson',availableSlots:1}],
    id=>({k:names.indexOf(id),debt:0}),feed)
  const shadow=evaluate(frame)
  const id=`awb-shadow-${now}-${i}`
  execFileSync(HEAVY,['run','--id',id,'--project','tmp','--ram',String(g),'--local','true','--','cmd /d /c exit 0'],{encoding:'utf8',timeout:60000})
  let row
  for(let t=0;t<60;t++){row=heavyRow(id);if(row&&/^(done|failed|timed_out|cancelled)$/.test(row[1]))break;await sleep(5000)}
  const rec={id,needMiB:need,telemetry:tel.map((s,k)=>s?{host:names[k],...s.raw}:{host:names[k],unavailable:true}),
    shadow:{...shadow,pick:shadow.index===undefined?null:names[shadow.index]},actual:{state:row?.[1],where:row?.[2]}}
  appendFileSync(out,JSON.stringify(rec)+'\n')
  console.log(JSON.stringify({need:g+'GiB',shadow:rec.shadow,actual:rec.actual}))
  await sleep(3000)
}
