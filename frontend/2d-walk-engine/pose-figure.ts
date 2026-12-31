import type { MapKind, Vec3 } from './pose-studio';

export type FigureProfile = { headWidth:number; hairWidth:number; chestWidth:number; hipWidth:number; legWidth:number };
export const defaultFigureProfile:FigureProfile = { headWidth:19,hairWidth:22,chestWidth:9,hipWidth:7,legWidth:16 };

// A full-body volume guide. It models body regions and their occlusion, while
// the detailed hair, face and garment linework must still be checked against
// the character reference before illustration.
export function drawFigureMap(ctx:CanvasRenderingContext2D,q:Vec3[],kind:Exclude<MapKind,'openpose'>,profile:FigureProfile=defaultFigureProfile){
  const ink='#263442', line=kind==='lineart';
  const shade=(z:number,bias=0)=>{
    const n=Math.max(55,Math.min(225,Math.round(145+z*1.6+bias)));
    return `rgb(${n},${n},${n})`;
  };
  const fill=(z:number,bias=0)=>line?'#ffffff':shade(z,bias);
  const stroke=(z:number)=>line?ink:shade(z,-28);
  function capsule(a:number,b:number,width:number,bias=0){
    const z=(q[a][2]+q[b][2])/2;
    ctx.lineCap='round';ctx.lineJoin='round';
    ctx.strokeStyle=stroke(z);ctx.lineWidth=width+2;
    ctx.beginPath();ctx.moveTo(q[a][0],q[a][1]);ctx.lineTo(q[b][0],q[b][1]);ctx.stroke();
    ctx.strokeStyle=fill(z,bias);ctx.lineWidth=width;
    ctx.beginPath();ctx.moveTo(q[a][0],q[a][1]);ctx.lineTo(q[b][0],q[b][1]);ctx.stroke();
  }
  function ellipse(x:number,y:number,rx:number,ry:number,z:number,bias=0){
    ctx.beginPath();ctx.ellipse(x,y,rx,ry,0,0,Math.PI*2);
    ctx.fillStyle=fill(z,bias);ctx.fill();ctx.lineWidth=1.5;ctx.strokeStyle=stroke(z);ctx.stroke();
  }
  function limb(side:'right'|'left'){
    const near=side==='right',hip=near?8:11,shoulder=near?2:5;
    capsule(hip,hip+1,profile.legWidth);capsule(hip+1,hip+2,profile.legWidth*.69);
    const ankle=q[hip+2];
    const toeX=ankle[0]+(ankle[0]<q[hip][0]?-7:8);
    ellipse(toeX,ankle[1]+2,11,5,ankle[2],10);
    capsule(shoulder,shoulder+1,9);capsule(shoulder+1,shoulder+2,7);
    ellipse(q[shoulder+2][0],q[shoulder+2][1]+2,4,6,q[shoulder+2][2]);
  }
  const sides:('right'|'left')[]=['right','left'];
  sides.sort((a,b)=>{
    const index=(s:'right'|'left')=>s==='right'?8:11;
    return q[index(a)][2]-q[index(b)][2];
  });
  limb(sides[0]);
  const sR=q[2],sL=q[5],hR=q[8],hL=q[11];
  const shoulderL=Math.min(sR[0],sL[0]),shoulderR=Math.max(sR[0],sL[0]);
  const hipL=Math.min(hR[0],hL[0]),hipR=Math.max(hR[0],hL[0]);
  const shoulderY=(sR[1]+sL[1])/2,hipY=(hR[1]+hL[1])/2;
  const center=(shoulderL+shoulderR)/2,waistY=shoulderY+(hipY-shoulderY)*.69;
  ctx.beginPath();
  ctx.moveTo(shoulderL-5,shoulderY-3);
  ctx.quadraticCurveTo(center,shoulderY-10,shoulderR+5,shoulderY-3);
  ctx.bezierCurveTo(shoulderR+profile.chestWidth+2,shoulderY+20,
    center+profile.chestWidth-2,waistY-9,center+profile.chestWidth-5,waistY);
  ctx.quadraticCurveTo(hipR+profile.hipWidth+1,hipY-8,hipR+profile.hipWidth,hipY+2);
  ctx.quadraticCurveTo((hR[0]+hL[0])/2,hipY+8,hipL-profile.hipWidth,hipY+2);
  ctx.quadraticCurveTo(hipL-profile.hipWidth-1,hipY-8,center-profile.chestWidth+5,waistY);
  ctx.bezierCurveTo(center-profile.chestWidth+2,waistY-9,
    shoulderL-profile.chestWidth-2,shoulderY+20,shoulderL-5,shoulderY-3);
  ctx.closePath();
  const torsoZ=(sR[2]+sL[2]+hR[2]+hL[2])/4;
  ctx.fillStyle=fill(torsoZ,5);ctx.fill();ctx.lineWidth=1.5;ctx.strokeStyle=stroke(torsoZ);ctx.stroke();
  capsule(1,0,10,8);
  const neckEndY=(sR[1]+sL[1])/2+2;
  ctx.beginPath();ctx.moveTo(q[1][0],q[1][1]);ctx.lineTo((sR[0]+sL[0])/2,neckEndY);
  ctx.lineCap='round';ctx.lineWidth=11;ctx.strokeStyle=fill(torsoZ,8);ctx.stroke();
  limb(sides[1]);
  const head=q[0];
  ellipse(head[0],head[1]-11,profile.hairWidth,27,head[2],1);
  ellipse(head[0],head[1]-7,profile.headWidth,22,head[2],14);
  if(line){
    // Landmarks for comparing head, hair, collar, chest, belt, shoes and folds.
    ctx.strokeStyle=ink;ctx.lineWidth=1.2;
    ctx.beginPath();ctx.ellipse(head[0],head[1]-14,profile.hairWidth,18,Math.PI,0,Math.PI);ctx.stroke();
    ctx.beginPath();ctx.moveTo(q[1][0]-7,q[1][1]-3);ctx.lineTo(q[1][0]+7,q[1][1]-3);
    ctx.moveTo(hR[0]-6,hR[1]-1);ctx.lineTo(hL[0]+6,hL[1]-1);ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(head[0]-7,head[1]-4,5,3,0,0,Math.PI*2);
    ctx.ellipse(head[0]+7,head[1]-4,5,3,0,0,Math.PI*2);ctx.stroke();
    ctx.beginPath();ctx.moveTo(head[0]-2,head[1]+7);ctx.lineTo(head[0]+2,head[1]+7);ctx.stroke();
  }
}
