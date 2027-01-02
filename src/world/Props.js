import { FENCE, TREE_SPOTS, PALLET_SPOTS, CAR_SPOTS, POLE_SPOTS, DRUM_SPOTS, CONE_SPOTS } from "./Collision.js";

// Props v26: cerca perimetral fechada desenhada a partir das MESMAS
// constantes da colisão (FENCE), árvores de TREE_SPOTS (fora dos
// prédios), tambores assentados em base de concreto e cerca-viva
// externa fechando as bordas do mapa (sem void azul).
export class Props {
  constructor(T,M,m){this.T=T;this.M=M;this.m=m;}
  build(){
    const T=this.T, add=(geo,mat,x,y,z,parent=this.M)=>{const o=new T.Mesh(geo,mat);o.position.set(x,y,z);parent.add(o);return o;};
    // Tree clusters with layered crowns (posições de TREE_SPOTS)
    for(const [x,z] of TREE_SPOTS){
      const g=new T.Group();
      add(new T.CylinderGeometry(.25,.48,2.4,8),this.m.dark,0,1.2,0,g);
      for(let j=0;j<3;j++) add(new T.SphereGeometry(1.35-j*.12,10,8),this.m.grass,(j%2)*.75-.35,2.7+j*.45,(j-1)*.55,g);
      g.position.set(x,0,z);this.M.add(g);
    }
    // Paletes do recebimento dentro do galpão (oeste do depósito).
    for(const [x,z] of PALLET_SPOTS){
      add(new T.BoxGeometry(3.2,.18,2.2),this.m.concrete,x,.12,z);
      for(let k=0;k<3;k++){
        add(new T.BoxGeometry(.9,.85,.85),k===1?this.m.yellow:this.m.coral,x-1+k,.55,z);
        add(new T.BoxGeometry(.72,.08,.08),this.m.navy,x-1+k,.75,z+ .44);
      }
      // Segunda camada parcial (estoque de componentes).
      add(new T.BoxGeometry(.85,.7,.85),this.m.blue,x-.5,1.32,z);
      add(new T.BoxGeometry(.85,.7,.85),this.m.yellow,x+.55,1.32,z);
    }
    // Tambores da expedição junto à parede leste interna.
    add(new T.BoxGeometry(3.6,.14,6.2),this.m.concrete,12.05,.07,11.4);
    DRUM_SPOTS.forEach(([x,z],i)=>{
      add(new T.CylinderGeometry(.48,.48,1.25,12),i%2?this.m.blue:this.m.coral,x,.14+.625,z);
      add(new T.CylinderGeometry(.5,.5,.12,12),this.m.navy,x,.14+1.28,z);
      add(new T.CylinderGeometry(.5,.5,.14,12),this.m.yellow,x,.14+.62,z);
    });
    // Cones do pátio sul (fora das portas do galpão).
    for(const [x,z] of CONE_SPOTS){
      add(new T.ConeGeometry(.42,1.15,8),this.m.coral,x,.58,z);
      add(new T.CylinderGeometry(.48,.48,.12,8),this.m.yellow,x,.08,z);
    }
    // Cerca perimetral fechada (4 lados, sem portão): postes a cada
    // 4 unidades + 2 travessas por vão, exatamente sobre as linhas de
    // colisão de FENCE. Cerca-viva externa (caixas verdes fundidas)
    // fecha o horizonte atrás da cerca.
    const fenceSide=(x0,z0,x1,z1)=>{
      const len=Math.hypot(x1-x0,z1-z0), steps=Math.round(len/4);
      const dx=(x1-x0)/steps, dz=(z1-z0)/steps;
      const horiz=Math.abs(dx)>Math.abs(dz);
      for(let i=0;i<=steps;i++){
        add(new T.BoxGeometry(.2,1.7,.2),this.m.navy,x0+dx*i,.85,z0+dz*i);
        add(new T.SphereGeometry(.17,8,6),this.m.yellow,x0+dx*i,1.78,z0+dz*i);
        if(i<steps){
          const mx=x0+dx*(i+.5), mz=z0+dz*(i+.5);
          const rail=horiz?[4,.12,.12]:[.12,.12,4];
          add(new T.BoxGeometry(...rail),this.m.concrete,mx,1.35,mz);
          add(new T.BoxGeometry(...rail),this.m.concrete,mx,.65,mz);
        }
      }
    };
    fenceSide(FENCE.minX,FENCE.maxZ,FENCE.maxX,FENCE.maxZ);
    fenceSide(FENCE.maxX,FENCE.maxZ,FENCE.maxX,FENCE.minZ);
    fenceSide(FENCE.maxX,FENCE.minZ,FENCE.minX,FENCE.minZ);
    fenceSide(FENCE.minX,FENCE.minZ,FENCE.minX,FENCE.maxZ);
    // Cerca-viva externa contínua (fundo visual, fora da colisão).
    const hedge=(w,d,x,z)=>add(new T.BoxGeometry(w,2.6,d),this.m.grassDark,x,1.3,z);
    hedge(62,2.2,0,FENCE.minZ-2.4);
    hedge(2.2,58,FENCE.minX-2.4,-2);
    hedge(2.2,58,FENCE.maxX+2.4,-2);
    // Light poles with visible lamp heads
    // Postes retos, proporcionais e com base assentada (v27).
    for(let x of POLE_SPOTS){
      // v28: poste grosso, base larga e travessa simétrica — leitura
      // vertical inequívoca (playtest viu o leste/sul "inclinado").
      add(new T.CylinderGeometry(.5,.62,.36,12),this.m.concrete,x,.18,19);
      add(new T.CylinderGeometry(.14,.18,3.6,10),this.m.navy,x,2.1,19);
      add(new T.BoxGeometry(1.15,.16,.3),this.m.navy,x,3.95,19);
      add(new T.BoxGeometry(.42,.2,.42),this.m.yellow,x-.42,3.82,19);
      add(new T.BoxGeometry(.42,.2,.42),this.m.yellow,x+.42,3.82,19);
    }
    // Roadside parking bay markings and stylized parked vehicles
    for(let i=0;i<CAR_SPOTS.length;i++){
      const x=CAR_SPOTS[i],z=20;
      add(new T.BoxGeometry(3.2,.08,5.2),this.m.concrete,x,.04,z);
      const car=new T.Group();
      add(new T.BoxGeometry(2.2,.85,3.8),i===1?this.m.blue:this.m.coral,0,.65,0,car);
      add(new T.BoxGeometry(1.65,.65,1.65),this.m.glass,0,1.25,-.2,car);
      for(let wx of [-1.12,1.12]) for(let wz of [-1.2,1.2]) add(new T.CylinderGeometry(.32,.32,.18,10),this.m.dark,wx,.35,wz,car).rotation.z=Math.PI/2;
      car.position.set(x,0,z);this.M.add(car);
    }
  }
}
