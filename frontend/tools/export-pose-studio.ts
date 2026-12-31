import { mkdir, writeFile } from 'node:fs/promises';
import sharp from 'sharp';
import { bones, projectFrame, toGuide, walkPoses, type Pose } from '../2d-walk-engine/pose-studio';

const poses=walkPoses();
const dir='public/pose-studio';
await mkdir(dir,{recursive:true});
await writeFile('2d-walk-engine/pose-studio-default.json',JSON.stringify(toGuide(poses,'three-quarter'),null,2)+'\n');
function drawing(p:Pose) {
  const q=projectFrame(p,'three-quarter');
  const lines=bones.map(([a,b],i)=>({a,b,i,z:(q[a][2]+q[b][2])/2})).sort((a,b)=>a.z-b.z)
    .map(({a,b,i})=>`<line x1="${q[a][0]}" y1="${q[a][1]}" x2="${q[b][0]}" y2="${q[b][1]}" stroke="${i>=6&&i<=8||i>=12&&i<=13?'#ef8b54':i>=9&&i<=11||i>=3&&i<=4?'#39c6da':'#b8c7dc'}" stroke-width="${i===0?5:4}" stroke-linecap="round"/>`).join('');
  return `<path d="M40 246 H216" stroke="#66778f" stroke-width="1"/><circle cx="${q[0][0]}" cy="${q[0][1]-4}" r="17" fill="#b8c7dc"/>${lines}`;
}
const tile=(p:Pose,i:number)=>`<g transform="translate(${(i%4)*256} ${Math.floor(i/4)*286})">${drawing(p)}<text x="14" y="272" fill="#c7d5e9" font-size="12">Khung 0${i+1}</text></g>`;
const svg=(w:number,h:number,body:string)=>`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}"><rect width="100%" height="100%" fill="#142130"/>${body}</svg>`;
const board=svg(1024,572,poses.map(tile).join(''));
await writeFile(dir+'/three-quarter-frames.svg',board);
await sharp(Buffer.from(board)).png().toFile(dir+'/three-quarter-frames.png');
const animation=`<style>${poses.map((_,i)=>`.f${i}{animation: f${i} 0.8s step-end infinite}@keyframes f${i}{0%,100%{opacity:${i===0?1:0}}${Array.from({length:7},(_,j)=>`${(j+1)*12.5}%{opacity:${i===j+1?1:0}}`).join('')}}`).join('')}@media(prefers-reduced-motion:reduce){g.frame{animation:none;opacity:0}g.f0{opacity:1}}</style>`;
await writeFile(dir+'/three-quarter-motion.svg',svg(256,256,animation+poses.map((p,i)=>`<g class="frame f${i}" opacity="${i===0?1:0}">${drawing(p)}</g>`).join('')));
console.log('Exported 3/4 pose preview and default guide.');
