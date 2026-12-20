import {host,job} from './native-lab.mjs'
export function scenarios(seed){
  let state=seed
  const rand=n=>((state=(Math.imul(1664525,state)+1013904223)>>>0)>>>8)%n
  function generate(){
    const request={...job,need:[512,1024,2048,4096][rand(4)],used:rand(7)}
    const hosts=Array.from({length:4},(_,k)=>host(String(k),{
      free:1800+rand(7200),commit:2300+rand(7400),debt:rand(1024),idle:rand(6)?900:899,
      cpu:rand(101),available:rand(5),pending:rand(2),admissions:rand(8),
      denied:rand(20)===0,revoked:rand(20)===0,retry:rand(16)===0,fatal:rand(60)===0,at:rand(20)?100:69
    }))
    return {hosts,request}
  }
  return generate
}
