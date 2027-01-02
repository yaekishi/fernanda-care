export class Factory {
  constructor(T, M, m) { this.T = T; this.M = M; this.m = m; }
  build() {
    const T = this.T, b = new T.Group();
    b.position.set(7, 0, -13.5); // v26: frente em z=-4, baias visíveis no apron
    const addBox = (geo, mat, x, y, z, parent=b) => { const o=new T.Mesh(geo,mat); o.position.set(x,y,z); parent.add(o); return o; };
    // Foundation and large insulated industrial shell
    addBox(new T.BoxGeometry(26,.55,21), this.m.concrete, 0,.28,0);
    addBox(new T.BoxGeometry(24.5,7.2,19), this.m.teal, 0,4,0);
    // Architectural pilasters and lower protective band
    addBox(new T.BoxGeometry(24.7,.65,19.2), this.m.navy, 0,.7,0);
    for (let x=-11.4;x<=11.5;x+=5.7) addBox(new T.BoxGeometry(.38,7.1,.5),this.m.blue,x,4,9.62);
    // Front windows: dark recess, glass and bright mullions
    for(let x=-9;x<=9;x+=4.5){
      addBox(new T.BoxGeometry(2.7,2.45,.12),this.m.dark,x,4.55,9.64);
      addBox(new T.BoxGeometry(2.42,2.18,.1),this.m.glass,x,4.55,9.72);
      addBox(new T.BoxGeometry(.12,2.3,.14),this.m.navy,x,4.55,9.8);
      addBox(new T.BoxGeometry(2.5,.12,.14),this.m.navy,x,4.55,9.8);
    }
    // Loading doors and dock markings
    for(let x=-8;x<=8;x+=8){
      addBox(new T.BoxGeometry(4.2,3.5,.18),this.m.dark,x,2.45,9.75);
      for(let y=.9;y<4.2;y+=.55) addBox(new T.BoxGeometry(3.8,.08,.2),this.m.concrete,x,y,9.88);
      addBox(new T.BoxGeometry(4.5,.22,.35),this.m.yellow,x,4.25,9.85);
    }
    // Corporate sign and roof fascia (v21: nome da empresa na placa)
    addBox(new T.BoxGeometry(10,1.25,.35),makeFactorySignMaterial(T,this.m),0,6.45,9.9);
    addBox(new T.BoxGeometry(9.2,.12,.38),this.m.yellow,0,5.88,9.95);
    addBox(new T.BoxGeometry(26,.55,21.5),this.m.coral,0,7.8,0);
    addBox(new T.BoxGeometry(24.8,.2,20.3),this.m.navy,0,7.48,0);
    // Roof skylights, ventilation units and exhaust stacks
    for(let x=-8;x<=8;x+=8){
      addBox(new T.BoxGeometry(4.4,.22,3.2),this.m.dark,x,8.13,-3.2);
      addBox(new T.BoxGeometry(4, .18,2.8),this.m.glass,x,8.28,-3.2);
      const vent=new T.Group(); vent.position.set(x,8.2,4.8);
      addBox(new T.BoxGeometry(2.6,1.05,2.2),this.m.concrete,0,.52,0,vent);
      addBox(new T.BoxGeometry(2.8,.18,2.4),this.m.navy,0,1.1,0,vent);
      for(let z=-.65;z<=.65;z+=.43) addBox(new T.BoxGeometry(2.25,.08,.08),this.m.dark,0,.45,z,vent);
      b.add(vent);
    }
    for(let x=-10;x<=10;x+=10){
      addBox(new T.CylinderGeometry(.55,.7,2.4,10),this.m.dark,x,9.2,-7);
      addBox(new T.CylinderGeometry(.72,.72,.25,10),this.m.coral,x,10.45,-7);
    }
    this.M.add(b);
    // Production line: repeated framed stations with rollers and safety-yellow edges
    const line=new T.Group(); line.position.set(-5,0,-1.6); // v26: apron entre galpão e baias
    for(let i=0;i<4;i++){
      const x=i*4;
      addBox(new T.BoxGeometry(3.1,2.25,2.8),i%2?this.m.blue:this.m.yellow,x,1.2,0,line);
      addBox(new T.BoxGeometry(2.65,.16,2.35),this.m.dark,x,2.38,0,line);
      addBox(new T.BoxGeometry(3.3,.18,3),this.m.navy,x,.18,0,line);
      for(let r=-1;r<=1;r++) addBox(new T.CylinderGeometry(.12,.12,2.5,8),this.m.concrete,x+r*.85,2.05,0,line).rotation.z=Math.PI/2;
      addBox(new T.BoxGeometry(3.2,.14,.16),this.m.yellow,x,2.55,1.45,line);
      addBox(new T.BoxGeometry(.35,.8,.35),this.m.coral,x+1.2,2.85,-1,line);
    }
    this.M.add(line);
    // Detailed workbench and tool cabinet
    const bench=new T.Group(); bench.position.set(-13,0,-1);
    addBox(new T.BoxGeometry(3.2,.18,1.8),this.m.coral,0,1.2,0,bench);
    for(let x of [-1.35,1.35]) for(let z of [-.65,.65]) addBox(new T.BoxGeometry(.16,1.2,.16),this.m.navy,x,.6,z,bench);
    addBox(new T.BoxGeometry(1.5,.9,.75),this.m.blue,0,.55,-1.5,bench);
    this.M.add(bench);
  }
}

function makeFactorySignMaterial(T, m) {
  if (typeof document === "undefined" || !T.CanvasTexture) return m.navy;
  const canvas = document.createElement("canvas");
  canvas.width = 1024; canvas.height = 128;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#173a5e";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = "#ffc93c";
  ctx.fillRect(0, canvas.height - 14, canvas.width, 14);
  ctx.fillStyle = "#ffffff";
  ctx.font = "900 72px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("FERNANDA CARE", canvas.width / 2, canvas.height / 2 - 4);
  const texture = new T.CanvasTexture(canvas);
  if (T.SRGBColorSpace) texture.colorSpace = T.SRGBColorSpace;
  return new T.MeshStandardMaterial({ map: texture, roughness: 0.6 });
}
