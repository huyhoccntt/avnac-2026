import { mkdir, writeFile } from 'node:fs/promises';
import sharp from 'sharp';
import { projectFrame, project, walkPoses, type Pose } from '../2d-walk-engine/pose-studio';

// A colored mannequin makes anatomical sides visible even when joints overlap.
function mannequin(p: Pose) {
  const q=projectFrame(p,'three-quarter');
  const segment=(a:number,b:number,width:number,color:string)=>
    `<path d="M${q[a][0]} ${q[a][1]} L${q[b][0]} ${q[b][1]}" stroke="${color}" stroke-width="${width}" stroke-linecap="round"/>`;
  const foot=(i:number,color:string)=>{
    const [x,y,z]=p[i], base=q[i][1]-y;
    const end=project([x,y+4,z+13],'three-quarter');
    return `<path d="M${q[i][0]-2} ${q[i][1]+3} L${end[0]} ${end[1]+base}" stroke="${color}" stroke-width="8" stroke-linecap="round"/>`;
  };
  const limbs=(right:boolean)=>{
    const hip=right?8:11, shoulder=right?2:5, c=right?'#f49b64':'#48c9dd';
    return segment(hip,hip+1,15,c)+segment(hip+1,hip+2,11,c)+foot(hip+2,c)
      +segment(shoulder,shoulder+1,10,c)+segment(shoulder+1,shoulder+2,8,c);
  };
  const torso=`<polygon points="${[2,5,11,8].map(i=>q[i][0]+','+q[i][1]).join(' ')}" fill="#aab9cc"/>`
    +`<ellipse cx="${q[0][0]}" cy="${q[0][1]-4}" rx="14" ry="19" fill="#c6d3e5"/>`;
  return `<path d="M65 246 H195" stroke="#75879b" stroke-width="1"/>`+limbs(false)+torso+limbs(true);
}
const poses=walkPoses(), dir='public/pose-studio';
await mkdir(dir,{recursive:true});
for(let i=0;i<8;i++){
  const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="768" height="768" viewBox="32 0 192 256"><rect x="32" width="192" height="256" fill="#142130"/>${mannequin(poses[i])}</svg>`;
  await writeFile(`${dir}/mannequin-frame-${i+1}.png`,await sharp(Buffer.from(svg)).png().toBuffer());
}
for(let half=0;half<2;half++){
  const cells=poses.slice(half*4,half*4+4).map((p,i)=>
    `<g transform="translate(${(i%2)*256} ${Math.floor(i/2)*286})">${mannequin(p)}<text x="12" y="268" fill="#f4f6fa" font-size="12">Frame ${half*4+i+1}</text></g>`).join('');
  const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1144" viewBox="0 0 512 572"><rect width="100%" height="100%" fill="#142130"/>${cells}</svg>`;
  await writeFile(`${dir}/mannequin-${half+1}.png`,await sharp(Buffer.from(svg)).png().toBuffer());
}
