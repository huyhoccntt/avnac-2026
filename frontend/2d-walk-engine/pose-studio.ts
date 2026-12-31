import { jointOrder, type Guide, type Point } from './controlnet-data';
import defaultWalk from './walk-3d.json';
import { drawFigureMap, defaultFigureProfile, type FigureProfile } from './pose-figure';

export type Vec3 = [number, number, number];
export type View = 'front' | 'three-quarter' | 'side';
export type Pose = Vec3[];
export const views: Record<View, number> = { front: 0, 'three-quarter': 45, side: 90 };
export const bones = [[1,2],[1,5],[2,3],[3,4],[5,6],[6,7],[1,8],[8,9],[9,10],[1,11],[11,12],[12,13],[1,0],[0,14],[14,16],[0,15],[15,17]];
const phaseNames = ['contact-right','down-right','passing-right','up-right','contact-left','down-left','passing-left','up-left'];

// Coordinates are anatomical right/left, downward Y and forward Z.
export function walkPoses(): Pose[] {
  return structuredClone(defaultWalk) as Pose[];
}

export function parseWalkPoses(value: unknown): Pose[] {
  if (!Array.isArray(value) || value.length !== 8 || !value.every(p =>
    Array.isArray(p) && p.length === 18 && p.every(v =>
      Array.isArray(v) && v.length === 3 && v.every(n =>
        typeof n === 'number' && Number.isFinite(n) && Math.abs(n) <= 256)))) {
    throw Error('Cần 8 khung, mỗi khung 18 khớp 3D hợp lệ.');
  }
  return structuredClone(value) as Pose[];
}
export function project(p: Vec3, view: View): [number,number,number] {
  const a = views[view] * Math.PI / 180;
  return [128 + p[0]*Math.cos(a) + p[2]*Math.sin(a), p[1], p[2]*Math.cos(a)-p[0]*Math.sin(a)];
}
export function projectFrame(p: Pose, view: View) {
  const q = p.map(v => project(v, view));
  const shift = 240 - Math.max(q[10][1], q[13][1]);
  return q.map(([x,y,z]) => [x,y+shift,z] as Vec3);
}
export function toGuide(poses: Pose[], view: View): Guide {
  return { schema:'anva.pose-guide.v1', cellSize:256, renderSize:512, baselineY:246,
    facing:'right', description:'Anva articulated pose projection: '+view, jointOrder:[...jointOrder],
    frames:poses.map((p,i) => {
      const projected=projectFrame(p,view);
      const point=([x,y]:number[]):Point=>[Math.max(0,Math.min(255,Math.round(x))),Math.max(0,Math.min(255,Math.round(y)))];
      const foot=(index:number)=>{
        const [x,y]=p[index];
        const heel=project([x,y+3,p[index][2]-3],view);
        const toe=project([x,y+5,p[index][2]+12],view);
        const shift=projected[index][1]-p[index][1];
        return {heel:point([heel[0],heel[1]+shift]),toe:point([toe[0],toe[1]+shift])};
      };
      return {phase:phaseNames[i%8],support:i<4?'right':'left',swing:i<4?'left':'right',
      feet:{right:foot(10),left:foot(13)}, joints:projected.map(([x,y]) => [
      Math.max(0,Math.min(255,Math.round(x))), Math.max(0,Math.min(255,Math.round(y)))
    ] as Point) };}) };
}
export type MapKind = 'openpose' | 'depth' | 'lineart';
export function drawMap(ctx: CanvasRenderingContext2D, pose: Pose, view: View, kind: MapKind, size = 512, profile:FigureProfile=defaultFigureProfile) {
  const q = projectFrame(pose, view);
  ctx.canvas.width = ctx.canvas.height = size;
  ctx.scale(size/256,size/256);
  ctx.fillStyle = kind === 'lineart' ? 'white' : 'black'; ctx.fillRect(0,0,256,256);
  if(kind!=='openpose'){drawFigureMap(ctx,q,kind,profile);return;}
  const colors = ['#ff0000','#ff5500','#ffaa00','#ffff00','#aaff00','#55ff00','#00ff00','#00ff55','#00ffaa','#00ffff','#00aaff','#0055ff','#0000ff','#5500ff','#aa00ff','#ff00ff','#ff00aa','#ff0055'];
  const order = bones.map(([a,b],i) => ({a,b,i,z:(q[a][2]+q[b][2])/2})).sort((a,b)=>a.z-b.z);
  for (const {a,b,i} of order) {
    ctx.lineCap='round'; ctx.lineWidth=3;ctx.strokeStyle=colors[i];
    ctx.beginPath(); ctx.moveTo(q[a][0],q[a][1]); ctx.lineTo(q[b][0],q[b][1]); ctx.stroke();
  }
  q.forEach(([x,y],i)=>{ctx.fillStyle=colors[i];ctx.beginPath();ctx.arc(x,y,2.5,0,Math.PI*2);ctx.fill();});
}
