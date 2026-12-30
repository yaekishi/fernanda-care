// Persistent 3D factory stations generated from the saved building catalog.
export class Buildings {
  constructor(T, manager, materials) {
    this.T=T; this.manager=manager; this.m=materials;
    this.root=new T.Group(); this.manager.add(this.root);
    this.stationGroups=[];
  }
  clear(){ for(const g of this.stationGroups){this.root.remove(g);g.traverse(o=>{o.geometry?.dispose();});} this.stationGroups=[]; }
  sync(savedBuildings=[]){
    this.clear();
    const T=this.T, m=this.m;
    const box=(g,mat,x,y,z,parent)=>{const o=new T.Mesh(g,mat);o.position.set(x,y,z);parent.add(o);return o;};
    const cyl=(r,h,mat,x,y,z,parent,segments=12)=>box(new T.CylinderGeometry(r,r,h,segments),mat,x,y,z,parent);
    const palette={starter:m.coral,molding:m.blue,pcb:m.yellow,calibration:m.teal,warehouse:m.concrete};
    // Dedicated marked bay beside the existing production line, inside the factory footprint.
    savedBuildings.forEach((data,index)=>{
      const type=data.type||"starter", g=new T.Group();
      const col=index%4, row=Math.floor(index/4);
      g.position.set(-4.8+col*3.25,0,2.1+row*3.35);
      const accent=palette[type]||m.blue;
      box(new T.BoxGeometry(2.85,.12,2.65),m.navy,0,.08,0,g);
      // Powered conveyor with rollers and yellow safety edge.
      box(new T.BoxGeometry(2.35,.18,1.05),m.dark,0,.62,.65,g);
      for(let x=-.92;x<=.93;x+=.31)cyl(.105,1.02,m.concrete,x,.53,.65,g,8).rotation.z=Math.PI/2;
      box(new T.BoxGeometry(2.55,.1,.12),m.yellow,0,.78,1.2,g);
      box(new T.BoxGeometry(2.35,.1,.12),m.yellow,0,.78,.1,g);
      // Machine body differs by station type.
      if(type==="starter"){
        box(new T.BoxGeometry(1.25,1.25,1.05),m.coral,-.48,1.32,-.45,g);
        box(new T.BoxGeometry(.72,.65,.72),m.white,.38,1.03,-.42,g);
        box(new T.BoxGeometry(.12,.95,.12),m.navy,.38,1.72,-.42,g);
      }else if(type==="molding"){
        box(new T.BoxGeometry(1.5,1.55,1.35),m.blue,-.25,1.45,-.45,g);
        box(new T.BoxGeometry(.72,.95,.8),m.dark,.62,1.2,-.45,g);
        cyl(.42,.2,m.yellow,-.25,2.25,-.45,g);
        box(new T.BoxGeometry(.16,.8,.16),m.navy,-.25,1.95,-.45,g);
      }else if(type==="pcb"){
        box(new T.BoxGeometry(1.6,1.35,1.35),m.navy,-.25,1.35,-.45,g);
        box(new T.BoxGeometry(1.25,.16,1.05),m.teal,-.25,2.08,-.45,g);
        for(let x=-.65;x<=.2;x+=.42)box(new T.BoxGeometry(.12,.55,.12),m.yellow,x,2.38,-.45,g);
        box(new T.BoxGeometry(.45,.45,.45),m.coral,.65,1.15,-.45,g);
      }else if(type==="calibration"){
        box(new T.BoxGeometry(1.55,1.55,1.35),m.teal,-.25,1.45,-.45,g);
        box(new T.BoxGeometry(.9,.95,.12),m.dark,-.25,1.48,.25,g);
        box(new T.BoxGeometry(.65,.42,.08),m.blue,-.25,1.75,.34,g);
        for(let x=-.72;x<=.2;x+=.46)cyl(.12,.16,m.yellow,x,2.28,-.45,g,10);
      }else if(type==="warehouse"){
        box(new T.BoxGeometry(1.8,1.65,1.5),m.concrete,-.25,1.42,-.45,g);
        for(let y=1;y<=2.05;y+=.52){
          box(new T.BoxGeometry(1.55,.08,1.25),m.navy,-.25,y,-.45,g);
          for(let x=-.8;x<=.25;x+=.52)box(new T.BoxGeometry(.42,.38,.38),x%2?m.yellow:m.coral,x,y+.22,-.45,g);
        }
      }
      // Status lamp gives each station a recognizable active silhouette.
      cyl(.16,.18,m.teal,.92,2.08,-.7,g,10);
      // Moving product units make the station read as an active production line.
      const products=[];
      for(let p=0;p<3;p++){
        const product=box(new T.BoxGeometry(.28,.22,.28),p%2?m.yellow:m.coral,-1.05+p*.72,.82,.65,g);
        product.castShadow=true;
        products.push(product);
      }
      g.userData.products=products;
      g.userData.stationType=type; g.userData.phase=index*.7;
      g.userData.rollers=g.children.filter(o=>o.geometry?.type==="CylinderGeometry");
      this.root.add(g);this.stationGroups.push(g);
    });
  }
  update(dt){
    for(const g of this.stationGroups){
      g.userData.phase+=dt;
      // Rollers rotate continuously and product blocks travel across the belt.
      for(const roller of g.userData.rollers||[]) roller.rotation.x += dt*2.8;
      for(let i=0;i<(g.userData.products||[]).length;i++){
        const product=g.userData.products[i];
        const travel=((g.userData.phase*.72+i*.78)%2.05)-1.025;
        product.position.x=travel;
        product.position.y=.82+Math.sin(g.userData.phase*4+i)*.025;
      }
      const lamp=g.children[g.children.length-1];
      if(lamp?.material)lamp.material=this.m[Math.floor(g.userData.phase*2)%2?"teal":"yellow"];
    }
  }
}
