export class Factory {
  constructor(T, M, m) { this.T=T; this.M=M; this.m=m; }
  build() {
    const T=this.T, m=this.m, b=new T.Group();
    b.position.set(7,0,-7);
    const mesh=(geo,mat,x,y,z,group=b)=>{const o=new T.Mesh(geo,mat);o.position.set(x,y,z);o.castShadow=true;o.receiveShadow=true;group.add(o);return o;};
    // Main building: concrete plinth, colored facade, roof and structural rhythm
    mesh(new T.BoxGeometry(26,.55,21),m.concrete,0,.28,0);
    mesh(new T.BoxGeometry(24,7,19),m.teal,0,4,0);
    mesh(new T.BoxGeometry(26,.65,21),m.coral,0,7.82,0);
    // Roof parapet / raised skylight modules
    mesh(new T.BoxGeometry(15,.35,2.2),m.white,0,8.28,-4.8);
    for(let i=-6;i<=6;i+=3) mesh(new T.BoxGeometry(2.3,.12,1.7),m.glass,i,8.48,-4.8);
    // Front windows, mullions and signage
    for(let x=-9;x<=9;x+=3) {
      mesh(new T.BoxGeometry(2.35,2.6,.16),m.glass,x,4.3,9.58);
      mesh(new T.BoxGeometry(.12,2.8,.2),m.navy,x+1.2,4.3,9.6);
    }
    mesh(new T.BoxGeometry(12,1.35,.35),m.navy,0,6.35,9.8);
    mesh(new T.BoxGeometry(8,.16,.38),m.yellow,0,6.35,10.02);
    // Structural facade pilasters and loading bay
    for(let x=-11;x<=11;x+=5.5) mesh(new T.BoxGeometry(.35,7.2,.45),m.white,x,4,9.62);
    mesh(new T.BoxGeometry(5,3.4,.5),m.dark,-7,2.1,9.8);
    mesh(new T.BoxGeometry(4.2,.25,.55),m.yellow,-7,3.85,9.8);
    // Side ventilation, utility pipes and rooftop HVAC
    for(let z=-7;z<=5;z+=4) {
      mesh(new T.BoxGeometry(.18,2.5,.18),m.white,12.2,4,z);
      mesh(new T.BoxGeometry(.5,1.5,2.2),m.dark,12.35,4.4,z);
    }
    for(let x=-8;x<=8;x+=8) {
      mesh(new T.BoxGeometry(3,1.1,2.4),m.dark,x,8.45,2.5);
      mesh(new T.BoxGeometry(2.5,.18,1.9),m.blue,x,9.05,2.5);
    }
    this.M.add(b);
    // Visible production line with supports, rollers and machine color accents
    const line=new T.Group(); line.position.set(-5,0,-4);
    for(let i=0;i<4;i++) {
      const x=i*4, mat=i%2?m.blue:m.yellow;
      mesh(new T.BoxGeometry(3,2.2,3),mat,x,1.2,0,line);
      mesh(new T.BoxGeometry(2.6,.16,2.5),m.white,x,2.35,0,line);
      mesh(new T.BoxGeometry(3.5,.3,1.4),m.dark,x,2.55,0,line);
      for(let r=-1;r<=1;r+=1) mesh(new T.CylinderGeometry(.12,.12,1.25,10),m.navy,x+r*.9,2.2,.78,line).rotation.z=Math.PI/2;
      mesh(new T.BoxGeometry(.16,2.4,.16),m.navy,x-1.25,1.2,-1.2,line);
      mesh(new T.BoxGeometry(.16,2.4,.16),m.navy,x+1.25,1.2,-1.2,line);
    }
    this.M.add(line);
    const bench=new T.Group();
    mesh(new T.BoxGeometry(3.4,1.25,1.8),m.coral,-13,.65,-1,bench);
    mesh(new T.BoxGeometry(3.1,.12,1.55),m.dark,-13,1.32,-1,bench);
    for(let x=-14.2;x<=-11.8;x+=2.4) for(let z=-1.6;z<=-.4;z+=1.2) mesh(new T.BoxGeometry(.12,1.2,.12),m.navy,x,.6,z,bench);
    this.M.add(bench);
    // Yard: loading pallets, drums and marked storage bays
    const yard=new T.Group();
    for(let i=0;i<3;i++) {
      const x=-15+i*5;
      mesh(new T.BoxGeometry(3.8,.08,3.2),m.yellow,x,.04,7,yard);
      for(let p=0;p<2;p++) mesh(new T.BoxGeometry(1.35,1.1,1.2),m.concrete,x-0.7+p*1.4,.62,7,yard);
    }
    for(let i=0;i<3;i++) {
      mesh(new T.CylinderGeometry(.55,.55,1.5,12),m.blue,19,.75,-3+i*2.4,yard);
      mesh(new T.CylinderGeometry(.58,.58,.12,12),m.white,19,1.52,-3+i*2.4,yard);
    }
    this.M.add(yard);
  }
}
