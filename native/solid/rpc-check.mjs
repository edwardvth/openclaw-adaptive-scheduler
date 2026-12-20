import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {transform} from '@solidjs/compiler'
import {buildSync} from 'esbuild'
import {chromium} from '../chromium.mjs'
import {fileURLToPath} from 'node:url'

const source=readFileSync(process.argv[2],'utf8')
const {code}=transform(source,{filename:'balance.tsx',generate:'dom'})
const bundle=buildSync({stdin:{contents:code,loader:'ts',resolveDir:fileURLToPath(new URL('.',import.meta.url))},
 bundle:true,platform:'browser',format:'iife',write:false}).outputFiles[0].text
await chromium(async ({run,delay})=>{
 await run(bundle)
 const step=async (expr,mode,disabled,msg='')=>{
  await run(expr)
  const expected=[mode,disabled,msg]
  for(let i=0;i<40;i++){
   const state=await run(`[document.querySelector('select')?.value,
    document.querySelectorAll('fieldset button')[1]?.matches(':disabled'),
    document.querySelector('[role=status]')?.textContent]`)
   if(JSON.stringify(state)===JSON.stringify(expected))return
   if(i===39)assert.deepEqual(state,expected,expr)
   await delay(25)
  }
 }
 const click=n=>'document.querySelectorAll("button")['+n+'].click()'
 const choose=mode=>`(()=>{const el=document.querySelector("select");el.value="${mode}";el.dispatchEvent(new Event("change",{bubbles:true}))})()`
 await step('void 0','off',true)
 await step(click(1),'off',false)
 await step(choose('personal'),'personal',false)
 await step(click(2),'personal',false,'Profile saved.')
 await step(choose('always-on'),'always-on',false)
 await step(click(1),'personal',false)
 await step(click(0),'off',true)
 await step(click(1),'off',false)
 await step(choose('always-on'),'always-on',false)
 await step(click(2),'always-on',false,'Profile saved.')
 await step(click(0),'personal',true)
 await step(click(1),'personal',false)
 await step('window.compete();'+click(2),'personal',true,'Profile changed elsewhere. Load again before saving.')
 await step(click(1),'off',false)
 console.log('PASS Solid RPC controls: load, save, dirty state, device isolation, conflict and reload (mock transport)')
})
