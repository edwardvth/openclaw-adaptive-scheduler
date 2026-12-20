// Isolated lab. Authority and inventory are injected server fixtures, NOT RPC inputs.
// Read/refresh outside dispatch. One store namespace per owner and Gateway.
import {DatabaseSync} from 'node:sqlite'
import {previewPolicy} from './work-balancer.ts'
import {threshold} from '../policy.mjs'
const valid=x=>typeof x==='string' && /^[a-zA-Z0-9_-]{1,64}$/.test(x)
export function ownerStore(path,authority){
 const db=new DatabaseSync(path)
 db.exec(`CREATE TABLE IF NOT EXISTS profiles (
 gateway TEXT, owner TEXT, device TEXT, revision INTEGER NOT NULL, policy TEXT NOT NULL,
 PRIMARY KEY(gateway,owner,device))`)
 const get=db.prepare('SELECT revision,policy FROM profiles WHERE gateway=? AND owner=? AND device=?')
 const save=db.prepare(`INSERT INTO profiles VALUES(?,?,?,1,?)
 ON CONFLICT(gateway,owner,device) DO UPDATE SET revision=revision+1,policy=excluded.policy
 WHERE revision=? RETURNING revision`)
 function scope(device){
  const a=authority()
  if(a?.isOwner!==true||![a.gateway,a.owner,device].every(valid)||!a.devices.has(device))throw Error('denied')
  return [a.gateway,a.owner,device]
 }
 function read(device){
  const r=get.get(...scope(device))
  if(!r)return {revision:0,policy:null}
  const policy=JSON.parse(r.policy)
  if(policy!==null)threshold({0:policy},0)
  return {revision:r.revision,policy}
 }
 return {
  read,close:()=>db.close(),
  write(device,draft,expected){
   const keys=scope(device)
   if(!Number.isSafeInteger(expected)||expected<0||typeof draft?.minutes!=='string')throw Error('invalid')
   const policy=previewPolicy(draft)
   if(policy===undefined)throw Error('invalid')
   db.exec('BEGIN IMMEDIATE')
   try{
    if((get.get(...keys)?.revision??0)!==expected)throw Error('conflict')
    const {revision}=save.get(...keys,JSON.stringify(policy),expected)
    db.exec('COMMIT')
    return {revision,policy}
   }catch(e){db.exec('ROLLBACK');throw e}
  }
 }
}
