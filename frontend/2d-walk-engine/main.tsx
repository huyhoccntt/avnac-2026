import { AnvaLogo } from '../src/components/AnvaLogo';
import { Upload, RotateCcw, StepBack, StepForward, Play, Pause, FlipHorizontal2, Moon, Sun, TriangleAlert, Gauge, ZoomIn } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { CHIBI_ROSTER } from '../src/data/chibiRoster';
import { WalkSprite, walkDurationSeconds } from '../src/components/WalkSprite';
import { measure, heightLimit, groundLimit } from './measure';
import phases from './phases.json';
import { walkPoses, toGuide } from './pose-studio';
import '../src/index.css';
import './studio.css';

const actors = CHIBI_ROSTER.filter(c => c.walkSpriteSheet);
const side = (s: string) => s === 'left' ? 'trái' : 'phải';
const signed = (n: number) => n > 0 ? '+' + n : String(n);
const motion = matchMedia('(prefers-reduced-motion: reduce)');
const requested = new URLSearchParams(location.search).get('id');
const sharedPhases = toGuide(walkPoses(), 'three-quarter').frames;

async function inspect(src: string) {
  const image = new Image();
  image.src = src;
  await image.decode();
  const cell = image.naturalHeight;
  const count = image.naturalWidth / cell;
  if (![8, 16].includes(count) || ![256, 512, 1024].includes(cell)) throw Error('Cần sheet 8 hoặc 16 ô vuông.');
  const canvas = document.createElement('canvas');
  canvas.width = image.naturalWidth;
  canvas.height = cell;
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(image, 0, 0);
  return measure(ctx.getImageData(0, 0, canvas.width, cell).data, count, cell);
}

function Studio() {
  const [id, select] = useState(actors.find(c => c.id === requested)?.id ?? actors[0].id);
  const actor = actors.find(c => c.id === id)!;
  const [file, setFile] = useState('');
  const src = file || actor.walkSpriteSheet!;
  const [rows, setRows] = useState<ReturnType<typeof measure>>([]);
  const [error, fail] = useState('');
  const [playing, play] = useState(!motion.matches);
  const [flip, mirror] = useState(false);
  const [dark, shade] = useState(false);
  const [zoom, resize] = useState(3);
  const [speed, rate] = useState(1);
  const [frame, show] = useState(0);
  const stage = useRef<HTMLDivElement>(null);
  const duration = walkDurationSeconds(actor) / speed;
  const count = rows.length || actor.walkFrameCount || 8;
  const phase = phases[Math.min(7, Math.floor(frame * 8 / count))];
  const warnings = rows.filter(r => r.warning).length;
  function seek(i: number) {
    play(false);
    show((i + count) % count);
  }
  useEffect(() => () => { if (file) URL.revokeObjectURL(file); }, [file]);
  useEffect(() => {
    let active = true;
    fail('');
    setRows([]);
    show(0);
    inspect(src).then(result => { if (active) setRows(result); })
      .catch(e => { if (active) fail('Không đọc được sheet. ' + e.message); });
    return () => { active = false; };
  }, [src]);
  useEffect(() => {
    const stop = () => { if (motion.matches) play(false); };
    motion.addEventListener('change', stop);
    return () => motion.removeEventListener('change', stop);
  }, []);
  useEffect(() => {
    if (!playing || !rows.length) return;
    const element = stage.current!.querySelector('.walk-sprite-eight')!;
    const animation = element.getAnimations()[0];
    if (!animation) { play(false); return; }
    // Drive the counter from the actual CSS animation, never a second clock.
    animation.currentTime = frame * duration * 1000 / count;
    let raf = 0;
    function sample() {
      const progress = animation.effect?.getComputedTiming().progress ?? 0;
      show(Math.min(count - 1, Math.floor(progress * count)));
      raf = requestAnimationFrame(sample);
    }
    sample();
    return () => cancelAnimationFrame(raf);
    // Frame is sampled only when starting or changing speed.
  }, [playing, duration, rows]);

  const toggle = playing ? 'Tạm dừng' : 'Phát';
  const theme = dark ? 'Nền sáng' : 'Nền tối';
  return <>
    <header>
      <AnvaLogo size="sm"/><h1>Anva World</h1><b>//</b><strong>2d-walk-engine</strong>
      <a className="controlnet-link" href="./pose-studio.html">Pose Studio</a>
      <select aria-label="Nhân vật" value={id} onChange={e => {
        setFile(''); select(e.target.value);
        history.replaceState(null, '', '?id=' + encodeURIComponent(e.target.value));
      }}>{actors.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
      <label className="upload" title="Mở WebP"><Upload/><input aria-label="Mở WebP" type="file" accept="image/webp" onChange={e => {
        const f = e.target.files?.[0];
        if (f) setFile(URL.createObjectURL(f));
        e.target.value = '';
      }}/></label>
      {file && <button title="Về sheet gốc" aria-label="Về sheet gốc" onClick={() => setFile('')}><RotateCcw/></button>}
    </header>
    {error && <p role="alert">{error}</p>}
    {!!rows.length && <section className={dark ? 'night' : ''}>
      <div className="status font-mono-tech">
        <strong>{String(frame+1).padStart(2,'0')} / {count}</strong>
        <span title={'Chân vung ' + side(phase.swing)}>{phase.phase.split('-')[0]} · Trụ {side(phase.support)}</span>
        <span>{rows[frame].height} px</span>
        <span>{Math.round(duration*1000/count)} ms</span>
        {!!warnings && <button className="warning" title={`Cao lệch trên ${heightLimit}px hoặc đáy trên ${groundLimit}px`}
          aria-label="Xem cặp lệch" onClick={() => seek(rows.findIndex(r => r.warning))}><TriangleAlert/>{warnings}</button>}
      </div>
      <div ref={stage} className="stage">
        <WalkSprite src={src} size={112 * zoom} flipX={flip} duration={duration} frameCount={count}
          aria-label={actor.name} style={{ scale: actor.displayScale ?? 1, transformOrigin: 'center bottom',
            ...(!playing && {animation: 'none', backgroundPosition: (frame * 100 / (count-1)) + '% 0%'}) }} />
      </div>
      <nav>
        <button aria-label="Khung trước" title="Khung trước" onClick={() => seek(frame-1)}><StepBack/></button>
        <button className="play" title={motion.matches ? 'Đang giảm chuyển động' : toggle} aria-label={toggle} disabled={motion.matches} onClick={() => play(!playing)}>{playing ? <Pause/> : <Play/>}</button>
        <button aria-label="Khung sau" title="Khung sau" onClick={() => seek(frame+1)}><StepForward/></button>
        <label title="Tốc độ"><Gauge/><select aria-label="Tốc độ" value={speed} onChange={e => rate(+e.target.value)}>
          <option value={1}>1×</option><option value={.5}>½×</option><option value={.25}>¼×</option>
        </select></label>
        <label title="Thu phóng"><ZoomIn/><select aria-label="Thu phóng" value={zoom} onChange={e => resize(+e.target.value)}>
          {[1,2,3,4].map(z => <option key={z} value={z}>{z}×</option>)}
        </select></label>
        <button aria-label="Lật hướng" title="Lật hướng" aria-pressed={flip} onClick={() => mirror(!flip)}><FlipHorizontal2/></button>
        <button title={theme} aria-label={theme} onClick={() => shade(!dark)}>{dark ? <Sun/> : <Moon/>}</button>
      </nav>
      <div className="strip">{rows.map((r,i) =>
        <button key={i} aria-current={i === frame} onClick={() => seek(i)}
          title={`${i+1} → ${(i+1)%count+1} · ${r.height}px · Cao ${signed(r.delta)}px · Đáy ${signed(r.ground)}px`}
          aria-label={'Khung '+(i+1)} className={r.warning ? 'warn' : ''}>
          <span className="thumb" style={{backgroundImage:'url("'+src+'")',backgroundSize:count*100+'% 100%',backgroundPosition:(i*100/(count-1))+'% 0%',transform:flip?'scaleX(-1)':undefined}}/>
          <b>{String(i+1).padStart(2,'0')}</b>{r.warning && <TriangleAlert/>}
        </button>)}</div>
    </section>}
  </>;
}
createRoot(document.getElementById('root')!).render(<Studio/>);
