export const SAVE_SCHEMA={version:2,money:12500,machineBuilt:false,produced:0,ordersDelivered:0};
export function normalizeSave(data){const old=data||{};return {...SAVE_SCHEMA,...old,version:2,ordersDelivered:Number.isFinite(old.ordersDelivered)?old.ordersDelivered:0,produced:Number.isFinite(old.produced)?old.produced:0,money:Number.isFinite(old.money)?old.money:SAVE_SCHEMA.money}}
