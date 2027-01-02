// Cutaway da câmera v31 (pacote B): dentro do galpão, o teto some e a
// parede sul (a próxima da câmera, que sempre fica ao sul do jogador)
// fica translúcida — Sidney/máquinas nunca bloqueados, mas o jogador
// continua lendo "estou dentro de um edifício" (paredes norte/oeste/
// leste, colunas e treliças permanecem; os corpos das luminárias
// penduradas somem com o teto desde a v33, sem apagar as luzes
// internas). Fora do galpão
// (pátio sul), fachada + teto + placa inteiros.
//
// Lógica pura/testável: estado com histerese (entra ao cruzar a porta
// para dentro, sai só ao cruzar de volta com folga — sem piscar na
// soleira) e opacidades-alvo; a transição visual é interpolada por
// frame em World.update (suave, sem salto).
import { HALL } from "./Collision.js";

export const CUTAWAY = {
  // Folga da histerese em torno da parede sul (z = HALL.maxZ).
  enterMargin: 0.9,   // jogador z < maxZ - 0.9 => dentro
  exitMargin: 0.9,    // jogador z > maxZ + 0.9 => fora
  insideSouthOpacity: 0.13,
  insideRoofOpacity: 0,
  outsideOpacity: 1,
  fadeSpeed: 3.2      // 1/s na interpolação das opacidades
};

// Estado inicial pela posição (spawn já dentro do galpão).
export function initialCutawayInside(playerPos) {
  return !!playerPos && playerPos.z < HALL.maxZ &&
    playerPos.x > HALL.minX && playerPos.x < HALL.maxX;
}

// Próximo estado + opacidades-alvo. cameraPos entra na decisão: se a
// câmera estiver dentro do galpão (jogador no fundo norte, zoom curto)
// o cutaway também vale, mesmo com o jogador perto da parede sul.
export function cutawayTarget(playerPos, cameraPos, wasInside) {
  let inside = !!wasInside;
  if (playerPos) {
    const withinX = playerPos.x > HALL.minX - 1 && playerPos.x < HALL.maxX + 1;
    if (withinX && playerPos.z < HALL.maxZ - CUTAWAY.enterMargin &&
        playerPos.z > HALL.minZ - 1) {
      inside = true;
    } else if (playerPos.z > HALL.maxZ + CUTAWAY.exitMargin ||
               playerPos.z < HALL.minZ - 1 ||
               playerPos.x < HALL.minX - 1 || playerPos.x > HALL.maxX + 1) {
      inside = false;
    }
    // Na faixa da soleira (histerese) mantém o estado anterior.
  }
  const cameraInside = !!cameraPos &&
    cameraPos.z < HALL.maxZ && cameraPos.z > HALL.minZ &&
    cameraPos.x > HALL.minX && cameraPos.x < HALL.maxX;
  const active = inside || cameraInside;
  return {
    inside,
    active,
    southOpacity: active ? CUTAWAY.insideSouthOpacity : CUTAWAY.outsideOpacity,
    roofOpacity: active ? CUTAWAY.insideRoofOpacity : CUTAWAY.outsideOpacity,
    interiorLights: active ? 1 : 0
  };
}

// Interpolação suave de uma opacidade em direção ao alvo (sem piscar:
// passo limitado por dt, nunca ultrapassa o alvo).
export function fadeToward(current, target, dt) {
  const step = CUTAWAY.fadeSpeed * Math.max(0, dt || 0);
  if (current < target) return Math.min(target, current + step);
  return Math.max(target, current - step);
}
