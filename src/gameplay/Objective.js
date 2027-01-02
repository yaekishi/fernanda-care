// VS11 (v25): alvo do indicador discreto de objetivo (primeira sessão).
// Lógica pura: recebe fatos do estado/produção e devolve para onde a
// setinha deve apontar (ou null = esconder). Só guia durante as missões
// da Fernanda e em urgências claras (estação falhada, entrega pronta,
// sem componentes) — fábrica rodando normalmente não ganha seta, para a
// tela continuar limpa. Não bloqueia nada: é orientação visual.
import { DEPOT_POINT, SHIPPING_POINT } from "../world/StockPoints.js";
import { FERNANDA_POS } from "../characters/Fernanda.js";
import { bayPosition } from "../world/Collision.js";

// facts: {
//   machineBuilt, faultedIndex (índice da estação falhada ou -1),
//   canDeliverOrder, canDeliverContract, starved, components,
//   missionId (missão atual ou null), buildingsCount
// }
export function objectiveTarget(facts = {}) {
  const {
    machineBuilt = false, faultedIndex = -1,
    canDeliverOrder = false, canDeliverContract = false,
    starved = false, components = 0, missionId = null,
    buildingsCount = 0
  } = facts;

  if (!machineBuilt) {
    const bay = bayPosition(0);
    return { id: "build", label: "Construir a 1ª estação", x: bay.x, z: bay.z };
  }
  if (faultedIndex >= 0) {
    const bay = bayPosition(faultedIndex);
    return { id: "repair", label: "Estação parada", x: bay.x, z: bay.z };
  }
  if (canDeliverContract) {
    return { id: "shipping", label: "Entregar contrato", x: SHIPPING_POINT.x, z: SHIPPING_POINT.z };
  }
  if (canDeliverOrder) {
    return { id: "shipping", label: "Entregar pedido", x: SHIPPING_POINT.x, z: SHIPPING_POINT.z };
  }
  if (starved || components < 20) {
    return { id: "depot", label: "Comprar componentes", x: DEPOT_POINT.x, z: DEPOT_POINT.z };
  }
  // Guia das missões (primeira sessão): cada missão aponta o lugar dela.
  switch (missionId) {
    case "buy-components":
      return { id: "depot", label: "Depósito", x: DEPOT_POINT.x, z: DEPOT_POINT.z };
    case "first-delivery":
    case "sell-surplus":
      return { id: "shipping", label: "Expedição", x: SHIPPING_POINT.x, z: SHIPPING_POINT.z };
    case "second-station": {
      const bay = bayPosition(buildingsCount);
      return { id: "build", label: "Nova estação", x: bay.x, z: bay.z };
    }
    case "produce-units":
    case "automate-station":
    case "balance-goal":
      // Produzir/automatizar/meta acontecem no painel ou esperando a
      // linha: sem seta (o objetivo contextual já explica).
      return null;
    default:
      return null;
  }
}

// Posição da Fernanda para quem quiser apontar o escritório (missões).
export const OBJECTIVE_FERNANDA = {
  id: "fernanda", label: "Fernanda", x: FERNANDA_POS.x, z: FERNANDA_POS.z
};
