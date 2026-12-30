export const BUILDING_CATALOG=[
 {type:"starter",name:"Montagem manual",cost:5000,rate:180,revenue:3,tier:1,desc:"Linha inicial para cumprir pedidos."},
 {type:"molding",name:"Injeção de silicone",cost:9000,rate:300,revenue:5,tier:2,desc:"Aumenta o volume e o faturamento."},
 {type:"pcb",name:"Soldagem de placas",cost:16000,rate:480,revenue:8,tier:3,desc:"Célula automatizada de maior rendimento."},
 {type:"calibration",name:"Teste e calibração",cost:26000,rate:720,revenue:12,tier:4,desc:"Estação avançada para produção premium."},
 {type:"warehouse",name:"Armazém inteligente",cost:18000,rate:0,revenue:0,tier:3,desc:"Bônus de 20% na receita de todas as linhas."}
];
export class ProductionSystem{
 constructor(save,ui){this.save=save;this.ui=ui;this.acc=0;this.orderSize=100;this.orderReward=1500}
 getBuildings(){return this.save.state.buildings||[]}
 getBuildingCount(type){return this.getBuildings().filter(b=>b.type===type).length}
 getProductionRate(){return this.getBuildings().reduce((n,b)=>n+(BUILDING_CATALOG.find(x=>x.type===b.type)?.rate||0),0)}
 getRevenueRate(){const base=this.getBuildings().reduce((n,b)=>n+(BUILDING_CATALOG.find(x=>x.type===b.type)?.revenue||0),0);return base*(1+this.getBuildingCount("warehouse")*.2)}
 update(dt){if(!this.getBuildings().length)return;this.acc+=dt;while(this.acc>=1){this.acc-=1;const rate=this.getProductionRate()/60;this.save.state.produced+=rate;this.save.state.money+=this.getRevenueRate();this.save.state.experience+=rate*.05;this.ui.refresh(this.save.state)}}
 buildMachine(){return this.buildBuilding("starter")}
 buildBuilding(type){const spec=BUILDING_CATALOG.find(x=>x.type===type);if(!spec)return false;const s=this.save.state;if(s.money<spec.cost||s.ordersDelivered+1<spec.tier)return false;s.money-=spec.cost;s.buildings=s.buildings||[];s.buildings.push({id:type+"-"+Date.now(),type,level:1});s.machineBuilt=true;s.unlockedTier=Math.max(s.unlockedTier,spec.tier);this.save.write();this.onBuildingBuilt?.(s.buildings);this.ui.refresh(s);return true}
 getOrderProgress(){return sClamp(this.save.state.produced-(this.save.state.ordersDelivered*this.orderSize),0,this.orderSize)}
 canDeliverOrder(){return this.getOrderProgress()>=this.orderSize}
 deliverOrder(){if(!this.canDeliverOrder())return false;this.save.state.ordersDelivered+=1;this.save.state.money+=this.orderReward;this.save.state.unlockedTier=Math.min(4,1+Math.floor(this.save.state.ordersDelivered/2));this.save.write();this.ui.refresh(this.save.state);return true}
}
function sClamp(v,min,max){return Math.max(min,Math.min(max,v))}
