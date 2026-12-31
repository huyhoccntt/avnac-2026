import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const SRC_REPO =
  process.argv[2] ||
  'C:\\Users\\pttru\\.gemini\\antigravity\\brain\\716b8d3b-c8f2-48bf-b0d6-7e780b094557\\scratch\\capycanvas';
const OUT_DIR = path.resolve('public/pro-studio-assets');

function parseFtl(filePath: string): Record<string, string> {
  const map: Record<string, string> = {};
  if (!fs.existsSync(filePath)) return map;
  const lines = fs.readFileSync(filePath, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    const val = trimmed
      .slice(eq + 1)
      .trim()
      .replace(/Capy\s*Canvas/gi, 'Anva Pro Studio')
      .replace(/Capy\s*Atelier/gi, 'Anva Studio');
    if (key && val) map[key] = val;
  }
  return map;
}

function msgIdToFtlKey(msgId: string): string {
  return msgId.toLowerCase().replace(/_/g, '-');
}

function resolveLabel(
  raw: unknown,
  viFtl: Record<string, string>,
  enFtl: Record<string, string>,
  fallback: string
): { vi: string; en: string } {
  if (typeof raw === 'string') {
    return { vi: raw, en: raw };
  }
  if (raw && typeof raw === 'object' && 'message' in raw) {
    const k = String((raw as { message: string }).message);
    return {
      vi: viFtl[k] || enFtl[k] || fallback,
      en: enFtl[k] || viFtl[k] || fallback,
    };
  }
  return { vi: fallback, en: fallback };
}

function tipAssetToSlug(asset: string): string | null {
  if (!asset.startsWith('builtin:brush-tip/')) return null;
  const rest = asset.slice('builtin:brush-tip/'.length);
  return rest.replace(/-v\d+$/, '');
}

function textureAssetToSlug(asset: string): string | null {
  if (!asset.startsWith('builtin:stroke-texture/')) return null;
  const rest = asset.slice('builtin:stroke-texture/'.length);
  return rest.replace(/-v\d+$/, '');
}

function familyForGroup(group: string): 'drawing' | 'sculpt' | 'eraser' {
  if (group === 'Eraser') return 'eraser';
  if (['Blend', 'WetPaint', 'Effects', 'Liquify', 'Retouch'].includes(group)) {
    return 'sculpt';
  }
  return 'drawing';
}

function camelToTitle(name: string): string {
  return name.replace(/([a-z0-9])([A-Z])/g, '$1 $2');
}

async function run() {
  if (!fs.existsSync(SRC_REPO)) {
    throw new Error(`Source repo not found at ${SRC_REPO}`);
  }

  fs.rmSync(OUT_DIR, { recursive: true, force: true });
  fs.mkdirSync(path.join(OUT_DIR, 'brushes/previews'), { recursive: true });
  fs.mkdirSync(path.join(OUT_DIR, 'brushes/tips'), { recursive: true });
  fs.mkdirSync(path.join(OUT_DIR, 'brushes/textures'), { recursive: true });
  fs.mkdirSync(path.join(OUT_DIR, 'papers'), { recursive: true });
  fs.mkdirSync(path.join(OUT_DIR, 'filters/previews'), { recursive: true });

  const viTools = parseFtl(path.join(SRC_REPO, 'assets/locales/vi/tools.ftl'));
  const enTools = parseFtl(path.join(SRC_REPO, 'assets/locales/en/tools.ftl'));
  const viResources = parseFtl(path.join(SRC_REPO, 'assets/locales/vi/resources.ftl'));
  const enResources = parseFtl(path.join(SRC_REPO, 'assets/locales/en/resources.ftl'));

  // 1. Parse enum DefaultBrushPreset and PRESETS table
  const presetsRs = fs.readFileSync(path.join(SRC_REPO, 'crates/layer-core/src/presets.rs'), 'utf8');
  const toolsRs = fs.readFileSync(path.join(SRC_REPO, 'crates/layer-ui/src/tools.rs'), 'utf8');
  const tipMasksRs = fs.readFileSync(path.join(SRC_REPO, 'crates/layer-core/src/tip_masks.rs'), 'utf8');
  const stampPresetsRs = fs.readFileSync(path.join(SRC_REPO, 'crates/layer-core/src/stamp_presets.rs'), 'utf8');

  // Map Rust tip/texture const names -> file slugs
  const constToAsset: Record<string, string> = {};
  for (const m of tipMasksRs.matchAll(/([A-Z0-9_]+_(?:TIP_ASSET|STROKE_TEXTURE))\s*=\s*"([^"]+)"/g)) {
    constToAsset[m[1]] = m[2];
  }

  const enumMatch = presetsRs.match(/pub enum DefaultBrushPreset \{([\s\S]*?)\}/);
  if (!enumMatch) throw new Error('Could not parse DefaultBrushPreset enum');
  const variantToId: Record<string, number> = {};
  for (const m of enumMatch[1].matchAll(/(\w+)\s*=\s*(\d+)/g)) {
    variantToId[m[1]] = Number(m[2]);
  }

  const retiredMatch = toolsRs.match(/const RETIRED_PRESETS:[\s\S]*?=\s*\[([\s\S]*?)\];/);
  const retiredSet = new Set<string>(
    retiredMatch ? [...retiredMatch[1].matchAll(/DefaultBrushPreset::(\w+)/g)].map((m) => m[1]) : []
  );

  const tableMatch = toolsRs.match(/const PRESETS:[\s\S]*?=\s*&\[([\s\S]*?)\];/);
  if (!tableMatch) throw new Error('Could not parse PRESETS table');

  const presetMeta: Array<{ id: number; variant: string; msgId: string; group: string; retired: boolean }> = [];
  for (const m of tableMatch[1].matchAll(
    /DefaultBrushPreset::(\w+),\s*MessageId::(\w+),\s*ToolGroup::(\w+)/g
  )) {
    const id = variantToId[m[1]];
    if (id !== undefined) {
      presetMeta.push({
        id,
        variant: m[1],
        msgId: m[2],
        group: m[3],
        retired: retiredSet.has(m[1]),
      });
    }
  }

  // 2. Load beta-built-ins.jsonl
  const jsonlPath = path.join(SRC_REPO, 'assets/brushes/beta-built-ins.jsonl');
  const jsonlById = new Map<number, any>();
  for (const line of fs.readFileSync(jsonlPath, 'utf8').trim().split(/\r?\n/)) {
    const parsed = JSON.parse(line);
    jsonlById.set(parsed.base, parsed.brush);
  }

  // Helper to synthesize spec for the 25 newer stamp presets (157..181) not yet in beta-built-ins.jsonl
  function synthesizeFromStampPresets(variant: string, group: string): any {
    const startIdx = stampPresetsRs.indexOf(`P::${variant} =>`);
    const slice = startIdx >= 0 ? stampPresetsRs.slice(startIdx, startIdx + 2400) : '';
    const nextBranch = slice.indexOf('\n        P::', 10);
    const body = nextBranch > 0 ? slice.slice(0, nextBranch) : slice;

    const tipConsts = [...body.matchAll(/([A-Z0-9_]+_TIP_ASSET)/g)]
      .map((m) => constToAsset[m[1]])
      .filter(Boolean);
    const texConsts = [...body.matchAll(/([A-Z0-9_]+_STROKE_TEXTURE)/g)]
      .map((m) => constToAsset[m[1]])
      .filter(Boolean);

    const num = (re: RegExp, def: number) => {
      const m = body.match(re);
      return m ? Number(m[1]) : def;
    };

    const diameter = num(/diameter:\s*([0-9.]+)/, 64);
    const spacing = num(/spacing:\s*([0-9.]+)/, 0.12);
    const hardness = num(/hardness:\s*([0-9.]+)/, 0.65);
    const flow = num(/flow:\s*([0-9.]+)/, 0.9);
    const opacity = num(/opacity:\s*([0-9.]+)/, 1.0);
    const aspect = num(/aspect:\s*([0-9.]+)/, 1.0);

    const uniqueTips = [...new Set(tipConsts)];
    const tip =
      uniqueTips.length > 1
        ? { Masks: { assets: uniqueTips.map((t) => `builtin:brush-tip/${t}-v1`), order: 'random' } }
        : uniqueTips.length === 1
        ? { Mask: `builtin:brush-tip/${uniqueTips[0]}-v1` }
        : 'AnalyticEllipse';

    const texSlug = texConsts[0];
    const grain = texSlug
      ? {
          depth: 0.9,
          texture: `builtin:stroke-texture/${texSlug}-v1`,
          placement: 'CanvasFixed',
          mode: 'Contact',
          scale: 1.0,
          rotation_radians: 0,
          brightness: 0,
          contrast: 0.15,
          invert: false,
        }
      : {
          depth: group === 'Charcoal' || group === 'Pastel' ? 0.85 : 0.35,
          texture: null,
          placement: 'CanvasFixed',
          mode: 'Multiply',
          scale: 1.0,
          rotation_radians: 0,
          brightness: 0,
          contrast: 0,
          invert: false,
        };

    return {
      tip,
      diameter,
      opacity,
      hardness,
      flow,
      spacing,
      aspect,
      angle_radians: 0,
      execution: group === 'Watercolor' ? 'Watercolor' : 'Dry',
      mappings: [
        {
          sensor: 'Pressure',
          target: 'Diameter',
          combine: 'Multiply',
          input_min: 0,
          input_max: 1,
          output_scale: 0.72,
          output_bias: 0.28,
          curve: { samples: Array.from({ length: 16 }, (_, i) => Number((i / 15).toFixed(4))) },
        },
        {
          sensor: 'Pressure',
          target: 'Flow',
          combine: 'Multiply',
          input_min: 0,
          input_max: 1,
          output_scale: 0.7,
          output_bias: 0.3,
          curve: { samples: Array.from({ length: 16 }, (_, i) => Number((i / 15).toFixed(4))) },
        },
      ],
      path: {
        spacing_jitter: 0.12,
        jitter_along: 0.04,
        jitter_across: group === 'Airbrush' ? 0.45 : 0.04,
        falloff_distance: 0,
        continuous_rate_hz: 0,
        scatter_radial: group === 'Airbrush',
      },
      stabilization: { strength: 0.1, pressure_smoothing: 0 },
      taper: { mode: 'Off', fixed_widths: [5, 5], proportional_shares: [0.3, 0.3], pointiness: 0.5 },
      shape: {
        count: 1,
        count_jitter: 0,
        size_jitter: 0.08,
        rotation_jitter: group === 'Texture' ? 0.15 : 0.04,
        follow_direction: group === 'Pen' || group === 'Ink' || group === 'Paint' ? 1 : 0,
        follow_tilt: group === 'Charcoal' || group === 'Pastel' ? 0.6 : 0,
        flip_x_probability: 0.15,
        flip_y_probability: 0.1,
        watercolor_tip: 'Round',
      },
      grain,
      color_dynamics: {
        stamp_hue_jitter: 0,
        stamp_saturation_jitter: 0,
        stamp_lightness_jitter: 0,
        stamp_secondary_jitter: 0,
      },
      rendering: {
        blend_mode: 'Normal',
        accumulation: 'Flow',
        alpha_threshold: 0,
        wet_edge: group === 'Watercolor' ? 0.55 : 0,
        burnt_edge: group === 'Watercolor' ? 0.25 : 0,
        edge_width: group === 'Watercolor' ? 4 : 0,
        anti_aliasing: true,
      },
      wet_mix: {
        amount_of_paint: 1,
        density: 1,
        charge: 1,
        charge_depletion: 0,
        dilution: group === 'Watercolor' ? 0.45 : 0,
        attack: 1,
        pull: 0,
        blur: 0,
        wetness_jitter: 0,
        mix_space: 'Paint',
      },
      deform: { mode: 'Push', strength: 0.5, pressure: 1, momentum: 0, distortion: 0 },
      blender: { kind: 'Soft', reach: 0.15, rate: 10, character: 0, scale: 0, cell_size: 1 },
      contact: null,
    };
  }

  // Track which tips & textures are actually used
  const referencedTips = new Set<string>();
  const referencedTextures = new Set<string>();
  const srcTipsDir = path.join(SRC_REPO, 'assets/brushes/tips');
  const srcTexDir = path.join(SRC_REPO, 'assets/brushes/textures');
  const srcPrevDir = path.join(SRC_REPO, 'assets/brush-previews');

  // Keep iconic retired favorites visible in Paint/Oil if users love them (LoadedOil, PaletteKnife, WetRound)
  const keepClassicVisible = new Set(['LoadedOil', 'PaletteKnife', 'WetRound', 'HardEraser']);

  const groupsOrder = [
    'Pencil',
    'Pen',
    'Ink',
    'Marker',
    'Charcoal',
    'Pastel',
    'Watercolor',
    'Paint',
    'Oil',
    'Airbrush',
    'Texture',
    'Blend',
    'WetPaint',
    'Effects',
    'Liquify',
    'Retouch',
    'Eraser',
  ];

  const groupDefs = groupsOrder.map((id) => {
    const ftlKey = `tool-group-${id.replace(/([a-z])([A-Z])/g, '$1-$2').toLowerCase()}`;
    return {
      id,
      family: familyForGroup(id),
      nameVi: viTools[ftlKey] || enTools[ftlKey] || id,
      nameEn: enTools[ftlKey] || id,
    };
  });

  const brushesCatalog: any[] = [];
  let previewCount = 0;

  for (const meta of presetMeta) {
    if (meta.retired && !keepClassicVisible.has(meta.variant)) continue;
    const raw = jsonlById.get(meta.id) ?? synthesizeFromStampPresets(meta.variant, meta.group);
    const ftlKey = msgIdToFtlKey(meta.msgId);
    const nameEn = enTools[ftlKey] || camelToTitle(meta.variant);
    const nameVi = viTools[ftlKey] || nameEn;

    // Extract tip slugs
    const tipSlugs: string[] = [];
    if (raw.tip && typeof raw.tip === 'object') {
      if (raw.tip.Mask) {
        const s = tipAssetToSlug(raw.tip.Mask);
        if (s && fs.existsSync(path.join(srcTipsDir, `${s}.png`))) {
          tipSlugs.push(s);
          referencedTips.add(s);
        }
      } else if (raw.tip.Masks && Array.isArray(raw.tip.Masks.assets)) {
        for (const a of raw.tip.Masks.assets) {
          const s = tipAssetToSlug(a);
          if (s && fs.existsSync(path.join(srcTipsDir, `${s}.png`))) {
            tipSlugs.push(s);
            referencedTips.add(s);
          }
        }
      }
    }

    // Extract grain texture slug or paper ref
    let grainTextureSlug: string | null = null;
    let grainPaperId: string | null = null;
    if (raw.grain && typeof raw.grain.texture === 'string') {
      if (raw.grain.texture.startsWith('paper://')) {
        grainPaperId = raw.grain.texture.slice('paper://'.length);
      } else {
        const s = textureAssetToSlug(raw.grain.texture);
        if (s && fs.existsSync(path.join(srcTexDir, `${s}.png`))) {
          grainTextureSlug = s;
          referencedTextures.add(s);
        }
      }
    }

    // Copy light & dark preview webp
    const lightName = `${meta.id}-light.webp`;
    const darkName = `${meta.id}-dark.webp`;
    const hasLight = fs.existsSync(path.join(srcPrevDir, lightName));
    const hasDark = fs.existsSync(path.join(srcPrevDir, darkName));
    if (hasLight) {
      fs.copyFileSync(path.join(srcPrevDir, lightName), path.join(OUT_DIR, 'brushes/previews', lightName));
      previewCount++;
    }
    if (hasDark) {
      fs.copyFileSync(path.join(srcPrevDir, darkName), path.join(OUT_DIR, 'brushes/previews', darkName));
      previewCount++;
    }

    const execution =
      typeof raw.execution === 'string'
        ? raw.execution
        : raw.execution && typeof raw.execution === 'object'
        ? Object.keys(raw.execution)[0]
        : 'Dry';

    const compactMappings = (raw.mappings || []).map((m: any) => ({
      sensor: m.sensor,
      target: m.target,
      combine: m.combine || 'Multiply',
      inputMin: m.input_min ?? 0,
      inputMax: m.input_max ?? 1,
      outputScale: m.output_scale ?? 1,
      outputBias: m.output_bias ?? 0,
      samples: Array.isArray(m.curve?.samples)
        ? m.curve.samples.map((v: number) => Math.round(v * 1000) / 1000)
        : undefined,
    }));

    brushesCatalog.push({
      id: meta.id,
      slug: meta.variant,
      group: meta.group,
      family: familyForGroup(meta.group),
      nameVi,
      nameEn,
      previewLight: hasLight ? `brushes/previews/${lightName}` : null,
      previewDark: hasDark ? `brushes/previews/${darkName}` : null,
      execution: meta.group === 'Eraser' && execution === 'Dry' ? 'Erase' : execution,
      tipSlugs,
      diameter: Math.max(2, Math.min(300, Math.round((raw.diameter ?? 24) * 10) / 10)),
      opacity: Math.round((raw.opacity ?? 1) * 1000) / 1000,
      hardness: Math.round((raw.hardness ?? 0.8) * 1000) / 1000,
      flow: Math.round((raw.flow ?? 1) * 1000) / 1000,
      spacing: Math.max(0.02, Math.round((raw.spacing ?? 0.12) * 1000) / 1000),
      aspect: Math.round((raw.aspect ?? 1) * 1000) / 1000,
      angleRad: Math.round((raw.angle_radians ?? 0) * 1000) / 1000,
      mappings: compactMappings,
      stabilization: Math.round((raw.stabilization?.strength ?? 0.1) * 1000) / 1000,
      taper: {
        mode: raw.taper?.mode ?? 'Off',
        startWidths: raw.taper?.fixed_widths?.[0] ?? 5,
        endWidths: raw.taper?.fixed_widths?.[1] ?? 5,
        startShare: raw.taper?.proportional_shares?.[0] ?? 0.3,
        endShare: raw.taper?.proportional_shares?.[1] ?? 0.3,
        pointiness: raw.taper?.pointiness ?? 0.5,
      },
      shape: {
        count: raw.shape?.count ?? 1,
        countJitter: raw.shape?.count_jitter ?? 0,
        sizeJitter: raw.shape?.size_jitter ?? 0,
        rotationJitter: raw.shape?.rotation_jitter ?? 0,
        followDirection: raw.shape?.follow_direction ?? 0,
        followTilt: raw.shape?.follow_tilt ?? 0,
        flipX: raw.shape?.flip_x_probability ?? 0,
        flipY: raw.shape?.flip_y_probability ?? 0,
        watercolorTip: raw.shape?.watercolor_tip ?? 'Round',
      },
      path: {
        spacingJitter: raw.path?.spacing_jitter ?? 0,
        jitterAlong: raw.path?.jitter_along ?? 0,
        jitterAcross: raw.path?.jitter_across ?? 0,
        scatterRadial: Boolean(raw.path?.scatter_radial),
      },
      grain: {
        depth: raw.grain?.depth ?? 0,
        textureSlug: grainTextureSlug,
        paperId: grainPaperId,
        placement: raw.grain?.placement ?? 'CanvasFixed',
        mode: raw.grain?.mode ?? 'Multiply',
        scale: raw.grain?.scale ?? 1,
        contrast: raw.grain?.contrast ?? 0,
        invert: Boolean(raw.grain?.invert),
      },
      colorDynamics: {
        hueJitter: raw.color_dynamics?.stamp_hue_jitter ?? 0,
        satJitter: raw.color_dynamics?.stamp_saturation_jitter ?? 0,
        lightJitter: raw.color_dynamics?.stamp_lightness_jitter ?? 0,
        secondaryJitter: raw.color_dynamics?.stamp_secondary_jitter ?? 0,
      },
      rendering: {
        blendMode: raw.rendering?.blend_mode ?? 'Normal',
        accumulation: raw.rendering?.accumulation ?? 'Flow',
        wetEdge: raw.rendering?.wet_edge ?? 0,
        burntEdge: raw.rendering?.burnt_edge ?? 0,
        edgeWidth: raw.rendering?.edge_width ?? 0,
        antiAliasing: raw.rendering?.anti_aliasing !== false,
      },
      wetMix: {
        paintLoad: raw.wet_mix?.amount_of_paint ?? 1,
        charge: raw.wet_mix?.charge ?? 1,
        depletion: raw.wet_mix?.charge_depletion ?? 0,
        dilution: raw.wet_mix?.dilution ?? 0,
        pull: raw.wet_mix?.pull ?? 0,
        blur: raw.wet_mix?.blur ?? 0,
        mixSpace: raw.wet_mix?.mix_space ?? 'Paint',
      },
      deform: raw.deform
        ? {
            mode: raw.deform.mode ?? 'Push',
            strength: raw.deform.strength ?? 0.5,
            momentum: raw.deform.momentum ?? 0,
            distortion: raw.deform.distortion ?? 0,
          }
        : undefined,
      blender: raw.blender
        ? {
            kind: raw.blender.kind ?? 'Soft',
            reach: raw.blender.reach ?? 0.15,
            rate: raw.blender.rate ?? 15,
            character: raw.blender.character ?? 0,
            scale: raw.blender.scale ?? 0,
            cellSize: raw.blender.cell_size ?? 1,
          }
        : undefined,
      contact: raw.contact
        ? {
            paper: raw.contact.paper ?? 0.6,
            pressureGain: raw.contact.pressure_gain ?? 1,
            dry: raw.contact.dry
              ? {
                  softness: raw.contact.dry.softness ?? 0.15,
                  loading: raw.contact.dry.loading ?? 0.5,
                  poses: raw.contact.dry.poses,
                }
              : null,
          }
        : null,
    });
  }

  // 3. Optimize referenced brush tips (converted from white-on-black grayscale to true RGBA alpha masks!) & grain textures
  let tipBytes = 0;
  for (const slug of referencedTips) {
    const src = path.join(srcTipsDir, `${slug}.png`);
    const dst = path.join(OUT_DIR, 'brushes/tips', `${slug}.webp`);
    const { data, info } = await sharp(src)
      .resize(128, 128, { fit: 'inside', withoutEnlargement: true })
      .grayscale()
      .raw()
      .toBuffer({ resolveWithObject: true });

    const rgba = Buffer.alloc(info.width * info.height * 4);
    for (let i = 0; i < info.width * info.height; i += 1) {
      const alpha = data[i];
      const o = i * 4;
      rgba[o] = 255;
      rgba[o + 1] = 255;
      rgba[o + 2] = 255;
      rgba[o + 3] = alpha;
    }

    const buf = await sharp(rgba, {
      raw: { width: info.width, height: info.height, channels: 4 },
    })
      .webp({ quality: 86, alphaQuality: 92, effort: 5 })
      .toBuffer();
    fs.writeFileSync(dst, buf);
    tipBytes += buf.length;
  }

  let texBytes = 0;
  for (const slug of referencedTextures) {
    const src = path.join(srcTexDir, `${slug}.png`);
    const dst = path.join(OUT_DIR, 'brushes/textures', `${slug}.webp`);
    const buf = await sharp(src)
      .resize(192, 192, { fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 80, effort: 5 })
      .toBuffer();
    fs.writeFileSync(dst, buf);
    texBytes += buf.length;
  }

  // 4. Parse 38 Paper textures from assets/filters/textures.json
  const texturesJson = JSON.parse(
    fs.readFileSync(path.join(SRC_REPO, 'assets/filters/textures.json'), 'utf8')
  );
  const papersCatalog: any[] = [
    {
      id: 'none',
      family: 'smooth',
      nameVi: 'Giấy trơn (Không vân)',
      nameEn: 'Smooth (No Grain)',
      roughness: 0,
      scale: 1,
      seed: 0,
    },
  ];
  for (const f of texturesJson.filters || []) {
    const prog = f.program;
    const baseDefaults: Record<string, number> = {};
    for (const p of prog.parameters || []) {
      if (p.default?.kind === 'number') baseDefaults[p.key] = p.default.value;
    }
    for (const preset of f.presets || []) {
      const lbl = resolveLabel(preset.label, viResources, enResources, preset.id);
      const vals: Record<string, number> = { ...baseDefaults };
      for (const [k, v] of Object.entries(preset.values || {})) {
        if ((v as any)?.kind === 'number') vals[k] = (v as any).value;
      }
      papersCatalog.push({
        id: preset.id,
        family: prog.id,
        nameVi: lbl.vi,
        nameEn: lbl.en,
        period: prog.period ?? 128,
        params: vals,
      });
    }
  }

  // 5. Parse all 58 Filters from assets/filters/manifest.json + copy preview webps
  const filterManifest = JSON.parse(
    fs.readFileSync(path.join(SRC_REPO, 'assets/filters/manifest.json'), 'utf8')
  );
  const filterCategories = (filterManifest.categories || []).map((c: any) => {
    const lbl = resolveLabel(c.label, viResources, enResources, c.id);
    return { id: c.id, nameVi: lbl.vi, nameEn: lbl.en };
  });

  const srcFilterPrevDir = path.join(SRC_REPO, 'assets/filter-previews');
  const filtersCatalog: any[] = [];
  let filterPrevCount = 0;

  for (const f of filterManifest.filters || []) {
    const prog = f.program;
    const lbl = resolveLabel(prog.label, viResources, enResources, prog.id);
    const prevFile = `${prog.id}.webp`;
    const hasPrev = fs.existsSync(path.join(srcFilterPrevDir, prevFile));
    if (hasPrev) {
      fs.copyFileSync(
        path.join(srcFilterPrevDir, prevFile),
        path.join(OUT_DIR, 'filters/previews', prevFile)
      );
      filterPrevCount++;
    }
    const params = (prog.parameters || [])
      .filter((p: any) => p.kind?.kind === 'number' || p.kind?.kind === 'bool')
      .map((p: any) => {
        const pl = resolveLabel(p.label, viResources, enResources, p.key);
        return {
          key: p.key,
          nameVi: pl.vi,
          nameEn: pl.en,
          type: p.kind.kind,
          defaultValue: p.default?.value ?? 0,
          min: p.kind.min ?? 0,
          max: p.kind.max ?? 100,
          step: p.kind.step ?? 1,
          unit: p.kind.unit || '',
        };
      });

    filtersCatalog.push({
      id: prog.id,
      category: f.category,
      nameVi: lbl.vi,
      nameEn: lbl.en,
      preview: hasPrev ? `filters/previews/${prevFile}` : null,
      params,
    });
  }

  // Write JSON catalogs & manifest
  fs.writeFileSync(
    path.join(OUT_DIR, 'brushes/catalog.json'),
    JSON.stringify({ groups: groupDefs, brushes: brushesCatalog })
  );
  fs.writeFileSync(path.join(OUT_DIR, 'papers/catalog.json'), JSON.stringify({ papers: papersCatalog }));
  fs.writeFileSync(
    path.join(OUT_DIR, 'filters/catalog.json'),
    JSON.stringify({ categories: filterCategories, filters: filtersCatalog })
  );
  fs.writeFileSync(
    path.join(OUT_DIR, 'manifest.json'),
    JSON.stringify(
      {
        version: 1,
        generatedAt: new Date().toISOString(),
        brushCount: brushesCatalog.length,
        groupCount: groupDefs.length,
        tipCount: referencedTips.size,
        textureCount: referencedTextures.size,
        paperCount: papersCatalog.length,
        filterCount: filtersCatalog.length,
        paths: {
          brushes: 'brushes/catalog.json',
          papers: 'papers/catalog.json',
          filters: 'filters/catalog.json',
        },
      },
      null,
      2
    )
  );

  // Report total size
  let totalBytes = 0;
  function walk(dir: string) {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, ent.name);
      if (ent.isDirectory()) walk(full);
      else totalBytes += fs.statSync(full).size;
    }
  }
  walk(OUT_DIR);

  console.log(
    JSON.stringify(
      {
        brushes: brushesCatalog.length,
        groups: groupDefs.length,
        previewsCopied: previewCount,
        tipsOptimized: referencedTips.size,
        tipsMB: Number((tipBytes / 1024 / 1024).toFixed(2)),
        texturesOptimized: referencedTextures.size,
        texturesMB: Number((texBytes / 1024 / 1024).toFixed(2)),
        papers: papersCatalog.length,
        filters: filtersCatalog.length,
        filterPreviewsCopied: filterPrevCount,
        totalMB: Number((totalBytes / 1024 / 1024).toFixed(2)),
      },
      null,
      2
    )
  );
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
