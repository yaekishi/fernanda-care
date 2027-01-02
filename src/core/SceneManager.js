// Cena com névoa leve v21: cor do horizonte do céu em gradiente, início
// longe o bastante para não lavar a fábrica (só suaviza a borda do mundo).
export class SceneManager {
  constructor(THREE) {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xcfeef7);
    this.scene.fog = new THREE.Fog(0xcfeef7, 78, 165);
  }
  add(o) { this.scene.add(o); }
  dispose() {
    this.scene.traverse(o => {
      o.geometry?.dispose();
      if (Array.isArray(o.material)) o.material.forEach(m => m.dispose());
      else o.material?.dispose();
    });
  }
}
