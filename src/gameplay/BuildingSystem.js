import { BUILDING_CATALOG } from "./ProductionSystem.js";

// Fachada de construção/automação para a UI; a lógica e as regras de
// dinheiro/estoque vivem no ProductionSystem.
export class BuildingSystem {
  constructor(production) { this.production = production; }
  buildFirstMachine() { return this.production.buildMachine(); }
  build(type) { return this.production.buildBuilding(type); }
  catalog() { return BUILDING_CATALOG; }
  isUnlocked(spec) { return this.production.save.state.ordersDelivered + 1 >= spec.tier; }
  buildBlockReason(type) { return this.production.buildBlockReason(type); }
  stationLimit() { return this.production.getStationLimit(); }
  freeBays() { return this.production.getFreeBays(); }
  automate(id) { return this.production.automateBuilding(id); }
  automationCost(building) { return this.production.automationCost(building); }
}
