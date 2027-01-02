// Animação do Sidney v21: andar real — braços e pernas balançando em
// oposição, bob do corpo, leve inclinação à frente e balanço lateral;
// parado, respiração sutil e braços relaxados. Transição suave da
// intensidade (sem tranco ao começar/parar).
export class CharacterAnimation {
  constructor(root) {
    this.root = root;
    this.parts = root.userData?.parts || {};
    this.time = 0;
    this.intensity = 0; // 0 parado → 1 andando
  }

  update(dt, moving) {
    this.time += dt;
    const target = moving ? 1 : 0;
    this.intensity += (target - this.intensity) * Math.min(1, dt * 8);
    const k = this.intensity;
    const swing = Math.sin(this.time * 9.5) * 0.65 * k;
    const { torso, head, arms, legs } = this.parts;

    if (legs?.length === 2) {
      legs[0].rotation.x = swing;
      legs[1].rotation.x = -swing;
    }
    if (arms?.length === 2) {
      arms[0].rotation.x = -swing * 0.85 + Math.sin(this.time * 1.8) * 0.05 * (1 - k);
      arms[1].rotation.x = swing * 0.85 - Math.sin(this.time * 1.8) * 0.05 * (1 - k);
    }
    // Bob: dois passos por ciclo; respiração quando parado.
    this.root.position.y =
      Math.abs(Math.sin(this.time * 9.5)) * 0.09 * k +
      Math.sin(this.time * 1.8) * 0.015 * (1 - k);
    if (torso) {
      torso.rotation.x = 0.1 * k;
      torso.rotation.z = Math.sin(this.time * 9.5) * 0.05 * k;
      torso.position.y = 1.12 + Math.sin(this.time * 1.8) * 0.012 * (1 - k);
    }
    if (head) {
      head.rotation.x = -0.06 * k + Math.sin(this.time * 0.9) * 0.03 * (1 - k);
      head.rotation.z = Math.sin(this.time * 9.5) * 0.03 * k;
    }
  }
}
