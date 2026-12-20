import {readFileSync,existsSync,mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {setTimeout as delay} from 'node:timers/promises'
import assert from 'node:assert/strict'
export async function chromium(test){
const exe=[process.env.AWB_BROWSER,'/usr/bin/chromium',...['ProgramFiles(x86)','ProgramFiles','LOCALAPPDATA'].flatMap(k=>
 ['Microsoft/Edge/Application/msedge.exe','Google/Chrome/Application/chrome.exe'].map(p=>join(process.env[k]||'',p)))].find(p=>p&&existsSync(p))
assert.ok(exe,'Chromium executable missing')
const dir=mkdtempSync(join(tmpdir(),'awb-browser-'))
const child=spawn(exe,['--headless=new','--no-first-run','--no-default-browser-check','--disable-background-networking','--disable-sync','--disable-extensions','--disable-gpu','--remote-debugging-port=0','--user-data-dir='+dir,'about:blank'],{stdio:'ignore'})
let socket
try{
 const file=join(dir,'DevToolsActivePort')
 for(let i=0;i<150&&!existsSync(file)&&child.exitCode===null;i++)await delay(100)
 const port=Number(readFileSync(file,'utf8').split('\n')[0])
 const base='http://127.0.0.1:'+port
 const page=await (await fetch(base+'/json/new?about:blank',{method:'PUT'})).json()
 socket=new WebSocket(page.webSocketDebuggerUrl)
 await once(socket,'open',{signal:AbortSignal.timeout(5000)})
 let seq=0
 async function call(method,params={}){
  const id=++seq
  socket.send(JSON.stringify({method,params,id}))
  const signal=AbortSignal.timeout(5000)
  for(;;){
   const [msg]=await once(socket,'message',{signal})
   const res=JSON.parse(msg.data)
   if(res.id!==id)continue
   if(res.error||res.result.exceptionDetails)throw Error(JSON.stringify(res))
   return res.result
  }
 }
 const run=async expression=>(await call('Runtime.evaluate',{expression,returnByValue:true})).result.value
 console.log((await call('Browser.getVersion')).product)
 await test({call,run,delay})
}finally{

 if(socket?.readyState===1)socket.send(JSON.stringify({id:999,method:'Browser.close'}))
 socket?.close()
 if(child.exitCode===null)await once(child,'exit',{signal:AbortSignal.timeout(4000)}).catch(()=>child.kill())
 rmSync(dir,{recursive:true,force:true,maxRetries:5})
}
}
