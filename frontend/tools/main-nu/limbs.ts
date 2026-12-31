import { angle, type Motion, type Foot, type Point } from './motion';
import { at, gem, gold, ink, line, navyInk, oval, path, url } from './paint';
import type { ShoeArtwork } from './source';

// Local axes along a bone. Each limb is one closed contour, including the
// inside of the bent joint. There are no separate cut edges at the knee or elbow.
function segment(a: Point, b: Point) {
  const dx=b[0]-a[0], dy=b[1]-a[1], len=Math.hypot(dx,dy);
  return (t: number, side: number) =>
    [a[0]+dx*t+dy/len*side,a[1]+dy*t-dx/len*side].join(' ');
}

function shoe({heel,toe}: Foot, near: boolean, image: ShoeArtwork) {
  // Use the approved side view directly. Its curved vamp and separate block
  // heel must remain visible at every phase of the walk.
  const rotation = angle(heel,toe);
  const rad = rotation * Math.PI / 180;
  const bottom = image.pixels.reduce((max, [x,y]) => Math.max(max, x*Math.sin(rad)+y*Math.cos(rad)), -Infinity);
  const y = Math.max(heel[1], toe[1]) - bottom;
  return at(heel[0], y,
    `<image x="-2.145" y="-20.28" width="21.84" height="21.06" href="data:image/png;base64,${image.data}"/>` +
    (near ?
      path('M2.1 -18.5 Q-.8 -22.3 -2 -20 Q-2.4 -17.9 1.5 -18Z',gold,ink,.55) +
      path('M2 -18.7 Q3.8 -21.2 5 -20 Q5 -18.1 2.5 -18Z',gold,ink,.55) +
      path('M1.1 -18 Q-.5 -15.1 -.7 -12.8 L.6 -13.6 Q.9 -16 2 -18Z',gold,ink,.48) +
      oval(1.9,-18.4,.85,.95,gold,ink,.48) : ''),
    rotation);
}

export function leg(m: Motion, near: boolean, shoeImage: ShoeArtwork) {
  const p = m.pose.joints, k = near ? 8 : 11;
  const hip=p[k], knee=p[k+1], ankle=p[k+2];
  const a = segment(hip,knee), b = segment(knee,ankle);
  // Inset the inside bend along both bones. A fixed offset turns back on
  // itself at passing, drawing a spike on the inside of the bent knee.
  const bend = (angle(knee,ankle) - angle(hip,knee)) * Math.PI / 180;
  const inset = Math.max(0, 7 * Math.tan(bend/2));
  const thigh = Math.hypot(knee[0]-hip[0],knee[1]-hip[1]);
  const calf = Math.hypot(ankle[0]-knee[0],ankle[1]-knee[1]);
  const shape = `M${a(-.31,-9.6)} C${a(.32,-10.1)} ${a(.6,-7.7)} ${a(1-(inset+3)/thigh,-7)}
    Q${a(1-inset/thigh,-7)} ${b((inset+3)/calf,-7)} C${b(.48,-7.6)} ${b(.63,-5.4)} ${b(1,-4.3)}
    Q${b(1.19,0)} ${b(1,4.2)} C${b(.69,4.6)} ${b(.27,5.9)} ${b(.12,6.4)}
    Q${knee[0]+7.7} ${knee[1]} ${a(.85,6.7)}
    C${a(.65,7.5)} ${a(.34,9.7)} ${a(-.31,9.8)}Z`;
  return path(shape,near ? url('skin') : url('skinFar'),ink,1.17) +
    path(`M${a(.08,-8.7)} L${a(.08,8.7)} L${a(.58,7.4)} Q${a(.39,1)} ${a(.71,-6.9)}Z`,'#d89582','none',0,.25) +
    path(`M${b(.13,-6.2)} Q${b(.22,-7.7)} ${b(.86,-4)} Q${b(.42,-4.3)} ${b(.13,-6.2)}Z`,'#e8a995','none',0,.35) +
    line(`M${a(.94,2.7)} L${a(.98,2.5)}`,'#c98c79',.64) +
    shoe(m.pose.feet[near ? 'right' : 'left'],near,shoeImage);
}

function hand(near: boolean) {
  return path('M-3.8 -4 Q-3.8 0 -5 3.2 C-5.6 6.8 -3 9 -1.5 8.8 Q.1 10 1.6 8.5 Q3.7 8.7 4 6.8 Q5.6 6.3 5.2 4 Q5.5 2.2 3.3 -.5 L3.6 -4Z',
      near ? url('skin') : url('skinFar'),ink,1.1) +
    path('M3.8 1 Q3 .3 1.7 3.1 C.4 5.1 2.5 6.3 3.8 5.2 Q4.8 4.6 4.7 3.8',near?'#ffe6d8':'#f1bca7','#804231',.64) +
    line('M-2.6 7.4 L-1.5 8.7 M.2 7.3 Q.7 8.3 1.6 8.4','#9a5242',.57);
}

export function arm(m: Motion, near: boolean) {
  const j=m.pose.joints, k=near ? 2 : 5;
  const shoulder=j[k], elbow=j[k+1], wrist=j[k+2];
  const a = segment(shoulder,elbow), b = segment(elbow,wrist);
  const rotation=angle(elbow,wrist)-90;
  // Bell sleeves from the portrait: add volume outside the body while the
  // shoulder, elbow, wrist and hand continue to follow the approved rig.
  const leftPuff = near ? 1.34 : 1.08;
  const rightPuff = near ? 1.08 : 1.34;
  return at(...wrist,hand(near),rotation*.72) +
    path(`M${a(-.18,-5.6)} Q${a(.15,-7.4*leftPuff)} ${a(.7,-6.4*leftPuff)} Q${a(.87,-7.5*leftPuff)} ${b(.1,-8.3*leftPuff)}
      C${b(.36,-11.8*leftPuff)} ${b(.74,-9*leftPuff)} ${b(.91,-5)} L${b(.92,5)}
      C${b(.7,10.4*rightPuff)} ${b(.37,10.5*rightPuff)} ${b(.05,8.2*rightPuff)}
      Q${a(.92,7.4*rightPuff)} ${a(.69,6.9*rightPuff)} L${a(-.14,6.4)}Z`,near?url('sleeve'):'#303951',navyInk,1.35) +
    path(`M${b(.84,-4)} Q${b(.34,-9.4)} ${b(.28,-6.1)} Q${b(.59,-6.7)} ${b(.84,-4)}
      M${b(.85,1)} Q${b(.3,6.1)} ${b(.18,4.5)} Q${b(.5,9.4)} ${b(.85,1)}`,'#20273b') +
    path(`M${a(.22,-4.9)} L${a(.7,-4)} L${a(.48,5.3)} L${a(.27,5.7)}Z`,'#1d2438','none',0,.68) +
    line(`M${b(.06,-6)} Q${b(.21,-3)} ${b(.18,.2)}`,'#707d98',.76,.8) +
    at(...wrist,
      path('M-6 -4 L-8 .8 Q-7.1 2.1 -4.7 1.6 Q-2.7 3.8 -.4 2.8 Q3.6 4.6 5.6 2 Q7.7 2.3 8 1.2 L5.7 -4Z',url('satin'),navyInk,1.16) +
      line('M-3.1 -2.9 L-4.5 1.5 M2.8 -2.5 L4.6 1.7','#151b32',.82) +
      path('M-6.5 -5.6 Q0 -4.2 6.7 -5.4 L6.6 -3.1 Q-.5 -2.1 -6.5 -3.7Z','#fbf7eb',ink,.85),rotation) +
    at(...shoulder,
      path('M-6 2 C-8 -6.6 -4 -9.7 1 -9.7 Q8 -9 7 3Z',near?url('skin'):'#ecc8b6',ink,1.12) +
      path('M-7 -3 Q0 -1.5 7.8 -3 L8.9 2 Q.1 4 -7.7 2.4Z',url('lace'),ink,1) +
      line('M-6.6 -.4 Q.5 1.4 7.4 -.6','#b39884',.62) +
      path('M-7.5 1 Q-9.2 5.6 -11 8.2 Q-8.6 11 -5.7 10.2 Q-.2 13.2 4.3 10.1 Q7.3 11.2 10.5 8.4 L7.9 1Z',url('satin'),navyInk,1.2) +
      line('M-4.6 4 L-5.8 10.3 M3.4 4.4 L4.4 10.1',navyInk,.83) +
      Array.from({length:10},(_,i)=>gem(-7.8+i*1.69,2.3+Math.sin(Math.PI*i/9)*3.7,.87)).join(''),
      (angle(shoulder,elbow)-90)*.56);
}
