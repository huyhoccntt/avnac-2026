import sharp from 'sharp';

const source = 'public/sprites/usagi_lady.webp';
const { data: raw, info } = await sharp(source).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
if (info.width !== 768 || info.height !== 768) throw Error('Unexpected Usagi Lady idle dimensions');

// Keep the owner pixel art intact, clearing only the dog area and its blue lead.
const owner = Buffer.from(raw);
for (let y = 0; y < 768; y++) for (let x = 0; x < 768; x++) {
  const i = (y * 768 + x) * 4;
  if (x < 246 && y >= 520) owner[i + 3] = 0;
  if (x >= 164 && x < 232 && y >= 480 && y < 558) {
    const expectedX = 210 - (y - 480) * 0.57;
    if (Math.abs(x - expectedX) < 9) owner[i + 3] = 0;
  }
}
const ownerPng = await sharp(owner, { raw: { width: 768, height: 768, channels: 4 } }).png().toBuffer();
const dog = await sharp(source).extract({ left: 12, top: 530, width: 215, height: 205 }).png().toBuffer();
const dogBytes = await sharp(dog).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
const walkingDogData = Buffer.from(dogBytes.data);
for (let y = 0; y < 70; y++) for (let x = 140; x < 215; x++) {
  const i = (y * 215 + x) * 4;
  if (walkingDogData[i] < 65 && walkingDogData[i + 1] > 75 && walkingDogData[i + 2] > 135) walkingDogData[i + 3] = 0;
}
const dogClean = await sharp(walkingDogData, { raw: { width: 215, height: 205, channels: 4 } }).png().toBuffer();
const dogEmoteData = Buffer.from(dogBytes.data);
for (let y = 0; y < 130; y++) for (let x = 120; x < 215; x++) {
  const i = (y * 215 + x) * 4;
  if (dogEmoteData[i] < 65 && dogEmoteData[i + 1] > 75 && dogEmoteData[i + 2] > 135) dogEmoteData[i + 3] = 0;
}
for (let y = 145; y < 205; y++) for (let x = 160; x < 215; x++) {
  const cutLine = 188 - Math.round((y - 145) * 0.45);
  if (x > cutLine) {
    const i = (y * 215 + x) * 4;
    dogEmoteData[i + 3] = 0;
  }
}
const dogHeadSilhouette = Buffer.from(`<svg width="215" height="205" xmlns="http://www.w3.org/2000/svg">
  <path d="M10 97 C7 73 24 45 45 30 C57 12 80 8 98 14 C119 5 145 17 158 32 C180 38 195 58 201 80 C206 102 197 122 183 136 C164 154 140 161 111 160 C80 160 46 150 26 132 C15 121 10 108 10 97 Z" fill="#fff"/>
</svg>`);
const dogHeadClean = await sharp(dogEmoteData, { raw: { width: 215, height: 205, channels: 4 } })
  .composite([{ input: dogHeadSilhouette, blend: 'dest-in' }]).png().toBuffer();

function leash(endX, endY, startX = 211, startY = 482) {
  const svg = Buffer.from(`<svg width="768" height="768" xmlns="http://www.w3.org/2000/svg"><path d="M${startX} ${startY} Q${startX - 17} ${startY + 40} ${endX} ${endY}" fill="none" stroke="#311e25" stroke-width="9" stroke-linecap="round"/><path d="M${startX} ${startY} Q${startX - 17} ${startY + 40} ${endX} ${endY}" fill="none" stroke="#168bd0" stroke-width="5" stroke-linecap="round"/></svg>`);
  return { input: svg, left: 0, top: 0 };
}

const gait = [
  { x: -8, y: 0, sx: 1, sy: 1 },
  { x: 0, y: -6, sx: 0.995, sy: 0.996 },
  { x: 8, y: 0, sx: 1, sy: 0.994 },
  { x: 0, y: -5, sx: 1, sy: 0.996 },
];
const dogSteps = [
  { x: 0, y: 0, angle: -1 },
  { x: 8, y: -5, angle: 1 },
  { x: 0, y: 0, angle: -1 },
  { x: -8, y: -4, angle: 1 },
];
for (let n = 0; n < gait.length; n++) {
  const phase = gait[n];
  const dogStep = dogSteps[n];
  const width = Math.round(768 * phase.sx), height = Math.round(768 * phase.sy);
  const body = await sharp(ownerPng).resize(width, height, { kernel: 'lanczos3' }).png().toBuffer();
  const right = (768 - width) / 2 + phase.x;
  const top = 768 - height + phase.y;
  const dogLeft = 12 + phase.x + dogStep.x;
  const dogTop = 530 + phase.y + dogStep.y;
  const finalDog = await sharp(dogClean).rotate(dogStep.angle, { background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer();
  await sharp({ create: { width: 768, height: 768, channels: 4, background: '#00000000' } })
    .composite([
      { input: body, left: Math.round(right), top },
      leash(172 + phase.x + dogStep.x, 573 + phase.y + dogStep.y, 211 + phase.x, 482 + phase.y),
      { input: finalDog, left: dogLeft, top: dogTop },
    ])
    .webp({ quality: 95, alphaQuality: 100, effort: 2 }).toFile(`public/sprites/usagi-lady/walk-${n + 1}.webp`);
}

// Low, rounded sleeping pose follows the blob-like rest silhouette used for Usagi.
const sleepBodySvg = Buffer.from(
  "<svg width=\"768\" height=\"768\" xmlns=\"http://www.w3.org/2000/svg\">" +
  "<path d=\"M84 554 C85 493 128 441 193 418 C249 380 320 372 384 391 C460 372 559 391 620 434 C682 458 712 510 696 565 C679 625 615 664 532 674 L231 674 C143 665 108 620 84 554 Z\" fill=\"#fae7c3\" stroke=\"#402820\" stroke-width=\"12\" stroke-linejoin=\"round\"/>" +
  "<path d=\"M116 552 C171 512 250 497 335 514 C441 489 559 511 672 548 L660 621 C589 659 477 674 374 674 C267 675 174 656 123 619 Z\" fill=\"#ec2878\" stroke=\"#402820\" stroke-width=\"9\" stroke-linejoin=\"round\"/>" +
  "<g fill=\"#37151c\"><path d=\"M171 542 C179 529 198 527 205 539 C211 550 197 562 184 562 C172 560 165 552 171 542 Z\"/><path d=\"M248 528 C259 518 276 520 279 533 C281 544 269 553 258 550 C247 548 242 537 248 528 Z\"/><path d=\"M323 550 C330 535 348 532 356 544 C363 556 351 568 338 568 C327 567 319 560 323 550 Z\"/><path d=\"M411 526 C420 514 438 515 443 528 C447 540 435 549 424 547 C413 546 407 536 411 526 Z\"/><path d=\"M496 552 C503 539 522 537 529 550 C535 562 523 573 511 572 C499 571 491 562 496 552 Z\"/><path d=\"M572 533 C581 521 598 524 602 537 C606 549 594 557 583 554 C572 553 567 543 572 533 Z\"/><path d=\"M204 603 C212 591 229 591 235 603 C240 614 228 624 217 622 C206 621 199 613 204 603 Z\"/><path d=\"M292 624 C300 611 317 610 323 623 C329 635 316 644 305 642 C294 641 287 634 292 624 Z\"/><path d=\"M379 590 C388 578 405 580 409 593 C413 605 401 614 390 611 C380 610 374 601 379 590 Z\"/><path d=\"M465 624 C472 612 489 612 495 624 C501 636 489 646 478 644 C467 643 460 634 465 624 Z\"/><path d=\"M548 597 C556 585 573 586 578 599 C582 611 570 620 559 618 C548 617 542 608 548 597 Z\"/><path d=\"M621 616 C629 605 645 607 648 619 C651 630 640 637 630 635 C620 634 616 625 621 616 Z\"/></g>" +
  "<path d=\"M129 518 C185 484 248 476 306 490 C347 501 369 524 365 545 C357 562 336 569 303 559 C246 542 193 552 144 577 Z\" fill=\"#fae7c3\" stroke=\"#402820\" stroke-width=\"10\" stroke-linejoin=\"round\"/>" +
  "<path d=\"M649 519 C602 482 547 480 503 494 C472 503 452 522 456 541 C463 559 482 566 513 558 C561 544 606 554 647 578 Z\" fill=\"#fae7c3\" stroke=\"#402820\" stroke-width=\"10\" stroke-linejoin=\"round\"/>" +
  "</svg>"
);
const ownerHeadMask = Buffer.from("<svg width=\"480\" height=\"390\" xmlns=\"http://www.w3.org/2000/svg\"><path d=\"M0 0 H480 V305 C445 343 389 363 240 370 C91 363 35 343 0 305 Z\" fill=\"#fff\"/></svg>");
const sleepingOwnerHead = await sharp(source).extract({ left: 190, top: 0, width: 480, height: 390 })
  .composite([{ input: ownerHeadMask, blend: "dest-in" }]).png().toBuffer();
const ownerSleepCues = Buffer.from("<svg width=\"768\" height=\"768\" xmlns=\"http://www.w3.org/2000/svg\"><g fill=\"#fae7c3\"><ellipse cx=\"376\" cy=\"418\" rx=\"22\" ry=\"17\"/><ellipse cx=\"455\" cy=\"418\" rx=\"22\" ry=\"17\"/></g><g fill=\"none\" stroke=\"#402820\" stroke-width=\"5.5\" stroke-linecap=\"round\"><path d=\"M358 416 Q376 430 394 416 M437 416 Q455 430 473 416\"/></g></svg>");
const sleepingDogBody = Buffer.from("<svg width=\"215\" height=\"125\" xmlns=\"http://www.w3.org/2000/svg\"><g stroke=\"#4b2924\" stroke-width=\"5\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M32 60 C45 30 88 20 139 29 C177 36 204 59 198 86 C191 111 156 120 111 113 C70 107 38 91 32 60 Z\" fill=\"#f5e3c2\"/><path d=\"M37 59 C52 34 90 25 130 32 C118 51 94 60 68 60 C56 60 45 60 37 59 Z\" fill=\"#a65f3a\"/><path d=\"M39 67 C52 73 65 74 77 71 L74 84 C62 90 49 81 38 76 Z\" fill=\"#168bd0\"/><path d=\"M61 82 L72 87 L81 82 L80 94 L72 100 L62 94 Z\" fill=\"#f7c94d\"/><path d=\"M75 108 C71 116 72 122 79 123 C86 124 91 118 90 110 Z M133 112 C130 119 133 123 140 123 C147 122 149 117 146 110 Z\" fill=\"#f8e7ca\"/><path d=\"M179 96 C190 93 198 99 196 106 C193 113 182 115 174 109 Z\" fill=\"#f8e7ca\"/></g></svg>");
const sleepingDogHead = await sharp(dogHeadClean).extract({ left: 0, top: 0, width: 170, height: 128 })
  .resize(108, 81, { fit: "contain", kernel: "lanczos3" }).png().toBuffer();
const dogSleepEyes = Buffer.from("<svg width=\"768\" height=\"768\" xmlns=\"http://www.w3.org/2000/svg\"><g fill=\"#f5e3c2\"><ellipse cx=\"386\" cy=\"463\" rx=\"8\" ry=\"7\"/><ellipse cx=\"416\" cy=\"463\" rx=\"8\" ry=\"7\"/></g><g fill=\"none\" stroke=\"#45282a\" stroke-width=\"3.5\" stroke-linecap=\"round\"><path d=\"M379 463 Q386 470 393 463 M409 463 Q416 470 423 463\"/></g><path d=\"M393 480 Q401 486 409 480\" fill=\"none\" stroke=\"#45282a\" stroke-width=\"3\" stroke-linecap=\"round\"/></svg>");
const sleepText = Buffer.from("<svg width=\"768\" height=\"768\" xmlns=\"http://www.w3.org/2000/svg\"><text x=\"565\" y=\"393\" fill=\"#ec4899\" stroke=\"#fff\" stroke-width=\"5\" paint-order=\"stroke\" font-family=\"sans-serif\" font-size=\"38\" font-weight=\"800\">Zzz</text></svg>");
const dogSleepText = Buffer.from("<svg width=\"768\" height=\"768\" xmlns=\"http://www.w3.org/2000/svg\"><text x=\"445\" y=\"435\" fill=\"#8b5cf6\" stroke=\"#fff\" stroke-width=\"4\" paint-order=\"stroke\" font-family=\"sans-serif\" font-size=\"20\" font-weight=\"800\">z</text></svg>");
await sharp({ create: { width: 768, height: 768, channels: 4, background: "#00000000" } }).composite([
  { input: sleepBodySvg, left: 0, top: 0 },
  { input: sleepingOwnerHead, left: 144, top: 150 },
  { input: ownerSleepCues, left: 0, top: 0 },
  { input: sleepingDogBody, left: 360, top: 432 },
  { input: sleepingDogHead, left: 350, top: 425 },
  { input: dogSleepEyes, left: 0, top: 0 },
  { input: sleepText, left: 0, top: 0 },
  { input: dogSleepText, left: 0, top: 0 },
]).webp({ quality: 95, alphaQuality: 100, effort: 2 }).toFile("public/sprites/usagi-lady/sleeping.webp");

const balloonDogHead = await sharp(dogHeadClean).extract({ left: 0, top: 0, width: 205, height: 170 })
  .resize(112, 93, { fit: 'contain', kernel: 'lanczos3' }).png().toBuffer();
const balloonDogBody = Buffer.from(`<svg width="165" height="157" xmlns="http://www.w3.org/2000/svg">
  <g stroke="#4b2924" stroke-width="4" stroke-linecap="round" stroke-linejoin="round">
    <path d="M62 73 C81 56 121 57 145 73 C161 85 158 105 144 116 C122 130 88 122 70 110 C57 101 54 85 62 73 Z" fill="#f5e3c2"/>
    <path d="M86 70 C105 59 130 64 145 78 C132 89 111 91 96 85 C91 82 87 77 86 70 Z" fill="#a65f3a"/>
    <path d="M60 78 C69 84 78 86 87 84 L84 95 C75 97 66 91 59 85 Z" fill="#168bd0"/>
    <path d="M78 91 L87 96 L95 91 L94 102 L87 107 L79 102 Z" fill="#f7c94d"/>
    <path d="M74 107 C70 120 70 134 77 138 C84 141 90 133 89 119 L91 108 Z" fill="#f5e3c2"/>
    <path d="M103 111 C101 123 102 136 109 139 C116 140 121 133 118 120 L119 111 Z" fill="#f5e3c2"/>
    <path d="M132 111 C132 122 135 134 142 136 C150 135 153 128 148 117 L146 108 Z" fill="#f5e3c2"/>
  </g>
</svg>`);
const balloonDog = await sharp({ create: { width: 165, height: 157, channels: 4, background: '#00000000' } })
  .composite([{ input: balloonDogBody }, { input: balloonDogHead, left: 0, top: 28 }]).png().toBuffer();
const balloonLine = Buffer.from('<svg width="768" height="768" xmlns="http://www.w3.org/2000/svg"><path d="M211 482 C167 452 134 403 116 354 C82 278 52 218 84 163 Q88 151 96 140" fill="none" stroke="#311e25" stroke-width="9" stroke-linecap="round"/><path d="M211 482 C167 452 134 403 116 354 C82 278 52 218 84 163 Q88 151 96 140" fill="none" stroke="#168bd0" stroke-width="5" stroke-linecap="round"/></svg>');
await sharp({ create: { width: 768, height: 768, channels: 4, background: '#00000000' } })
  .composite([{ input: balloonLine }, { input: ownerPng }, { input: balloonDog, left: 20, top: 45 }])
  .webp({ quality: 95, alphaQuality: 100, effort: 2 }).toFile('public/sprites/usagi-lady/laughing-balloon.webp');
