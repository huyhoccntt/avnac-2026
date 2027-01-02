import {
  resolveCanvasFontFamily,
  type DesignElement,
  type DesignTextElement,
} from './anvaDesignLogic';

export type AutoFitMode = 'smart' | 'optical-lockup' | 'uniform' | 'tidy';

export type GroupAlignMode = 'left' | 'centerH' | 'right' | 'top' | 'centerV' | 'bottom';

export type TextWidthMeasurer = (
  text: string,
  fontCss: string,
  fontSize: number,
  bold: boolean,
  italic: boolean
) => number;

export interface AutoFitResult {
  updatedById: Map<string, DesignElement>;
  summaryVi: string;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function roundToGrid(value: number, grid = 4): number {
  return Math.round(value / grid) * grid;
}

const NARROW_CHARS = new Set(['i', 'l', 'I', 'j', '!', '.', ',', ':', ';', '|', ' ']);
const WIDE_CHARS = new Set(['M', 'W', 'm', 'w', 'Đ', 'đ', 'O', 'Q', 'G', 'D', 'H', 'N']);

/**
 * Deterministic fallback glyph width estimator used in unit tests or headless environments
 * where a browser Canvas 2D context is unavailable.
 */
export const defaultMeasureTextWidth: TextWidthMeasurer = (
  text,
  _fontCss,
  fontSize,
  bold
) => {
  if (!text) return 0;
  let units = 0;
  for (const ch of text) {
    if (NARROW_CHARS.has(ch)) {
      units += ch === ' ' ? 0.28 : 0.30;
    } else if (WIDE_CHARS.has(ch)) {
      units += ch === ch.toUpperCase() && ch !== ch.toLowerCase() ? 0.84 : 0.78;
    } else if (ch !== ch.toLowerCase() && ch === ch.toUpperCase()) {
      units += 0.66;
    } else {
      units += 0.54;
    }
  }
  const boldFactor = bold ? 1.07 : 1;
  return units * fontSize * boldFactor;
};

let cachedMeasureCanvas: HTMLCanvasElement | null = null;

/**
 * Creates a browser Canvas 2D text measurer using the resolved font stack so Auto Fit
 * matches rendered glyph widths accurately across HarmonyOS Sans, Google, Canva & Font Anva.
 */
export function createCanvasTextWidthMeasurer(): TextWidthMeasurer {
  if (typeof document === 'undefined') return defaultMeasureTextWidth;
  return (text, fontCss, fontSize, bold, italic) => {
    try {
      if (!cachedMeasureCanvas) {
        cachedMeasureCanvas = document.createElement('canvas');
      }
      const ctx = cachedMeasureCanvas.getContext('2d');
      if (!ctx) return defaultMeasureTextWidth(text, fontCss, fontSize, bold, italic);
      const style = italic ? 'italic ' : '';
      const weight = bold ? '700' : '400';
      ctx.font = `${style}${weight} ${fontSize}px ${resolveCanvasFontFamily(fontCss)}`;
      return ctx.measureText(text).width;
    } catch {
      return defaultMeasureTextWidth(text, fontCss, fontSize, bold, italic);
    }
  };
}

function getEffectiveText(el: DesignTextElement): string {
  return el.uppercase ? el.text.toUpperCase() : el.text;
}

function estimateWrappedLineCount(
  text: string,
  maxWidth: number,
  fontCss: string,
  fontSize: number,
  bold: boolean,
  italic: boolean,
  measure: TextWidthMeasurer
): number {
  const safeMaxW = Math.max(40, maxWidth);
  const paragraphs = text.split('\n');
  let totalLines = 0;
  for (const para of paragraphs) {
    const trimmed = para.trim();
    if (!trimmed) {
      totalLines += 1;
      continue;
    }
    const words = trimmed.split(/\s+/);
    let current = '';
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (current && measure(candidate, fontCss, fontSize, bold, italic) > safeMaxW) {
        totalLines += 1;
        current = word;
      } else {
        current = candidate;
      }
    }
    if (current) totalLines += 1;
  }
  return Math.max(1, totalLines);
}

function measureLongestNaturalLine(
  text: string,
  fontCss: string,
  fontSize: number,
  bold: boolean,
  italic: boolean,
  measure: TextWidthMeasurer
): number {
  const lines = text.split('\n');
  let maxW = 0;
  for (const line of lines) {
    maxW = Math.max(maxW, measure(line.trim(), fontCss, fontSize, bold, italic));
  }
  return maxW;
}

function isLikelyUppercaseText(text: string): boolean {
  const letters = text.replace(/[^a-zA-ZÀ-ỹ]/g, '');
  if (!letters) return false;
  return letters === letters.toUpperCase();
}

export function computeOpticalTextBox(
  el: DesignTextElement,
  fontSize: number,
  lineHeight: number,
  targetWidth: number,
  bold: boolean,
  fontFamily: string,
  measure: TextWidthMeasurer
): { width: number; height: number; lines: number } {
  const text = getEffectiveText(el);
  const width = Math.max(80, Math.round(targetWidth));
  const lines = estimateWrappedLineCount(
    text,
    width - 6,
    fontFamily,
    fontSize,
    bold,
    Boolean(el.italic),
    measure
  );
  const height = Math.ceil(lines * fontSize * lineHeight + Math.max(8, fontSize * 0.22));
  return { width, height, lines };
}

function getGroupBounds(elements: readonly DesignElement[]) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const el of elements) {
    minX = Math.min(minX, el.x);
    minY = Math.min(minY, el.y);
    maxX = Math.max(maxX, el.x + el.width);
    maxY = Math.max(maxY, el.y + el.height);
  }
  return {
    minX,
    minY,
    maxX,
    maxY,
    width: Math.max(1, maxX - minX),
    height: Math.max(1, maxY - minY),
    centerX: (minX + maxX) * 0.5,
    centerY: (minY + maxY) * 0.5,
  };
}

/**
 * Aligns multiple selected unlocked elements relative to their shared bounding box
 * (matching Canva's batch alignment controls).
 */
export function alignSelectedGroup(
  elements: readonly DesignElement[],
  mode: GroupAlignMode,
  canvasWidth: number,
  canvasHeight: number
): Map<string, DesignElement> {
  const unlocked = elements.filter((el) => !el.locked);
  const updatedById = new Map<string, DesignElement>();
  if (unlocked.length === 0) return updatedById;

  if (unlocked.length === 1) {
    const el = unlocked[0];
    let x = el.x;
    let y = el.y;
    if (mode === 'left') x = 0;
    else if (mode === 'centerH') x = (canvasWidth - el.width) * 0.5;
    else if (mode === 'right') x = canvasWidth - el.width;
    else if (mode === 'top') y = 0;
    else if (mode === 'centerV') y = (canvasHeight - el.height) * 0.5;
    else if (mode === 'bottom') y = canvasHeight - el.height;
    updatedById.set(el.id, { ...el, x: Math.round(x), y: Math.round(y) });
    return updatedById;
  }

  const bounds = getGroupBounds(unlocked);
  for (const el of unlocked) {
    let x = el.x;
    let y = el.y;
    if (mode === 'left') x = bounds.minX;
    else if (mode === 'centerH') x = bounds.centerX - el.width * 0.5;
    else if (mode === 'right') x = bounds.maxX - el.width;
    else if (mode === 'top') y = bounds.minY;
    else if (mode === 'centerV') y = bounds.centerY - el.height * 0.5;
    else if (mode === 'bottom') y = bounds.maxY - el.height;
    updatedById.set(el.id, { ...el, x: Math.round(x), y: Math.round(y) });
  }
  return updatedById;
}

function runTidyLayout(
  unlocked: readonly DesignElement[],
  canvasWidth: number,
  canvasHeight: number
): AutoFitResult {
  const updatedById = new Map<string, DesignElement>();
  const pad = 24;
  const orig = getGroupBounds(unlocked);
  const centerX =
    Math.abs(orig.centerX - canvasWidth * 0.5) <= 90 ? canvasWidth * 0.5 : orig.centerX;
  const centerY = orig.centerY;

  const isHorizontal = orig.width > orig.height * 1.25;
  if (isHorizontal) {
    const sorted = [...unlocked].sort((a, b) => a.x - b.x || a.y - b.y);
    const totalItemW = sorted.reduce((acc, el) => acc + el.width, 0);
    const rawGap =
      sorted.length > 1 ? (orig.width - totalItemW) / (sorted.length - 1) : 16;
    const gap = Math.max(16, roundToGrid(rawGap, 8));
    const totalW = totalItemW + gap * (sorted.length - 1);
    let cursorX = clamp(
      centerX - totalW * 0.5,
      pad,
      Math.max(pad, canvasWidth - pad - totalW)
    );
    for (const el of sorted) {
      const nextY = clamp(
        centerY - el.height * 0.5,
        pad,
        Math.max(pad, canvasHeight - pad - el.height)
      );
      updatedById.set(el.id, { ...el, x: Math.round(cursorX), y: Math.round(nextY) });
      cursorX += el.width + gap;
    }
    return {
      updatedById,
      summaryVi: `Đã chia đều theo hàng ngang & căn giữa (${sorted.length} đối tượng).`,
    };
  }

  const sorted = [...unlocked].sort((a, b) => a.y - b.y || a.x - b.x);
  const totalItemH = sorted.reduce((acc, el) => acc + el.height, 0);
  const rawGap =
    sorted.length > 1 ? (orig.height - totalItemH) / (sorted.length - 1) : 16;
  const gap = Math.max(16, roundToGrid(rawGap, 8));
  const totalH = totalItemH + gap * (sorted.length - 1);
  let cursorY = clamp(
    centerY - totalH * 0.5,
    pad,
    Math.max(pad, canvasHeight - pad - totalH)
  );
  for (const el of sorted) {
    const nextX = clamp(
      centerX - el.width * 0.5,
      pad,
      Math.max(pad, canvasWidth - pad - el.width)
    );
    updatedById.set(el.id, { ...el, x: Math.round(nextX), y: Math.round(cursorY) });
    cursorY += el.height + gap;
  }
  return {
    updatedById,
    summaryVi: `Đã dọn gọn & chia đều khoảng cách (${sorted.length} đối tượng).`,
  };
}

/**
 * Smart Canva-style Typography & Layout Auto-Fit Engine.
 * - `'smart'`: Harmonizes fontFamily, applies Golden Ratio typographic hierarchy, balances
 *   subtitle width optically against headline, aligns cleanly, removes overlaps on a 4px/8px grid.
 * - `'optical-lockup'`: Solves font sizes so every selected text line matches the exact same
 *   edge-to-edge optical width (classic poster typography lockup).
 * - `'uniform'`: Equalizes fontFamily, fontSize, weight, italic, alignment & even spacing.
 * - `'tidy'`: Aligns cross-axis and distributes any mixed elements evenly with zero overlap.
 */
export function runSmartAutoFit(
  elements: readonly DesignElement[],
  canvasWidth: number,
  canvasHeight: number,
  mode: AutoFitMode = 'smart',
  measure: TextWidthMeasurer = defaultMeasureTextWidth
): AutoFitResult {
  const unlocked = elements.filter((el) => !el.locked);
  const updatedById = new Map<string, DesignElement>();
  if (unlocked.length < 2) {
    return {
      updatedById,
      summaryVi: 'Cần chọn ít nhất 2 đối tượng không bị khóa.',
    };
  }

  const allText = unlocked.every((el): el is DesignTextElement => el.type === 'text');
  if (mode === 'tidy' || !allText) {
    return runTidyLayout(unlocked, canvasWidth, canvasHeight);
  }

  const textItems = unlocked as DesignTextElement[];
  const pad = 24;
  const orig = getGroupBounds(textItems);
  const targetCenterX =
    Math.abs(orig.centerX - canvasWidth * 0.5) <= 90 ? canvasWidth * 0.5 : orig.centerX;

  // Determine vertical reading order (top-to-bottom, tie-break by larger fontSize then x)
  const sorted = [...textItems].sort(
    (a, b) => a.y - b.y || b.fontSize - a.fontSize || a.x - b.x
  );
  const anchor = sorted[0];
  const anchorFontFamily = anchor.fontFamily;
  const safeMaxW = Math.max(240, Math.round(canvasWidth * 0.86));

  // Unified horizontal text alignment: preserve unanimous left/right, else center optically
  const unanimousAlign = textItems.every((el) => el.align === textItems[0].align)
    ? textItems[0].align
    : 'center';
  const unifiedAlign: 'left' | 'center' | 'right' =
    mode === 'optical-lockup'
      ? 'center'
      : unanimousAlign === 'left' || unanimousAlign === 'right'
      ? unanimousAlign
      : 'center';

  interface PlannedText {
    el: DesignTextElement;
    fontFamily: string;
    fontSize: number;
    bold: boolean;
    italic: boolean;
    align: 'left' | 'center' | 'right';
    lineHeight: number;
    width: number;
    height: number;
  }

  const planned: PlannedText[] = [];

  if (mode === 'smart') {
    const headlineText = getEffectiveText(anchor);
    let headlineSize = clamp(Math.round(anchor.fontSize), 32, 136);
    const headlineBold = true;
    let headlineNaturalW = measureLongestNaturalLine(
      headlineText,
      anchorFontFamily,
      headlineSize,
      headlineBold,
      Boolean(anchor.italic),
      measure
    );
    if (headlineNaturalW > safeMaxW - 24 && headlineNaturalW > 0) {
      headlineSize = Math.max(
        28,
        Math.floor(headlineSize * ((safeMaxW - 24) / headlineNaturalW))
      );
      headlineNaturalW = measureLongestNaturalLine(
        headlineText,
        anchorFontFamily,
        headlineSize,
        headlineBold,
        Boolean(anchor.italic),
        measure
      );
    }

    const targetWidth = Math.max(
      260,
      Math.min(safeMaxW, Math.ceil(headlineNaturalW + 24))
    );
    const headlineBox = computeOpticalTextBox(
      anchor,
      headlineSize,
      1.12,
      targetWidth,
      headlineBold,
      anchorFontFamily,
      measure
    );
    planned.push({
      el: anchor,
      fontFamily: anchorFontFamily,
      fontSize: headlineSize,
      bold: headlineBold,
      italic: Boolean(anchor.italic),
      align: unifiedAlign,
      lineHeight: 1.12,
      width: headlineBox.width,
      height: headlineBox.height,
    });

    let prevSize = headlineSize;
    for (let i = 1; i < sorted.length; i += 1) {
      const item = sorted[i];
      const text = getEffectiveText(item);
      if (i === 1) {
        // Subtitle: Golden Ratio modular scale + optical width balance beneath headline
        const isUpperShort = text.trim().length <= 42 && isLikelyUppercaseText(text);
        const subBold = isUpperShort;
        let subSize = clamp(
          Math.round(headlineSize / 1.618),
          18,
          Math.round(headlineSize * 0.62)
        );
        const maxSubW = targetWidth - 12;
        let subNaturalW = measureLongestNaturalLine(
          text,
          anchorFontFamily,
          subSize,
          subBold,
          Boolean(item.italic),
          measure
        );

        if (subNaturalW > maxSubW && subNaturalW > 0) {
          subSize = Math.max(16, Math.floor(subSize * (maxSubW / subNaturalW)));
        } else if (
          text.trim().length > 0 &&
          text.trim().length <= 42 &&
          subNaturalW > 0 &&
          subNaturalW < headlineNaturalW * 0.78
        ) {
          const desiredW = Math.min(maxSubW, headlineNaturalW * 0.88);
          const boosted = Math.round(subSize * (desiredW / subNaturalW));
          subSize = clamp(boosted, subSize, Math.round(headlineSize * 0.58));
          subNaturalW = measureLongestNaturalLine(
            text,
            anchorFontFamily,
            subSize,
            subBold,
            Boolean(item.italic),
            measure
          );
          if (subNaturalW > maxSubW && subNaturalW > 0) {
            subSize = Math.max(16, Math.floor(subSize * (maxSubW / subNaturalW)));
          }
        }

        const subFinalBold = isUpperShort && subSize <= Math.round(headlineSize * 0.52);
        const subBox = computeOpticalTextBox(
          item,
          subSize,
          1.24,
          targetWidth,
          subFinalBold,
          anchorFontFamily,
          measure
        );
        planned.push({
          el: item,
          fontFamily: anchorFontFamily,
          fontSize: subSize,
          bold: subFinalBold,
          italic: Boolean(item.italic),
          align: unifiedAlign,
          lineHeight: 1.24,
          width: subBox.width,
          height: subBox.height,
        });
        prevSize = subSize;
      } else {
        // Supporting / body text
        const bodySize = clamp(
          Math.round(headlineSize / 2.6),
          14,
          Math.max(14, Math.round(prevSize * 0.82))
        );
        const bodyBox = computeOpticalTextBox(
          item,
          bodySize,
          1.45,
          targetWidth,
          false,
          anchorFontFamily,
          measure
        );
        planned.push({
          el: item,
          fontFamily: anchorFontFamily,
          fontSize: bodySize,
          bold: false,
          italic: Boolean(item.italic),
          align: unifiedAlign,
          lineHeight: 1.45,
          width: bodyBox.width,
          height: bodyBox.height,
        });
        prevSize = bodySize;
      }
    }
  } else if (mode === 'optical-lockup') {
    const headlineNaturalW = measureLongestNaturalLine(
      getEffectiveText(anchor),
      anchorFontFamily,
      clamp(Math.round(anchor.fontSize), 24, 150),
      true,
      Boolean(anchor.italic),
      measure
    );
    const lockupW = Math.max(
      280,
      Math.min(safeMaxW, Math.round(Math.max(orig.width, headlineNaturalW)))
    );
    const contentTargetW = Math.max(200, lockupW - 12);

    for (const item of sorted) {
      const text = getEffectiveText(item);
      let size = clamp(Math.round(item.fontSize), 16, 150);
      for (let pass = 0; pass < 2; pass += 1) {
        const w = measureLongestNaturalLine(
          text,
          anchorFontFamily,
          size,
          true,
          Boolean(item.italic),
          measure
        );
        if (w <= 0) break;
        size = clamp(Math.round(size * (contentTargetW / w)), 16, 150);
      }
      const box = computeOpticalTextBox(
        item,
        size,
        1.08,
        lockupW,
        true,
        anchorFontFamily,
        measure
      );
      planned.push({
        el: item,
        fontFamily: anchorFontFamily,
        fontSize: size,
        bold: true,
        italic: Boolean(item.italic),
        align: 'center',
        lineHeight: 1.08,
        width: lockupW,
        height: box.height,
      });
    }
  } else {
    // 'uniform': equalize font, size, weight, italic, align, box width & even spacing
    const uniformSize = clamp(Math.round(anchor.fontSize), 14, 136);
    const uniformBold = Boolean(anchor.bold);
    const uniformItalic = Boolean(anchor.italic);
    let maxNaturalW = 0;
    for (const item of sorted) {
      maxNaturalW = Math.max(
        maxNaturalW,
        measureLongestNaturalLine(
          getEffectiveText(item),
          anchorFontFamily,
          uniformSize,
          uniformBold,
          uniformItalic,
          measure
        )
      );
    }
    const uniformW = Math.max(
      260,
      Math.min(safeMaxW, Math.ceil(maxNaturalW + 24))
    );
    for (const item of sorted) {
      const box = computeOpticalTextBox(
        item,
        uniformSize,
        1.24,
        uniformW,
        uniformBold,
        anchorFontFamily,
        measure
      );
      planned.push({
        el: item,
        fontFamily: anchorFontFamily,
        fontSize: uniformSize,
        bold: uniformBold,
        italic: uniformItalic,
        align: unifiedAlign,
        lineHeight: 1.24,
        width: uniformW,
        height: box.height,
      });
    }
  }

  // Compute vertical gaps on a clean 4px/8px typographic rhythm grid
  const gaps: number[] = [];
  for (let i = 0; i < planned.length - 1; i += 1) {
    const nextSize = planned[i + 1].fontSize;
    if (mode === 'optical-lockup') {
      const minSize = Math.min(planned[i].fontSize, nextSize);
      gaps.push(Math.max(6, roundToGrid(minSize * 0.22, 4)));
    } else if (mode === 'uniform') {
      gaps.push(Math.max(12, roundToGrid(planned[i].fontSize * 0.4, 4)));
    } else if (i === 0) {
      gaps.push(Math.max(8, roundToGrid(nextSize * 0.32, 4)));
    } else {
      gaps.push(Math.max(12, roundToGrid(nextSize * 0.55, 4)));
    }
  }

  const totalHeight =
    planned.reduce((acc, p) => acc + p.height, 0) +
    gaps.reduce((acc, g) => acc + g, 0);

  let cursorY = clamp(
    orig.centerY - totalHeight * 0.5,
    pad,
    Math.max(pad, canvasHeight - pad - totalHeight)
  );

  for (let i = 0; i < planned.length; i += 1) {
    const p = planned[i];
    let nextX: number;
    if (unifiedAlign === 'left') {
      nextX = clamp(orig.minX, pad, Math.max(pad, canvasWidth - pad - p.width));
    } else if (unifiedAlign === 'right') {
      nextX = clamp(orig.maxX - p.width, pad, Math.max(pad, canvasWidth - pad - p.width));
    } else {
      nextX = clamp(
        targetCenterX - p.width * 0.5,
        pad,
        Math.max(pad, canvasWidth - pad - p.width)
      );
    }

    updatedById.set(p.el.id, {
      ...p.el,
      x: Math.round(nextX),
      y: Math.round(cursorY),
      width: Math.round(p.width),
      height: Math.round(p.height),
      rotation: 0,
      fontFamily: p.fontFamily,
      fontSize: p.fontSize,
      bold: p.bold,
      italic: p.italic,
      align: p.align,
      lineHeight: p.lineHeight,
    });
    cursorY += p.height + (gaps[i] ?? 0);
  }

  const summaryVi =
    mode === 'optical-lockup'
      ? `Đã khớp bề rộng Poster Lockup (${planned.length} chữ).`
      : mode === 'uniform'
      ? `Đã đồng bộ cùng font, cỡ chữ & khoảng cách (${planned.length} chữ).`
      : `Đã Auto Fit chuẩn Typography (${planned.length} chữ, đồng bộ font & căn giữa).`;

  return { updatedById, summaryVi };
}
