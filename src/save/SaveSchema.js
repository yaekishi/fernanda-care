export const SAVE_SCHEMA={version:3,money:12500,machineBuilt:false,produced:0,ordersDelivered:0,buildings:[],unlockedTier:1,experience:0};
export function normalizeSave(data){
 const old=data||{};
 const buildings=Array.isArray(old.buildings)?old.buildings:[];
 const legacyMachine=!!old.machineBuilt;
 const normalized={...SAVE_SCHEMA,...old,version:3,
 ordersDelivered:Number.isFinite(old.ordersDelivered)?old.ordersDelivered:0,
 produced:Number.isFinite(old.produced)?old.produced:0,
 money:Number.isFinite(old.money)?old.money:SAVE_SCHEMA.money,
 experience:Number.isFinite(old.experience)?old.experience:0,
 unlockedTier:Math.max(1,Number.isFinite(old.unlockedTier)?old.unlockedTier:1),
 buildings:buildings};
 if(legacyMachine&&!normalized.buildings.some(b=>b.type==="starter"))normalized.buildings.unshift({id:"legacy-starter",type:"starter",level:1});
 normalized.machineBuilt=normalized.buildings.length>0||legacyMachine;
 return normalized;
}