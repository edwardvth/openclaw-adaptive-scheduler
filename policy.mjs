// Owner configuration only. Never trust policy fields from telemetry or jobs.
export function threshold(profiles={},id){
 const p=Object.hasOwn(profiles,id)?profiles[id]:{mode:'personal'}
 if(p?.mode==='always-on' && p.idleMinutes===undefined)return 0
 const m=p?.idleMinutes===undefined?15:p.idleMinutes
 if(p?.mode!=='personal'||!Number.isInteger(m)||m<1||m>1440)throw Error('invalid device policy')
 return 60*m
}
