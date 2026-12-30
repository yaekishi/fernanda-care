export class ProductionSystem{
 constructor(save,ui){this.save=save;this.ui=ui;this.acc=0;this.orderSize=100;this.orderReward=1500}
 update(dt){if(!this.save.state.machineBuilt)return;this.acc+=dt;while(this.acc>=1){this.acc-=1;this.save.state.money+=3;this.save.state.produced+=3;this.ui.refresh(this.save.state)}}
 buildMachine(){if(this.save.state.money<5000)return false;this.save.state.money-=5000;this.save.state.machineBuilt=true;this.save.write();return true}
 getOrderProgress(){return this.save.state.produced-(this.save.state.ordersDelivered*this.orderSize)}
 canDeliverOrder(){return this.getOrderProgress()>=this.orderSize}
 deliverOrder(){if(!this.canDeliverOrder())return false;this.save.state.ordersDelivered+=1;this.save.state.money+=this.orderReward;this.save.write();this.ui.refresh(this.save.state);return true}
}
