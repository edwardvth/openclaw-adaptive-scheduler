// Synthetic fixture only. No Gateway, live inventory, external page or persistent browser.
import {readFileSync,existsSync,mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {spawn} from 'node:child_process'
import {createRequire} from 'node:module'
import {once} from 'node:events'
import {setTimeout as delay} from 'node:timers/promises'
import assert from 'node:assert/strict'
import {ownerStore} from './owner-store.mjs'
const ts=createRequire(import.meta.url)(process.env.AWB_TS || 'typescript')
const read=name=>readFileSync(new URL(name,import.meta.url),'utf8')
const additions=read('systems.patch').split('\n').filter(x=>x.startsWith('+')&&!x.startsWith('+++')).map(x=>x.slice(1)).join('\n')
const helper=read('work-balancer.ts')
assert.equal(additions.slice(additions.indexOf('type Draft')),helper.trimEnd())
const section=(a,b)=>{
 const start=additions.indexOf(a),end=additions.indexOf(b,start)
 assert.ok(start>=0&&end>start)
 return additions.slice(start,end)
}
const jsx=section('<fieldset>','</fieldset>')+'</fieldset>'
const setup=section('const [drafts','<fieldset>')
const labels=section('balanceTitle:', 'type Draft')
const compiled=ts.transpileModule(`
${helper.replaceAll('export function','function')}
const labels={${labels}}
const t=key=>labels[key.split('.')[1]]
function mount(props) {
 ${setup}
 return {view:()=> (${jsx}),draft,change}
}
`,{fileName:'fixture.tsx',reportDiagnostics:true,compilerOptions:{
 target:ts.ScriptTarget.ES2020,jsx:ts.JsxEmit.React,jsxFactory:'h',module:ts.ModuleKind.ESNext,moduleDetection:ts.ModuleDetectionKind.Legacy
}})
assert.deepEqual(compiled.diagnostics.map(d=>d.messageText),[])

function fixture(){
 function h(tag,attrs,...children){
  if(tag===Show)return attrs.when?children[0]:''
  const el=document.createElement(tag)
  for(const [k,v] of Object.entries(attrs||{})){
   if(k.startsWith('on'))el.addEventListener(k.slice(2).toLowerCase(),v)
   else if(k==='selected'||k==='value')el[k]=v
   else el.setAttribute(k,v)
  }
  el.append(...children)
  return el
 }
 const Show=Symbol()
 const createSignal=initial=>[()=>initial,update=>{initial=update(initial);render()}]
 const props={row:{environment:{id:'a'}}}
 const panel=mount(props)
 const render=()=>document.body.replaceChildren(panel.view())
 const get=tag=>document.querySelector(tag)
 function edit(tag,value,event){
  const el=get(tag)
  el.value=value
  el.dispatchEvent(new Event(event,{bubbles:true}))
 }
 render()
 window.lab={
  mode:v=>edit('select',v,'change'),minutes:v=>edit('input',v,'input'),
  device:id=>{props.row.environment.id=id;render()},
  draft:panel.draft,
  restore:p=>{
   panel.change({mode:p?.mode??'off'})
   if(p?.idleMinutes)panel.change({minutes:String(p.idleMinutes)})
  },
  state:()=>[get('select').value,get('input')?.value??null,get('input')?.validity.valid??null,get('output').textContent]
 }
}
const code="("+fixture.toString().replace("const panel=mount(props)",()=>compiled.outputText+";const panel=mount(props)")+")()"
const exe=[process.env.AWB_BROWSER,'/usr/bin/chromium',...['ProgramFiles(x86)','ProgramFiles','LOCALAPPDATA'].flatMap(k=>
 ['Microsoft/Edge/Application/msedge.exe','Google/Chrome/Application/chrome.exe'].map(p=>join(process.env[k]||'',p)))].find(p=>p&&existsSync(p))
assert.ok(exe,'Chromium executable missing')
const dir=mkdtempSync(join(tmpdir(),'awb-browser-'))
const store=ownerStore(':memory:',()=>({gateway:'lab',owner:'one',isOwner:true,devices:new Set(['a','b'])}))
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
 const state=async (action,expected)=>assert.deepEqual(await run(action+';lab.state()'),expected,action)
 const off=['off',null,null,'{}']
 const personal=n=>['personal',String(n),true,JSON.stringify({mode:'personal',idleMinutes:n})]
 const always=['always-on',null,null,'{"mode":"always-on"}']
 console.log((await call('Browser.getVersion')).product)
 await run(code)
 await state('void 0',off)
 await state('lab.mode("personal")',personal(15))
 for(const value of ['','0','-1','1.5','1441']){
  await state('lab.minutes("'+value+'")',['personal',value,false,'Enter 1 to 1440 whole minutes.'])
  const invalid=await run('lab.draft()')
  assert.throws(()=>store.write('a',invalid,0),/invalid/)
 }
 for(const n of [1,1440,23])await state('lab.minutes('+n+')',personal(n))
 await state('lab.device("b")',off)
 await state('lab.mode("always-on")',always)
 await state('lab.device("a")',personal(23))
 const saved=store.write('a',await run('lab.draft()'),0)
 await call('Page.reload')
 for(let i=0;i<50&&await run('!!window.lab');i++)await delay(50)
 assert.equal(await run('!!window.lab'),false)
 await run(code)
 await state('void 0',off)
 await state('lab.restore('+JSON.stringify(store.read('a').policy)+')',personal(23))
 await state('lab.mode("always-on")',always)
 const stale=await run('lab.draft()')
 store.write('a',{mode:'personal',minutes:'7'},saved.revision)
 assert.throws(()=>store.write('a',stale,saved.revision),/conflict/)
 await state('lab.restore('+JSON.stringify(store.read('a').policy)+')',personal(7))
 await state('lab.mode("off")',off)
 assert.equal(store.write('a',await run('lab.draft()'),2).policy,null)
 await state('lab.mode("personal")',personal(15))
 console.log('PASS modes, idle bounds, device switching, reload reset, fixture save/restore, stale conflict, Off reset')
}finally{
 store.close()
 if(socket?.readyState===1)socket.send(JSON.stringify({id:999,method:'Browser.close'}))
 socket?.close()
 if(child.exitCode===null)await once(child,'exit',{signal:AbortSignal.timeout(4000)}).catch(()=>child.kill())
 rmSync(dir,{recursive:true,force:true,maxRetries:5})
}
