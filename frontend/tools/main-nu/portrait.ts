import sharp from 'sharp';
import type { Motion } from './motion';
import { at, group, hairInk as dark, line, path, url } from './paint';

const master = 'src/assets/images/main_nu_glam_chibi_1798401403226.jpg';
const origin = [502, 415];
const scale = .23;

// Keep the original eyes, expression, bangs and gold pin as one rigid head.
// Trace inside the hair at the nape. The rear locks continue behind this cut.
export async function originalHead() {
  const source = await sharp(master).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width, height } = source.info;
  if (width !== 1024 || height !== 1024) throw new Error('Main Nữ master proportions changed');
  const mask = await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024">
    <path fill="white" d="M310 50H720V305H675L662 294L646 330L634 344
      Q629 373 578 390 Q539 406 483 381 L450 363 L433 349 L415 344
      L399 339 L379 329 L352 313 L340 281 L310 266Z"/></svg>`))
    .extractChannel('alpha').raw().toBuffer();
  // Key only the white field connected to the outside, including antialiased
  // boundary samples. Isolated highlights and pale skin stay fully opaque.
  const outside = new Uint8Array(mask.length);
  const queue = new Int32Array(mask.length);
  let end = 1;
  outside[0] = 1;
  for (let i=0; i<end; i++) {
    const p = queue[i], x = p % width;
    const k = 4*p;
    if (Math.min(source.data[k],source.data[k+1],source.data[k+2]) < 115) continue;
    for (const q of [p-width,p+width,x ? p-1 : p,x < width-1 ? p+1 : p]) {
      if (q < 0 || q >= outside.length || outside[q]) continue;
      outside[q] = 1;
      queue[end++] = q;
    }
  }
  for (let p=0; p<mask.length; p++) {
    const k = 4*p;
    const luminance = Math.min(source.data[k],source.data[k+1],source.data[k+2]);
    const alpha = outside[p] ? Math.min(1, Math.max(0, (238 - luminance) / 215)) : 1;
    source.data[k+3] = Math.round(mask[p] * alpha);
    if (outside[p] && alpha < 1) {
      source.data[k] = 57; source.data[k+1] = 26; source.data[k+2] = 21;
    }
  }
  const image = await sharp(source.data, {raw: {width,height,channels:4}})
    .extract({left:310,top:50,width:410,height:360}).png().toBuffer();
  return `<image x="310" y="50" width="410" height="360" href="data:image/png;base64,${image.toString('base64')}"/>`;
}

const headAngle = (m: Motion) => m.turn*.8 + m.bounce*.17;
function hairSpace(m: Motion, content: string) {
  return at(m.nx,m.ny,group(`scale(${scale}) translate(-${origin[0]} -${origin[1]})`,content),headAngle(m));
}

export function backHair(m: Motion) {
  const t = 5*m.trail, b = 4*m.flutter;
  return hairSpace(m,
    path(`M346 248 Q345 309 ${326+t*.4} 350
      C${304+t} 401 ${263+t} ${449+b} ${313+t} ${509+b}
      C${274+t} ${443+b} ${332+t*.5} 400 355 344
      C365 403 ${229+t} ${517+b} ${306+t} ${583+b}
      Q${292+t} ${545+b} ${311+t} ${514+b}
      C${303+t} ${564+b} ${352+t} ${612+b} ${407+t} ${595+b}
      L${487+t} ${585+b} Q${598+t} ${612+b} ${660+t} ${578+b}
      Q${700+t} ${552+b} ${689+t} ${497+b}
      Q${712+t} ${559+b} ${692+t} ${577+b}
      C${760+t} ${505+b} ${636+t*.3} 410 659 315
      C667 375 ${727+t*.4} 437 ${681+t*.4} 489
      C${748+t*.4} 441 653 374 661 271 L631 228Z`,url('hairDark'),dark,5.2) +
    path(`M349 268 Q350 371 ${303+t} ${471+b} Q${267+t} ${537+b} ${304+t} ${579+b}
      C${291+t} ${513+b} ${353+t} ${464+b} 359 358
      C355 457 ${242+t} ${561+b} ${371+t} ${601+b}
      Q${328+t} ${558+b} ${376+t*.6} 460 C409 401 395 301 407 279Z`,url('hair'),dark,4) +
    path(`M356 316 C362 397 ${273+t} 494 ${296+t} ${554+b}
      C${298+t} 488 ${367+t*.3} 435 356 316 M376 352 Q369 428 ${339+t} 487 Q${377+t} 432 376 352Z`,'#c8927b','none',0,.74) +
    path(`M385 325 C393 410 ${310+t} 492 ${358+t} ${570+b}
      Q${345+t} 518 ${393+t} 450 Q422 384 411 325Z`,'#754239','none',0,.65) +
    path(`M617 297 Q633 390 ${604+t*.5} ${465+b} Q${641+t*.45} 447 ${640+t*.45} 418
      C${666+t} 477 ${612+t} ${529+b} ${650+t} ${582+b}
      Q${700+t} ${547+b} ${678+t*.7} 461 Q${716+t} 518 ${694+t} ${573+b}
      Q${727+t} ${522+b} ${677+t*.4} 417 Q650 350 663 252Z`,url('locks'),dark,4) +
    line(`M654 358 Q${650+t*.3} 407 ${676+t*.7} 450 M383 383 Q${360+t} ${450+b} ${343+t} ${491+b}`,'#683d33',2.7) +
    path(`M644 369 Q${648+t*.3} 400 ${654+t*.35} 407 L${644+t*.32} 401 ${640+t*.35} 412Z`,'#d5a08c')
  );
}

export function portrait(m: Motion, head: string) {
  const t = m.trail*1.7, v = m.flutter*2;
  // A separate tapered forelock covers the seam at the ear as the tips follow the head.
  return hairSpace(m,head +
    path(`M399 306 Q392 382 429 414 C449 433 ${487+t} ${441+v} ${470+t} ${493+v}
      Q${487+t} ${481+v} ${489+t} ${452+v} L${494+t} ${469+v}
      C${504+t} ${425+v} 462 395 449 331Z`,url('locks')) +
    line(`M397 307 Q396 390 429 414 C449 433 ${487+t} ${441+v} ${470+t} ${493+v}
      Q${487+t} ${481+v} ${489+t} ${452+v} L${494+t} ${469+v}
      C${504+t} ${425+v} 462 395 449 331`,dark,4.1) +
    path(`M409 343 Q414 406 456 419 Q419 391 409 343Z`,'#754139') +
    path(`M436 375 L447 380 L451 374 462 389 453 385 448 389Z`,'#d9a18c') +
    line(`M406 341 Q415 411 449 422`,'#583025',2.7)
  );
}
