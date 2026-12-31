import { drawMap, projectFrame, type Pose, type View } from './pose-studio';
import { defaultFigureProfile, type FigureProfile } from './pose-figure';

export type PoseFinding = { frame: number; level: 'error' | 'warning'; message: string };
export function reviewPoses(poses: Pose[], view: View): PoseFinding[] {
  const findings: PoseFinding[]=[];
  if(poses.length!==8) return [{frame:0,level:'error',message:'Cần đủ 8 khung.'}];
  const add=(i:number,level:PoseFinding['level'],message:string)=>findings.push({frame:i+1,level,message});
  const pairs=[[2,3],[3,4],[5,6],[6,7],[8,9],[9,10],[11,12],[12,13]] as const;
  const dist=(a:number[],b:number[])=>Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]);
  const median=(values:number[])=>values.sort((a,b)=>a-b)[Math.floor(values.length/2)];
  for(const [a,b] of pairs){
    const typical=median(poses.map(p=>dist(p[a],p[b])));
    poses.forEach((p,i)=>{
      const length=dist(p[a],p[b]);
      if(length<typical*.88||length>typical*1.12)add(i,'error',`Chi ${a}–${b} đổi chiều dài quá 12%.`);
    });
  }
  for(let i=0;i<8;i++){
    const p=poses[i],q=projectFrame(p,view);
    const outline=[q[0][0]-19,q[0][0]+19,q[0][1]-25,
      q[4][0]-7,q[4][0]+7,q[7][0]-7,q[7][0]+7,
      q[10][0]-9,q[10][0]+17,q[13][0]-9,q[13][0]+17];
    if(outline.some((v,j)=>j===2?v<4:v<4||v>252)) add(i,'error','Đầu, tay hoặc giày chạm mép ô.');
    const support=i<4?10:13,swing=i<4?13:10;
    if(i===0||i===4){
      if(p[support][2]<=p[swing][2]+8)add(i,'error','Chân tiếp đất chưa dẫn trước chân sau.');
      if(p[support===10?4:7][2]>=p[support===10?7:4][2])add(i,'warning','Tay cùng bên chân dẫn đang đưa ra trước.');
    }
    if(Math.abs(p[2][1]-p[5][1])>9 || Math.abs(p[8][1]-p[11][1])>9)
      add(i,'warning','Vai hoặc hông hai bên lệch cao quá mức.');
    if(i===3||i===7){
      const next=poses[(i+1)%8],nextLead=i===3?13:10;
      if(p[nextLead][2]>=next[nextLead][2])add(i,'error','Chân vung không tiến tới khung tiếp đất kế.');
    }
  }
  return findings;
}

export function reviewRenderedMaps(poses:Pose[],view:View,profile:FigureProfile=defaultFigureProfile):PoseFinding[]{
  const findings:PoseFinding[]=[];
  const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d',{willReadFrequently:true});
  if(!ctx)return [{frame:0,level:'error',message:'Không đọc được bản đồ ảnh.'}];
  for(let frame=0;frame<poses.length;frame++){
    drawMap(ctx,poses[frame],view,'depth',256,profile);
    const depth=ctx.getImageData(0,0,256,256).data;
    drawMap(ctx,poses[frame],view,'lineart',256,profile);
    const lines=ctx.getImageData(0,0,256,256).data;
    const on=(x:number,y:number)=>depth[(y*256+x)*4]>35;
    let left=256,right=-1,top=256,bottom=-1,area=0,edge=0,covered=0;
    for(let y=1;y<255;y++)for(let x=1;x<255;x++){
      if(!on(x,y))continue;
      area++;left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);
      if(on(x-1,y)&&on(x+1,y)&&on(x,y-1)&&on(x,y+1))continue;
      edge++;
      let ink=false;
      for(let dy=-2;dy<=2&&!ink;dy++)for(let dx=-2;dx<=2;dx++)
        if(lines[((y+dy)*256+x+dx)*4]<125){ink=true;break;}
      if(ink)covered++;
    }
    if(area<1000||right<left)findings.push({frame:frame+1,level:'error',message:'Khối cơ thể ở bản đồ độ sâu bị thiếu.'});
    if(left<=3||right>=252||top<=3||bottom>=252)findings.push({frame:frame+1,level:'error',message:'Đường bao cơ thể chạm mép ô.'});
    if(edge>0&&covered/edge<.5)findings.push({frame:frame+1,level:'error',message:'Đường nét không khớp đường bao độ sâu.'});
    const seen=new Uint8Array(256*256),queue=new Int32Array(256*256);
    let parts=0;
    for(let y=1;y<255;y++)for(let x=1;x<255;x++){
      const start=y*256+x;
      if(seen[start]||!on(x,y))continue;
      let front=0,back=0;seen[start]=1;queue[back++]=start;
      while(front<back){
        const n=queue[front++],px=n%256,py=Math.floor(n/256);
        for(const next of [n-1,n+1,n-256,n+256]){
          const nx=next%256,ny=Math.floor(next/256);
          if(Math.abs(nx-px)+Math.abs(ny-py)!==1||nx<1||nx>254||ny<1||ny>254||seen[next]||!on(nx,ny))continue;
          seen[next]=1;queue[back++]=next;
        }
      }
      if(back>30)parts++;
    }
    if(parts>1)findings.push({frame:frame+1,level:'error',message:'Khối đầu, thân hoặc chân bị tách rời.'});
  }
  return findings;
}
