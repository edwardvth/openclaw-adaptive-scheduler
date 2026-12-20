export const job=(key='a',patch={})=>({key,kind:'child',cls:'code',mib:1024,allowed:['pc','edge'],visible:true,worktree:true,portable:true,newBackground:true,consumesSlot:true,placement:'auto',...patch})
export const host=(patch={})=>({id:'pc',type:'laptop',native:true,sandbox:true,online:true,freeTier:true,at:100,capAt:100,activityAt:100,idle:600,free:6000,commit:6000,slots:6,cpu:10,seq:1,...patch})
export const edge=host({type:'local',id:'edge',free:3000})
export const snap=(hosts=[host()],now=100)=>({hosts,now,used:{child:0,session:0}})
