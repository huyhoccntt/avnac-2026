import { build } from 'esbuild';
import { mkdir, writeFile } from 'node:fs/promises';

const result=await build({
  entryPoints:['2d-walk-engine/controlnet-editor.tsx'],bundle:true,write:false,
  outfile:'studio.js',platform:'browser',format:'iife',minify:true,
  define:{'process.env.NODE_ENV':'"production"'},
});
const js=result.outputFiles.find(f=>f.path.endsWith('.js'))!.text.replace(/<\/script/gi,'<\\/script');
const css=result.outputFiles.find(f=>f.path.endsWith('.css'))!.text;
await mkdir('public/pose-studio',{recursive:true});
await writeFile('public/pose-studio/index.html',`<!doctype html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Pose Studio</title><style>${css}</style></head><body><div id="root"></div><script>${js}</script></body></html>`);
