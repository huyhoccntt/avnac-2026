import { useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { jointOrder } from './controlnet-data';
import { drawMap, parseWalkPoses, toGuide, views, walkPoses, type MapKind, type Pose, type View } from './pose-studio';
import { zipStore } from './zip-store';
import { reviewPoses, reviewRenderedMaps } from './pose-review';
import { defaultFigureProfile, type FigureProfile } from './pose-figure';
import './controlnet-editor.css';

const labels: Record<View,string> = { front:'Chính diện', 'three-quarter':'Góc 3/4', side:'Góc nghiêng' };
const phases = ['Tiếp đất phải','Nhận lực phải','Đi qua phải','Đẩy phải','Tiếp đất trái','Nhận lực trái','Đi qua trái','Đẩy trái'];
function download(blob: Blob, name: string) {
  const url=URL.createObjectURL(blob), a=document.createElement('a');
  a.href=url; a.download=name; a.click(); setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function App() {
  const [poses,setPoses]=useState<Pose[]>(walkPoses), [view,setView]=useState<View>('three-quarter');
  const [kind,setKind]=useState<MapKind>('openpose'), [frame,setFrame]=useState(0);
  const [playing,setPlaying]=useState(()=>!matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [joint,setJoint]=useState(10), [notice,setNotice]=useState('');
  const canvas=useRef<HTMLCanvasElement>(null);
  const previews=useRef<(HTMLCanvasElement|null)[]>([]);
  const [reference,setReference]=useState('');
  const [profile,setProfile]=useState<FigureProfile>({...defaultFigureProfile});
  const findings=useMemo(()=>[...reviewPoses(poses,view),...reviewRenderedMaps(poses,view,profile)],[poses,view,profile]);
  const errors=findings.filter(f=>f.level==='error');
  useEffect(()=>{const ctx=canvas.current?.getContext('2d');if(ctx)drawMap(ctx,poses[frame],view,kind,512,profile);},[poses,frame,view,kind,profile]);
  useEffect(()=>{(['openpose','depth','lineart'] as const).forEach((type,i)=>{
    const ctx=previews.current[i]?.getContext('2d');if(ctx)drawMap(ctx,poses[frame],view,type,256,profile);
  });},[poses,frame,view,profile]);
  useEffect(()=>()=>{if(reference)URL.revokeObjectURL(reference)},[reference]);
  useEffect(()=>{if(!playing)return;const t=setInterval(()=>setFrame(f=>(f+1)%8),100);return()=>clearInterval(t)},[playing]);
  function edit(axis:number, value:number) {
    setPlaying(false);
    setPoses(old=>{const next=structuredClone(old);next[frame][joint][axis]=value;return next});
  }
  function exportJSON() {
    download(new Blob([JSON.stringify(toGuide(poses,view),null,2)],{type:'application/json'}),`pose-${view}.json`);
  }
  function export3D() {
    download(new Blob([JSON.stringify({poses,profile},null,2)],{type:'application/json'}),`walk-3d-${view}.json`);
  }
  async function import3D(file: File) {
    try {
      if(file.size>100_000) throw Error('Tệp khớp quá lớn.');
      const raw:unknown=JSON.parse(await file.text());
      const obj=raw&&typeof raw==='object'&&!Array.isArray(raw)?raw as {poses?:unknown;profile?:unknown}:undefined;
      const next=parseWalkPoses(obj?.poses??raw);
      const nextProfile=obj?.profile as Partial<FigureProfile>|undefined;
      if(nextProfile && Object.keys(defaultFigureProfile).some(key=>{
        const n=nextProfile[key as keyof FigureProfile];return typeof n!=='number'||!Number.isFinite(n)||n<0||n>64;
      }))throw Error('Dáng nhân vật không hợp lệ.');
      if(!window.confirm('Thay toàn bộ tư thế đang chỉnh bằng tệp này?')) return;
      setPoses(next);setFrame(0);setPlaying(false);setNotice('Đã mở khớp 3D.');
      if(nextProfile)setProfile({...defaultFigureProfile,...nextProfile});
    } catch(e) {setNotice(e instanceof Error?e.message:'Không mở được tệp.');}
  }
  function exportMaps() {
    if(errors.length){setNotice(`Còn ${errors.length} lỗi tư thế. Kiểm tra ba bản đồ trước khi xuất.`);return;}
    const sheet=document.createElement('canvas');sheet.width=4096;sheet.height=512;
    const out=sheet.getContext('2d')!, tile=document.createElement('canvas'), ctx=tile.getContext('2d')!;
    poses.forEach((p,i)=>{drawMap(ctx,p,view,kind,512,profile);out.drawImage(tile,i*512,0)});
    sheet.toBlob(b=>{if(b)download(b,`${view}-${kind}-8.png`)},'image/png');
  }
  async function exportBundle() {
    try {
      if(errors.length)throw Error(`Còn ${errors.length} lỗi tư thế. Kiểm tra ba bản đồ trước khi xuất.`);
      if(!reference)throw Error('Mở ảnh nhân vật để đối chiếu trước khi xuất gói tạo ảnh.');
      const files: {name:string;data:Uint8Array}[]=[];
      const tile=document.createElement('canvas'), ctx=tile.getContext('2d')!;
      for(let i=0;i<8;i++) for(const type of ['openpose','depth','lineart'] as const) {
        drawMap(ctx,poses[i],view,type,512,profile);
        const blob=await new Promise<Blob>((resolve,reject)=>tile.toBlob(b=>b?resolve(b):reject(Error('Không xuất được ảnh')), 'image/png'));
        files.push({name:`frame-${i+1}/${type}.png`,data:new Uint8Array(await blob.arrayBuffer())});
      }
      const manifest={view,profile,controlTypes:{openpose:0,depth:1,lineart:3},
        preflight:{poseAndMaps:'passed',referenceLoaded:true},
        note:'Depth and lineart are approximate full-body volumes; inspect character details against the reference.',
        guide:toGuide(poses,view)};
      files.push({name:'manifest.json',data:new TextEncoder().encode(JSON.stringify(manifest,null,2))});
      download(new Blob([zipStore(files)],{type:'application/zip'}),`control-${view}.zip`);
    } catch(e) {setNotice(e instanceof Error?e.message:'Xuất thất bại');}
  }
  const point=poses[frame][joint];
  return <>
    <header className="editor-header"><span className="brand">Anva World</span><span className="slash">//</span><strong>Pose Studio</strong>{location.protocol !== 'file:' && <a className="back" href="./">← Xem sprite</a>}</header>
    <main className="editor-main">
      <div className="toolbar"><div className="group">
        {(Object.keys(views) as View[]).map(v=><button key={v} aria-pressed={view===v} onClick={()=>setView(v)}>{labels[v]}</button>)}
      </div><div className="group"><label className="file-pose">Mở khớp 3D<input type="file" accept=".json,application/json" onChange={e=>{const f=e.target.files?.[0];if(f)void import3D(f);e.target.value='';}}/></label><button onClick={export3D}>Xuất khớp 3D</button><button onClick={exportJSON}>Xuất khớp 2D</button><button onClick={exportMaps}>Xuất 8 bản đồ</button><button className="primary" onClick={()=>void exportBundle()}>Xuất gói đa lớp ZIP</button></div></div>
      <div className="editor-layout">
        <div className="view"><div className="view-top"><b>0{frame+1} / 08</b><span>{phases[frame]}</span></div>
          <div className="canvas-wrap"><canvas ref={canvas} width={512} height={512} style={{height:'100%',maxWidth:'100%',objectFit:'contain'}}/></div>
          <div className="playbar"><button onClick={()=>{setPlaying(false);setFrame(f=>(f+7)%8)}}>◀</button><button onClick={()=>setPlaying(p=>!p)}>{playing?'Tạm dừng':'Phát'}</button><button onClick={()=>{setPlaying(false);setFrame(f=>(f+1)%8)}}>▶</button></div>
          <div className="timeline">{poses.map((_,i)=><button key={i} aria-pressed={i===frame} onClick={()=>{setPlaying(false);setFrame(i)}}>0{i+1}</button>)}</div>
        </div>
        <aside className="panel"><h2>Lớp điều khiển</h2>
          <label>Bản đồ<select value={kind} onChange={e=>setKind(e.target.value as MapKind)}>
            <option value="openpose">OpenPose</option><option value="depth">Độ sâu</option><option value="lineart">Đường nét</option>
          </select></label>
          <p>Ba bản đồ dùng cùng khớp 3D. Độ sâu và đường nét bao cả thân, đầu, tay và giày theo hình khối ước lượng. Đối chiếu tóc, mặt, trang phục và phụ kiện với ảnh gốc.</p>
          <label className="reference-picker">Ảnh nhân vật<input type="file" accept="image/*" onChange={e=>{const file=e.target.files?.[0];if(file)setReference(URL.createObjectURL(file));e.target.value='';}}/></label>
          {reference&&<img className="reference-image" src={reference} alt="Ảnh gốc để đối chiếu đường nét" />}
          <div className="map-review">{(['openpose','depth','lineart'] as const).map((type,i)=>
            <figure key={type}><canvas ref={node=>{previews.current[i]=node}} width={256} height={256}/><figcaption>{type==='openpose'?'Khớp':type==='depth'?'Độ sâu':'Đường nét'}</figcaption></figure>)}</div>
          <h2>Dáng nhân vật</h2>
          {([['headWidth','Mặt',14,26],['hairWidth','Tóc',16,32],['chestWidth','Thân trên',4,18],['hipWidth','Hông',4,16],['legWidth','Chân',10,24]] as const).map(([key,title,min,max])=>
            <label key={key}>{title} · {profile[key]}<input type="range" min={min} max={max} value={profile[key]}
              onChange={e=>setProfile(old=>({...old,[key]:+e.target.value}))}/></label>)}
          <h2>Kiểm tra 8 khung</h2>
          <p role="status">{errors.length? `${errors.length} lỗi cần sửa trước khi xuất ảnh điều khiển`:'Khớp, độ sâu và đường nét qua kiểm tra tự động'}</p>
          <div className="pose-findings">{findings.length?findings.map((f,i)=><button key={i} className={f.level} onClick={()=>{setFrame(f.frame-1);setPlaying(false)}}>{String(f.frame).padStart(2,'0')} · {f.message}</button>):<span>8 khung đạt kiểm tra bản đồ</span>}</div>
          <h2>Chỉnh khớp</h2><label>Khớp<select value={joint} onChange={e=>{setPlaying(false);setJoint(+e.target.value)}}>{jointOrder.map((n,i)=><option key={n} value={i}>{n}</option>)}</select></label>
          {['Ngang','Dọc','Trước / sau'].map((n,i)=><label key={n}>{n} · {point[i].toFixed(1)}<input type="range" min={i===1?0:-128} max={i===1?245:128} step=".5" value={point[i]} onChange={e=>edit(i,+e.target.value)}/></label>)}
          <button onClick={()=>{if(window.confirm('Khôi phục toàn bộ khung về mẫu mới?')){setPoses(walkPoses());setPlaying(false);setFrame(0);setNotice('Đã khôi phục mẫu.')}}}>Khôi phục mẫu</button>
          {notice&&<p role="status">{notice}</p>}
        </aside>
      </div>
    </main>
  </>;
}
createRoot(document.getElementById('root')!).render(<App/>);
