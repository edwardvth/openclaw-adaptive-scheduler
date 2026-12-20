import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {transform} from '@solidjs/compiler'
import {buildSync} from 'esbuild'
import {chromium} from '../chromium.mjs'
import {fileURLToPath} from 'node:url'

const read=name=>readFileSync(new URL('../'+name,import.meta.url),'utf8')
const added=read('systems.patch').split('\n').filter(s=>/^\+(?!\+\+)/.test(s)).map(s=>s.slice(1)).join('\n')
const section=(a,b)=>{
 const i=added.indexOf(a),j=added.indexOf(b,i)
 assert.ok(i>=0&&j>i)
 return added.slice(i,j)
}
const helper=read('work-balancer.ts')
assert.equal(added.slice(added.indexOf('type Draft')),helper.trimEnd())
const source=`
import {createSignal, Show} from 'solid-js'
import {render} from '@solidjs/web'
${helper}
const labels={${section('balanceTitle:', 'type Draft')}}
const t=k=>labels[k.split('.')[1]]
function Details(props){
 ${section('const [drafts','<fieldset>')}
 return (${section('<fieldset>', '</fieldset>')}</fieldset>)
}
function App(){
 const [id,setId]=createSignal('a')
 return <main>
   <button onClick={()=>setId(id()==='a'?'b':'a')}>{id()}</button>
   <Details row={{environment:{id:id()}}}/>
 </main>
}
render(()=> <App/>, document.body)
`
const {code}=transform(source,{filename:'panel.tsx',generate:'dom'})
const bundle=buildSync({stdin:{contents:code,loader:'ts',resolveDir:fileURLToPath(new URL('.',import.meta.url))},
 bundle:true,platform:'browser',format:'iife',write:false}).outputFiles[0].text

await chromium(async ({call,run,delay})=>{
 await run(bundle)
 const state=()=>run(`[document.querySelector('button')?.textContent,document.querySelector('select')?.value,
 document.querySelector('input')?.value??null,document.querySelector('output')?.textContent,document.activeElement.tagName]`)
 async function expect(...expected){
  for(let i=0;i<40;i++){
   const actual=await state()
   if(JSON.stringify(actual)===JSON.stringify(expected))return
   await delay(25)
  }
  assert.deepEqual(await state(),expected)
 }
 async function key(key,vk,modifiers=0){
  const code=/^\d$/.test(key)?'Digit'+key:key==='a'?'KeyA':key
  for(const type of ['keyDown','keyUp']){
   const text=type==='keyDown'&&/^\d$/.test(key)?key:type==='keyDown'&&key==='Enter'?'\r':undefined
   await call('Input.dispatchKeyEvent',{key,code,type,modifiers,text,windowsVirtualKeyCode:vk})
  }
  await delay(35)
 }
 const tab=()=>key('Tab',9),back=()=>key('Tab',9,8),down=()=>key('ArrowDown',40)
 const off=id=>expect(id,'off',null,'{}','SELECT')
 const personal=(n,focus='INPUT')=>expect('a','personal',String(n),JSON.stringify({mode:'personal',idleMinutes:n}),focus)
 const switchDevice=async()=>{
   await back()
   assert.equal((await state()).at(-1),'BUTTON')
   await key('Enter',13)
   await tab()
 }
 await expect('a','off',null,'{}','BODY')
 await tab();await tab();await off('a')
 await down();await personal(15,'SELECT')
 await tab();await personal(15)
 await key('a',65,2);await key('0',48)
 await expect('a','personal','0','Enter 1 to 1440 whole minutes.','INPUT')
 await key('Backspace',8);await key('2',50);await personal(2)
 await key('3',51);await personal(23)
 await key('ArrowUp',38);await personal(24)
 await back();await personal(24,'SELECT')
 await switchDevice();await off('b')
 await down();await down()
 const always=()=>expect('b','always-on',null,'{"mode":"always-on"}','SELECT')
 await always()
 await switchDevice();await personal(24,'SELECT')
 await switchDevice();await always()
 await key('Home',36);await off('b')
 await switchDevice();await personal(24,'SELECT')
 console.log('PASS Solid RC18: keyboard focus, invalid input, multi-digit editing, step, reactive device changes, mode isolation')
})
