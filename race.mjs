import {parentPort,workerData} from 'node:worker_threads'
import {Shadow} from './shadow.mjs'
import {job,snap,host} from './fixtures.mjs'
const {path,key,barrier}=workerData
const e=new Shadow(path),a=new Int32Array(barrier)
if(Atomics.add(a,0,1)===0)Atomics.wait(a,0,1,3000)
else Atomics.notify(a,0)
parentPort.postMessage(e.submit(job(key),snap([host({free:3072})])).state)
e.close()
