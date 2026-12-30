export class Props {
  constructor(T,M,m){this.T=T;this.M=M;this.m=m;}
  build(){
    const T=this.T,m=this.m;
    const add=(geo,mat,x,y,z,g=this.M)=>{const o=new T.Mesh(geo,mat);o.position.set(x,y,z);o.castShadow=true;o.receiveShadow=true;g.add(o);return o;};
    // landscaped perimeter with varied tree silhouettes
    for(let i=0;i<14;i++){
      const g=new T.Group(),x=-29+(i%7)*9.5,z=-25+Math.floor(i/7)*45;
      add(new T.CylinderGeometry(.22,.38,2.1,8),m.dark,0,1,0,g);
      add(new T.SphereGeometry(1.25+(i%3)*.22,10,8),m.grass,0,2.9,0,g);
      add(new T.SphereGeometry(.8,9,7),m.teal,.55,3.25,.2,g);
      g.position.set(x,0,z);this.M.add(g);
    }
    // Yard fencing, posts and safety stripes
    for(let x=-30;x<=30;x+=3){
      add(new T.BoxGeometry(.12,1.35,.12),m.navy,x,.68,17);
      if(x<30)add(new T.BoxGeometry(3,.08,.08),m.white,x+1.5,1.05,17);
    }
    // Outdoor lamps with yellow luminous-looking heads
    for(const x of [-25,-12,2,16,28]){
      add(new T.CylinderGeometry(.12,.18,4.5,8),m.dark,x,2.25,12);
      add(new T.BoxGeometry(.8,.18,.45),m.yellow,x,4.5,12);
    }
    // Parking bays and cars as readable stylized silhouettes
    for(let i=0;i<5;i++){
      const x=-24+i*6;
      add(new T.BoxGeometry(5,.035,2.8),m.white,x,.03,25);
      const car=new T.Group();
      add(new T.BoxGeometry(3.2,.85,1.5),i%2?m.blue:m.coral,0,.65,0,car);
      add(new T.BoxGeometry(1.8,.65,1.25),m.glass,0,1.15,-.05,car);
      for(const wx of [-1.1,1.1]) for(const wz of [-.8,.8]) add(new T.CylinderGeometry(.28,.28,.16,10),m.dark,wx,.3,wz,car).rotation.z=Math.PI/2;
      car.position.set(x,0,25);this.M.add(car);
    }
    // Safety bollards and bins by the loading zone
    for(let i=0;i<6;i++) add(new T.CylinderGeometry(.16,.2,.9,8),m.yellow,-17+i*1.3, .45,11);
    for(let i=0;i<3;i++){
      add(new T.BoxGeometry(.8,1.1,.8),m.teal,25, .55,8+i*1.2);
      add(new T.BoxGeometry(.9,.12,.9),m.navy,25,.98,8+i*1.2);
    }
    // Small utility cones
    for(let i=0;i<8;i++) add(new T.ConeGeometry(.38,1.1,8),m.coral,-20+i*3,.55,14);
  }
}
