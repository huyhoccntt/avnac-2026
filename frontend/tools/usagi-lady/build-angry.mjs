import sharp from 'sharp';

const source = 'public/sprites/usagi_lady.webp';
const angryLines = Buffer.from(`<svg width="768" height="768" xmlns="http://www.w3.org/2000/svg">
  <g fill="none" stroke="#4b2924" stroke-width="6" stroke-linecap="round" stroke-linejoin="round">
    <path d="M399 250 Q411 250 424 259"/><path d="M516 250 Q503 250 490 259"/>
    <path d="M63 581 Q74 581 84 589"/><path d="M108 594 Q119 585 131 585"/>
    <path d="M440 300 Q453 308 466 300"/>
    <path d="M83 608 Q91 614 98 610 Q105 607 111 613"/>
  </g>
  <g fill="#fff7e8" stroke="#4b2924" stroke-width="2.5" stroke-linejoin="round">
    <path d="M89 610 L94 618 L97 611 Z"/><path d="M101 610 L105 617 L109 611 Z"/>
  </g>
  <g fill="none" stroke="#e74753" stroke-width="5" stroke-linecap="round" stroke-linejoin="round">
    <path d="M337 270 l8 10 -8 10 10 2 7 10 5 -10 10 -5 -10 -5 -5 -10 -7 9 Z"/>
    <path d="M37 558 l-7 -8 M38 565 l-11 1 M132 557 l7 -9 M136 565 l11 1"/>
  </g>
  <g fill="#e74753"><circle cx="355" cy="287" r="3"/><circle cx="33" cy="570" r="3"/></g>
</svg>`);

await sharp(source)
  .composite([{ input: angryLines }])
  .webp({ quality: 96, alphaQuality: 100, effort: 4 })
  .toFile('public/sprites/usagi-lady/angry.webp');
