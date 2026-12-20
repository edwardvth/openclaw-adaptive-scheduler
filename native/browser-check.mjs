// Synthetic fixture only. No Gateway, live inventory, external page or persistent browser.
import {readFileSync} from 'node:fs'
import {chromium} from './chromium.mjs'
import {createRequire} from 'node:module'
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
const store=ownerStore(':memory:',()=>({gateway:'lab',owner:'one',isOwner:true,devices:new Set(['a','b'])}))
try {await chromium(async ({run,call,delay})=>{
 const state=async (action,expected)=>assert.deepEqual(await run(action+';lab.state()'),expected,action)
 const off=['off',null,null,'{}']
 const personal=n=>['personal',String(n),true,JSON.stringify({mode:'personal',idleMinutes:n})]
 const always=['always-on',null,null,'{"mode":"always-on"}']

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
})}finally{store.close()}
