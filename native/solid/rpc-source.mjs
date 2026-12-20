// Read only patched source fragments from a disposable source sample directory.
import {readFileSync} from 'node:fs'
import {join} from 'node:path'
const ui=join(process.argv[2],'ui/src')
const read=name=>readFileSync(join(ui,name),'utf8')
const dir='pages/systems/'
const page=read(dir+'systems-page.tsx')
function section(text,start,end){
 const i=text.indexOf(start),j=text.indexOf(end,i)
 if(i<0||j<=i)throw Error(start)
 return text.slice(i,j)
}
console.log(`
import {createSignal, Show} from 'solid-js'
import {render} from '@solidjs/web'
${read(dir+'work-balancer.ts')}
${read(dir+'balance-client.ts').replace(/^import .*;$/gm,'')}
const labels={${section(read('i18n/locales/en-systems.ts'),'balanceTitle:', 'inventory:')}}
const t=k=>labels[k.split('.')[1]]
const rows=new Map()
window.compete=()=>rows.set("node:a",{revision:2,policy:null})
function Details(props){
 const controller=()=>({captureBalance(){
  const id=props.row.environment.id
  return {
   current:()=>props.row.environment.id===id,
   async request(method,{device,policy,expected}){
    const row=rows.get(device)??{revision:0,policy:null}
    if(method==="node.balance.get")return row
    if(method!=="node.balance.set")throw Error()
    if(expected!==row.revision)return {conflict:true}
    const next={revision:expected+1,policy}
    rows.set(device,next)
    return next
   }
  }
 }})
 ${section(page,'const [drafts','const related = createMemo')}
 return (${section(page,'<fieldset disabled={balanceState','</fieldset>')}</fieldset>)
}
function App(){
 const [id,setId]=createSignal('node:a')
 return <main>
   <button onClick={()=>setId(id()==='node:a'?'node:b':'node:a')}>{id()}</button>
   <Details row={{environment:{id:id()}}}/>
 </main>
}
render(()=> <App/>, document.body)
`)
