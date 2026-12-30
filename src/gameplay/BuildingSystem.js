import {BUILDING_CATALOG} from "./ProductionSystem.js";
export class BuildingSystem{
 constructor(production){this.production=production}
 buildFirstMachine(){return this.production.buildMachine()}
 build(type){return this.production.buildBuilding(type)}
 catalog(){return BUILDING_CATALOG}
 isUnlocked(spec){return this.production.save.state.ordersDelivered+1>=spec.tier}
}