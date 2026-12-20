import {randomUUID} from "node:crypto";
import {once} from "node:events";
import {test,expect} from "vitest";
import {WebSocket} from "ws";
import {installGatewayTestHooks, startServer, connectReq, rpcReq, trackConnectChallengeNonce, testState} from "./test-helpers.js";

import {seedNodeDevice} from "../infra/device-pairing-node.test-support.js";
import {resolveStateDir} from "../config/state-dir.js";
import {requestNodePairing,approveNodePairing,listNodePairing} from "../infra/device-pairing-node.js";
installGatewayTestHooks({scope:"suite"});
test("owner device admission and persistent balance across server restart", async()=>{
 const token=randomUUID()
 const origin="http://127.0.0.1:18485"
 testState.gatewayControlUi={allowedOrigins:[origin]}
 const client={id:"openclaw-control-ui",mode:"webchat",version:"1.0.0",platform:"test"} as const
 let deviceToken:string|undefined
 for(const restart of [false,true]){
   const started=await startServer(token,{bind:"loopback",controlUiEnabled:false})
   const sockets:WebSocket[]=[]
   const open=async()=>{
     const ws=new WebSocket("ws://127.0.0.1:"+started.port,{origin})
     sockets.push(ws)
     trackConnectChallengeNonce(ws)
     await once(ws,"open")
     return ws
   }
   try{
     if(!restart){
       const bad=await open()
       expect((await connectReq(bad,{client,skipDefaultAuth:true,prePairDevice:false})).ok).toBe(false)
       bad.close()
       console.log("AWB unauthenticated refused")
       const first=await open()
       const hello=await connectReq(first,{client,token,prePairDevice:true,browserOrigin:origin})
       if(!hello.ok)throw Error("initial login "+hello.error?.code)
       deviceToken=(hello.payload as any)?.auth?.deviceToken
       if(!deviceToken)throw Error("no test token issued")
       // Shared token plus a signed, paired device is the real Control UI path: accepted.
       expect((await rpcReq(first,"node.balance.get",{device:"gateway"})).ok).toBe(true)
       first.close()
       console.log("AWB shared token + paired device accepted")
       // Shared token without any device identity: refused at handshake or by the handler.
       const bare=await open()
       const bareHello=await connectReq(bare,{client,token,device:null,browserOrigin:origin})
       if(bareHello.ok)expect((await rpcReq(bare,"node.balance.get",{device:"gateway"})).ok).toBe(false)
       bare.close()
       console.log("AWB shared-only (no device) refused",bareHello.ok?"by handler":"at handshake")
     }
     const ws=await open()
     const login=await connectReq(ws,{client,deviceToken,skipDefaultAuth:true,browserOrigin:origin})
     if(!login.ok)throw Error("device login "+login.error?.code)
     console.log("AWB device login",restart)
     const get=async()=>{
       const r=await rpcReq(ws,"node.balance.get",{device:"gateway"})
       if(!r.ok)throw Error("get "+r.error?.code+": "+r.error?.message)
       return r.payload
     }
     const saved={revision:1,policy:{mode:"personal",idleMinutes:18}}
     if(!restart){
       expect(await get()).toEqual({revision:0,policy:null})
       expect((await rpcReq(ws,"node.balance.get",{device:"node:unpaired"})).ok).toBe(false)
       const set=()=>rpcReq(ws,"node.balance.set",{device:"gateway",expected:0,policy:saved.policy})
       expect((await set()).payload).toEqual(saved)
       expect((await set()).payload).toEqual({conflict:true})
       console.log("AWB save and stale PASS")
       await seedNodeDevice(resolveStateDir(),"awb-fixture")
       const pair=await requestNodePairing({nodeId:"awb-fixture",displayName:"Synthetic",commands:[],caps:[]})
       await approveNodePairing(pair.request.requestId,{callerScopes:["operator.admin","operator.pairing"]})
       expect((await listNodePairing()).paired.some(row=>row.nodeId==="awb-fixture")).toBe(true)
       const result=await rpcReq(ws,"node.balance.set",{device:"node:awb-fixture",expected:0,policy:{mode:"always-on"}})
       expect(result.ok).toBe(true)
     }
     expect(await get()).toEqual(saved)
     const other=await rpcReq(ws,"node.balance.get",{device:"node:awb-fixture"})
     expect(other.payload).toEqual({revision:1,policy:{mode:"always-on"}})
     if(restart)console.log("AWB restarted reload PASS")
   }finally{
     for(const ws of sockets)ws.terminate()
     await started.server.close()
     started.envSnapshot.restore()
   }
 }
},360000)
