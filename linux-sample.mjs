// One local diagnostic, not a remote candidate. No IDs or paths in output.
import {readFileSync} from 'node:fs'
import {dirname,join} from 'node:path'
const read=p=>readFileSync(p,'utf8').trim()
const free=Number(read('/proc/meminfo').match(/MemAvailable:\s+(\d+)/)[1])/1024
const root='/sys/fs/cgroup'
let dir=join(root,read('/proc/self/cgroup').split('\n').find(l=>l.startsWith('0::')).slice(3))
let room=Infinity
while(dir!==root){
  const used=Number(read(join(dir,'memory.current')))
  for(const f of ['memory.high','memory.max']){
    const n=read(join(dir,f))
    if(n!=='max') room=Math.min(room,Math.max(0,Number(n)-used)/1048576)
  }
  dir=dirname(dir)
}
console.log(JSON.stringify({source:'Linux MemAvailable + cgroup v2 ancestors high/max',sampled:new Date().toISOString(),availableMiB:Math.floor(free),cgroupMiB:Number.isFinite(room)?Math.floor(room):null,effectiveMiB:Math.floor(Math.min(room,free))}))
