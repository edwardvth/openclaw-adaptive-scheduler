import {observe} from './shadow.mjs'
// Mirrors slot-consuming Auto selection only; eligibility must be supplied upstream.
// available includes pending, unlike the normalized slots field in shadow.mjs.
export function compareAuto(engine,request,{devices,...snapshot},mode='off'){
 if(mode!=='shadow'||request?.placement!=='auto'||request.newBackground!==true||request.consumesSlot!==true)
   return {action:'unchanged'}
 try{
 const hosts=devices.filter(h=>h.native===true&&request.allowed.includes(h.id)).map(h=>{
  if(![h.total,h.available,h.pending,h.admissions].every(x=>Number.isSafeInteger(x)&&x>=0)||h.available>h.total||!h.total)throw Error('slots')
  return {...h,slots:Math.max(0,h.available-h.pending)}
 })
 const baseline=hosts.filter(h=>h.slots>0).sort((a,b)=>
  a.admissions*b.total-b.admissions*a.total||b.slots-a.slots||a.id.localeCompare(b.id))[0]?.id
 return {...observe(engine,request,{...snapshot,hosts},mode),baseline}
 }catch{return {action:'unchanged',error:'adapter'}}
}
