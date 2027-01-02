export class Props {
  constructor(T,M,m){this.T=T;this.M=M;this.m=m;}
  build(){
    const T=this.T, add=(geo,mat,x,y,z,parent=this.M)=>{const o=new T.Mesh(geo,mat);o.position.set(x,y,z);parent.add(o);return o;};
    // Tree clusters with layered crowns for a less repetitive silhouette
    for(let i=0;i<10;i++){
      const g=new T.Group(),x=-27+(i%5)*13.5,z=-23+Math.floor(i/5)*12;
      add(new T.CylinderGeometry(.25,.48,2.4,8),this.m.dark,0,1.2,0,g);
      for(let j=0;j<3;j++) add(new T.SphereGeometry(1.35-j*.12,10,8),this.m.grass,(j%2)*.75-.35,2.7+j*.45,(j-1)*.55,g);
      g.position.set(x,0,z);this.M.add(g);
    }
    // Storage pallets with stacked crates, drums and marked material zones
    for(let i=0;i<4;i++){
      const x=-24+i*4.6,z=8.5; // v24: fora das baias de expansão
      add(new T.BoxGeometry(3.2,.18,2.2),this.m.concrete,x,.12,z);
      for(let k=0;k<3;k++){
        const crate=add(new T.BoxGeometry(.9,.85,.85),k===1?this.m.yellow:this.m.coral,x-1+k,z===8.5?.55:.55,z);
        crate.position.z=z;
        add(new T.BoxGeometry(.72,.08,.08),this.m.navy,x-1+k,.75,z+ .44);
      }
    }
    // Industrial drums and safety cones
    for(let i=0;i<6;i++){
      const x=10+(i%3)*2.1,z=10+Math.floor(i/3)*2.2;
      add(new T.CylinderGeometry(.48,.48,1.25,12),i%2?this.m.blue:this.m.coral,x,.63,z);
      add(new T.CylinderGeometry(.5,.5,.12,12),this.m.navy,x,1.25,z);
      add(new T.BoxGeometry(.78,.12,.12),this.m.yellow,x,.65,z+.49);
    }
    for(let i=0;i<8;i++){
      const cone=add(new T.ConeGeometry(.42,1.15,8),this.m.coral,-20+i*3, .58,15.4);
      add(new T.CylinderGeometry(.48,.48,.12,8),this.m.yellow,-20+i*3,.08,15.4);
    }
    // Fence line, posts and a simple gate along the outer edge
    for(let x=-28;x<=28;x+=4){
      add(new T.BoxGeometry(.18,1.6,.18),this.m.navy,x,.8,24);
      if(x<28) add(new T.BoxGeometry(3.9,.1,.1),this.m.concrete,x+2,1.35,24);
      if(x<28) add(new T.BoxGeometry(3.9,.1,.1),this.m.concrete,x+2,.65,24);
    }
    // Light poles with visible lamp heads
    for(let x of [-24,-8,8,24]){
      add(new T.CylinderGeometry(.12,.18,4.8,8),this.m.navy,x,2.4,19);
      add(new T.BoxGeometry(.9,.22,.45),this.m.yellow,x,4.75,19);
    }
    // Roadside parking bay markings and stylized parked vehicles
    for(let i=0;i<3;i++){
      const x=15+i*4.2,z=20;
      add(new T.BoxGeometry(3.2,.08,5.2),this.m.concrete,x,.04,z);
      const car=new T.Group();
      add(new T.BoxGeometry(2.2,.85,3.8),i===1?this.m.blue:this.m.coral,0,.65,0,car);
      add(new T.BoxGeometry(1.65,.65,1.65),this.m.glass,0,1.25,-.2,car);
      for(let wx of [-1.12,1.12]) for(let wz of [-1.2,1.2]) add(new T.CylinderGeometry(.32,.32,.18,10),this.m.dark,wx,.35,wz,car).rotation.z=Math.PI/2;
      car.position.set(x,0,z);this.M.add(car);
    }
  }
}
