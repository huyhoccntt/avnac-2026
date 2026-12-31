// Drawing units are the same as the guide. All outlines are rendered at source resolution.
// Sampled from the approved 1024px Main Nữ portrait. Keep the source head
// unmodified and match the newly drawn body, hair and accessories to it.
export const ink = '#351810';
export const navyInk = '#242238';
export const hairInk = '#381b15';
export const url = (id: string) => 'url(#' + id + ')';
export function path(d: string, fill: string, stroke = 'none', width = 1.2, opacity = 1) {
  return `<path d="${d}" fill="${fill}" stroke="${stroke}" stroke-width="${width}" opacity="${opacity}"/>`;
}
export const line = (d: string, stroke = ink, width = .7, opacity = 1) => path(d, 'none', stroke, width, opacity);
export const oval = (x: number, y: number, rx: number, ry: number, fill: string, stroke = 'none', w = .5) =>
  `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="${fill}" stroke="${stroke}" stroke-width="${w}"/>`;
export const group = (transform: string, content: string) => `<g transform="${transform}">${content}</g>`;
export const at = (x: number, y: number, content: string, rotation = 0) =>
  group(`translate(${x} ${y}) rotate(${rotation})`, content);
export const gold = url('gold');
export function gem(x: number, y: number, r: number) {
  return oval(x,y,r,r,url('pearl'),'#6e483c',.36) + oval(x-.25*r,y-.38*r,.34*r,.29*r,'white');
}
function linear(id: string, colors: string[], x = 0, y = 1) {
  return `<linearGradient id="${id}" x2="${x}" y2="${y}">${colors.map((c,i) =>
    `<stop offset="${i/(colors.length-1)}" stop-color="${c}"/>`).join('')}</linearGradient>`;
}
export const defs = '<defs>' +
  linear('gold',['#f1d5a2','#ffe9b9','#b8874f','#7b492c','#ddb77c'],.4,1) +
  linear('pearl',['#fffefa','#f6e7d5','#bda5a1'],.25,1) +
  linear('skin',['#f2c0ad','#feebdd','#fff0e3','#ffe3d3'],1,.1) +
  linear('skinFar',['#d99c89','#f5c7b6','#fee8d9'],.65,.45) +
  linear('hair',['#a17160','#aa7766','#b17d6b','#895344'],.15,1) +
  linear('hairDark',['#895244','#744137','#995d4c','#854b40'],.35,1) +
  linear('locks',['#a1705e','#ac7866','#985f4e','#b27e6c','#794437'],.25,1) +
  // The navy, warm ivory and pale blue are sampled from Main nữ.jpg.
  linear('satin',['#24283d','#3c4860','#48536d','#35415b','#24283d'],1,.05) +
  linear('sleeve',['#434d67','#3c4860','#333d57','#242c42'],.75,.45) +
  linear('skirt',['#283048','#35415b','#444e68','#303950','#252b42'],.9,.2) +
  linear('lace',['#d9c7b4','#fff4e3','#fbf8eb','#e9d9c2','#fffaf1','#e3cdb7'],1,.12) +
  linear('shoe',['#fffdf3','#faf7e9','#e6d2ad','#fff8eb'],.1,1) +
  linear('silk',['#f1f8fb','#b4d8ec','#88bed9','#c4e3ef'],.24,1) +
  '</defs>';
