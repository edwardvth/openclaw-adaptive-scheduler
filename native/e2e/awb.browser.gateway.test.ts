// Disposable lab only: in-process source Gateway on loopback, built Control UI, headless Edge/Chromium
// with a throwaway profile. No live Gateway, user device, routing or concurrency is touched.
import {randomUUID} from "node:crypto";
import {once} from "node:events";
import {spawn} from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {test,expect} from "vitest";
import {WebSocket as WsClient} from "ws";
import {installGatewayTestHooks,startServer,connectReq,rpcReq,trackConnectChallengeNonce,testState} from "./test-helpers.js";
import {approveDevicePairing} from "../infra/device-pairing-approval.js";
import {listDevicePairingReadOnly} from "../infra/device-pairing.js";
import {testConfigRoot} from "./test-helpers.runtime-state.js";
installGatewayTestHooks({scope:"suite"});

const log=(...a:unknown[])=>console.log("AWB",...a.map(x=>typeof x==="string"?x:JSON.stringify(x)).map(s=>String(s).replace(/[A-Za-z0-9_-]{30,}/g,"[id]").slice(0,600)));
const sleep=(ms:number)=>new Promise(r=>setTimeout(r,ms));

async function browser(){
  const exe=[process.env.AWB_BROWSER,...["ProgramFiles(x86)","ProgramFiles","LOCALAPPDATA"].flatMap(k=>
    ["Microsoft/Edge/Application/msedge.exe","Google/Chrome/Application/chrome.exe"].map(p=>path.join(process.env[k]||"",p))),"/usr/bin/chromium"]
    .find(p=>p&&fs.existsSync(p));
  if(!exe)throw Error("no browser");
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),"awb-edge-"));
  const child=spawn(exe,["--headless=new","--no-first-run","--no-default-browser-check","--disable-background-networking",
    "--disable-sync","--disable-extensions","--disable-gpu","--remote-debugging-port=0","--user-data-dir="+dir,"about:blank"],
    {stdio:["ignore","ignore","pipe"],env:{...process.env,...JSON.parse(process.env.AWB_EDGE_ENV||"{}")}});
  let stderr="";child.stderr!.on("data",d=>{stderr=(stderr+d).slice(-2000)});
  const portFile=path.join(dir,"DevToolsActivePort");
  for(let i=0;i<300&&!fs.existsSync(portFile)&&child.exitCode===null;i++)await sleep(100);
  if(!fs.existsSync(portFile)){child.kill();throw Error("browser did not start exit="+child.exitCode+" "+stderr.slice(-600))}
  const port=Number(fs.readFileSync(portFile,"utf8").split("\n")[0]);
  const target=await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`,{method:"PUT"})).json() as {webSocketDebuggerUrl:string};
  const ws=new (globalThis as any).WebSocket(target.webSocketDebuggerUrl) as globalThis.WebSocket;
  await new Promise((res,rej)=>{ws.onopen=res;ws.onerror=rej});
  let seq=0;const waiting=new Map<number,(m:any)=>void>();const consoleLines:string[]=[];
  ws.onmessage=(e)=>{const m=JSON.parse(String(e.data));
    if(m.id&&waiting.has(m.id)){waiting.get(m.id)!(m);waiting.delete(m.id)}
    else if(m.method==="Runtime.consoleAPICalled"&&["error","warning"].includes(m.params.type))consoleLines.push(m.params.args.map((a:any)=>a.value??a.description).join(" "))
    else if(m.method==="Runtime.exceptionThrown")consoleLines.push("EXC "+m.params.exceptionDetails?.exception?.description)};
  const call=(method:string,params:Record<string,unknown>={})=>new Promise<any>((res,rej)=>{const id=++seq;
    const t=setTimeout(()=>rej(Error("cdp timeout "+method)),20000);
    waiting.set(id,m=>{clearTimeout(t);m.error?rej(Error(JSON.stringify(m.error))):res(m.result)});ws.send(JSON.stringify({id,method,params}))});
  await call("Runtime.enable");await call("Page.enable");
  const run=async(expression:string)=>{const r=await call("Runtime.evaluate",{expression,returnByValue:true,awaitPromise:true});
    if(r.exceptionDetails)throw Error("eval: "+(r.exceptionDetails.exception?.description??r.exceptionDetails.text));return r.result.value};
  const until=async(expression:string,label:string,ms=30000)=>{const end=Date.now()+ms;
    for(;;){try{const v=await run(expression);if(v)return v}catch{}
      if(Date.now()>end)throw Error("timeout: "+label);await sleep(250)}};
  const close=async()=>{try{ws.close()}catch{};child.kill();await once(child,"exit").catch(()=>{});
    fs.rmSync(dir,{recursive:true,force:true,maxRetries:5})};
  return {call,run,until,close,consoleLines};
}

// Helpers evaluated inside the page.
const PAGE=`(()=>{
 const deep=(root=document)=>{const out=[];const walk=n=>{out.push(n);if(n.shadowRoot)walk(n.shadowRoot);for(const c of n.children||[])walk(c)};walk(root.documentElement||root);return out};
 const visible=e=>!!(e.offsetWidth||e.offsetHeight||e.getClientRects().length);
 const byText=(sel,re)=>deep().filter(e=>e.matches&&e.matches(sel)&&visible(e)&&re.test((e.innerText||e.textContent||'').trim()));
 const fieldset=()=>deep().find(e=>e.tagName==='FIELDSET'&&/Adaptive Work Balancer/.test(e.textContent||''));
 const setVal=(el,v,ev)=>{const proto=Object.getPrototypeOf(el);Object.getOwnPropertyDescriptor(proto,'value').set.call(el,v);el.dispatchEvent(new Event(ev,{bubbles:true}))};
 return {deep,visible,byText,fieldset,setVal};
})()`;
const P=(body:string)=>`(()=>{const awb=${PAGE};${body}})()`;

test("Systems browser save and reload against a disposable Gateway",async()=>{
  const token=randomUUID();
  const root=path.resolve(process.cwd(),"dist/control-ui");
  expect(fs.existsSync(path.join(root,"index.html"))).toBe(true);
  testState.gatewayControlUi={root};
  const started=await startServer(token,{bind:"loopback",controlUiEnabled:true});
  const base="http://127.0.0.1:"+started.port;
  testState.gatewayControlUi={root,allowedOrigins:[base]};
  let b:Awaited<ReturnType<typeof browser>>|undefined;
  try{
    const bx=await browser();b=bx;
    await bx.call("Page.navigate",{url:base+"/systems#token="+token});
    await sleep(4000);
    for(let i=0;i<20;i++){
      const pending=(await listDevicePairingReadOnly()).pending as Array<{requestId:string;clientId?:string;role?:string}>;
      if(pending.length){
        log("pending pairing",pending.map(p=>({clientId:p.clientId,role:p.role})));
        for(const p of pending)await approveDevicePairing(p.requestId,{callerScopes:["operator.admin","operator.pairing"]});
        await bx.call("Page.reload");await sleep(4000);break;
      }
      const ok=await bx.run(P(`return /Adaptive Work Balancer|Gateway/.test(document.body.innerText)`)).catch(()=>false);
      if(ok)break;await sleep(500);
    }
    log("url",await bx.run("location.pathname"));
    log("paired",((await listDevicePairingReadOnly()).paired as Array<{clientId?:string;role?:string}>).map(p=>({clientId:p.clientId,role:p.role})));
    // Open the gateway row details.
    const opened=await bx.until(P(`
      if(awb.fieldset())return 'already';
      const c=awb.byText('button,[role=row],[role=option],[role=gridcell],a,li',/^Gateway\\b|\\bGateway$/i);
      if(!c.length)return false;c[c.length-1].click();return c[c.length-1].tagName+':'+(c[c.length-1].innerText||'').slice(0,40)`),"gateway row",45000)
      .catch(async e=>{log("DOM",await bx.run(P(`return awb.deep().filter(e=>e.matches&&e.matches('button,[role],a')&&awb.visible(e)).map(e=>e.tagName+'|'+(e.getAttribute('role')||'')+'|'+(e.innerText||e.getAttribute('aria-label')||'').trim().slice(0,30)).slice(0,80)`)));
        log("TEXT",await bx.run("document.body.innerText.slice(0,1500)"));log("console",bx.consoleLines.slice(-15));throw e});
    log("opened",opened);
    const details=await bx.until(P(`if(awb.fieldset())return true;
      const d=awb.deep().filter(e=>e.matches&&e.matches('button,summary,a,[role=button]')&&awb.visible(e)&&/^Device details$/i.test((e.getAttribute('aria-label')||e.getAttribute('title')||e.innerText||'').trim()));if(d.length)d[0].click();return false`),"balance fieldset",30000)
      .catch(async e=>{log("TEXT",await bx.run("document.body.innerText.slice(0,1500)"));throw e});
    expect(details).toBe(true);
    const state=()=>bx.run(P(`const f=awb.fieldset();return {mode:f.querySelector('select').value,
      minutes:f.querySelector('input[type=number]')?.value??null,status:f.querySelector('[role=status]').textContent,
      out:f.querySelector('output').textContent,disabled:f.disabled,
      save:[...f.querySelectorAll('button')].find(x=>/Save profile/.test(x.textContent)).disabled}`));
    const click=(re:string)=>bx.run(P(`const x=[...awb.fieldset().querySelectorAll('button')].find(x=>${re}.test(x.textContent));x.click();return true`));
    await click("/Load saved profile/");
    await bx.until(P(`const s=awb.fieldset().querySelector('[role=status]').textContent;return !/Working/.test(s)&&!awb.fieldset().disabled`),"load done");
    await sleep(500);
    const afterLoad=await state();log("after load",afterLoad);
    expect(afterLoad.status).not.toMatch(/unavailable/);
    expect(afterLoad.save).toBe(false);
    await bx.run(P(`const f=awb.fieldset();awb.setVal(f.querySelector('select'),'personal','change');return true`));
    await bx.until(P(`return !!awb.fieldset().querySelector('input[type=number]')`),"minutes input");
    await bx.run(P(`awb.setVal(awb.fieldset().querySelector('input[type=number]'),'27','input');return true`));
    await click("/Save profile/");
    await bx.until(P(`return /Profile saved/.test(awb.fieldset().querySelector('[role=status]').textContent)`),"saved status",20000)
      .catch(async e=>{log("save state",await state());log("console",bx.consoleLines.slice(-15));throw e});
    log("saved",await state());
    // Server-side truth via an independent owner device-token connection is covered by awb.gateway.test.ts;
    // here verify persistence through a full page reload.
    await bx.call("Page.reload");
    await bx.until(P(`if(awb.fieldset())return true;const c=awb.byText('button,[role=row],[role=option],[role=gridcell],a,li',/^Gateway\\b|\\bGateway$/i);
      if(c.length)c[c.length-1].click();const d=awb.deep().filter(e=>e.matches&&e.matches('button,summary,a,[role=button]')&&awb.visible(e)&&/^Device details$/i.test((e.getAttribute('aria-label')||e.getAttribute('title')||e.innerText||'').trim()));if(d.length)d[0].click();return false`),"fieldset after reload",45000);
    const fresh=await state();log("after reload (draft)",fresh);
    await click("/Load saved profile/");
    await bx.until(P(`return /personal/.test(awb.fieldset().querySelector('select').value)&&!awb.fieldset().disabled`),"reloaded profile",20000)
      .catch(async e=>{log("reload state",await state());throw e});
    const reloaded=await state();log("after reload + load",reloaded);
    expect(reloaded.mode).toBe("personal");
    expect(reloaded.minutes).toBe("27");
    log("browser save/reload PASS");
  }finally{
    await b?.close();
    await started.server.close();
    started.envSnapshot.restore();
  }
},300000);

test("named admin non-owner is denied balance RPC",async()=>{
  const configPath=path.join(testConfigRoot.value,"openclaw.json");
  fs.mkdirSync(testConfigRoot.value,{recursive:true});
  const prior=fs.existsSync(configPath)?JSON.parse(fs.readFileSync(configPath,"utf8")):{};
  fs.writeFileSync(configPath,JSON.stringify({...prior,gateway:{...(prior.gateway??{}),trustedProxies:["127.0.0.1"],
    roles:{default:"admin",definitions:{admin:{scopes:["operator.admin"],agents:"*",sessions:{others:"write"}}}}}}));
  const origin="https://localhost";
  testState.gatewayControlUi={allowedOrigins:[origin]};
  testState.gatewayAuth={mode:"trusted-proxy",trustedProxy:{userHeader:"x-forwarded-user",requiredHeaders:["x-forwarded-proto"],
    allowLoopback:true,deviceAutoApprove:{enabled:true,scopes:["operator.admin","operator.read","operator.write"]}}};
  const started=await startServer(undefined,{bind:"loopback",controlUiEnabled:false});
  const client={id:"openclaw-control-ui",mode:"webchat",version:"1.0.0",platform:"test"} as const;
  const headers={"x-forwarded-user":"ada@example.test","x-forwarded-proto":"https","x-forwarded-for":"203.0.113.10",origin};
  const sockets:WsClient[]=[];
  const open=async()=>{const ws=new WsClient("ws://127.0.0.1:"+started.port,{headers});sockets.push(ws);trackConnectChallengeNonce(ws);await once(ws,"open");return ws};
  try{
    const ws=await open();
    const hello=await connectReq(ws,{client,skipDefaultAuth:true,browserOrigin:origin,scopes:["operator.admin","operator.read","operator.write"]} as any);
    if(!hello.ok)throw Error("member login "+hello.error?.code+" "+hello.error?.message);
    const self=await rpcReq(ws,"users.self",{});
    const profileId=(self.payload as any)?.profile?.id;
    log("member profile is owner?",profileId==="gateway-owner",self.ok);
    expect(profileId).toBeTruthy();expect(profileId).not.toBe("gateway-owner");
    const info=await rpcReq(ws,"system.info",{});
    log("member admin RPC ok",info.ok);
    const denied=await rpcReq(ws,"node.balance.get",{device:"gateway"});
    expect(denied.ok).toBe(false);
    const deniedSet=await rpcReq(ws,"node.balance.set",{device:"gateway",expected:0,policy:{mode:"always-on"}});
    expect(deniedSet.ok).toBe(false);
    log("member token-path denied",denied.error?.message);
    const deviceToken=(hello.payload as any)?.auth?.deviceToken;
    if(deviceToken){
      const ws2=await open();
      const again=await connectReq(ws2,{client,deviceToken,skipDefaultAuth:true,browserOrigin:origin} as any);
      log("member device-token login",again.ok,again.error?.code);
      if(again.ok){
        expect((await rpcReq(ws2,"node.balance.get",{device:"gateway"})).ok).toBe(false);
        log("member device-token path denied");
      }
    }else log("member got no device token");
    log("non-owner denial PASS");
  }finally{
    for(const ws of sockets)ws.terminate();
    await started.server.close();
    started.envSnapshot.restore();
  }
},180000);
