// Zero-dependency pure TypeScript exporters for Anva Design:
// PKZIP archives (.zip), binary PDF 1.4 (.pdf), and OOXML PowerPoint (.pptx).
import type {
  DesignBackground,
  DesignElement,
  DesignPage,
  DesignShapeElement,
  DesignTextElement,
} from './anvaDesignLogic';

export type DesignExportFormat =
  | 'png'
  | 'jpg'
  | 'webp'
  | 'pdf-standard'
  | 'pdf-print'
  | 'pptx'
  | 'json';

export type PptxExportMode = 'editable' | 'flattened';

export interface ZipFileEntry {
  name: string;
  data: Uint8Array;
}

export interface PdfJpegPageInput {
  widthPx: number;
  heightPx: number;
  imageWidthPx: number;
  imageHeightPx: number;
  jpegBytes: Uint8Array;
}

export interface PptxSlideInput {
  page: DesignPage;
  flattenedImageBytes?: Uint8Array;
  flattenedExt?: 'jpg' | 'png';
  elementImages?: Map<string, { bytes: Uint8Array; ext: 'png' | 'jpg' }>;
}

const textEncoder = new TextEncoder();

function encodeUtf8(str: string): Uint8Array {
  return textEncoder.encode(str);
}

function concatBytes(chunks: readonly Uint8Array[]): Uint8Array {
  let total = 0;
  for (const c of chunks) total += c.length;
  const out = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.length;
  }
  return out;
}

// ---------- Common Helpers ----------

export function sanitizeExportFileName(title: string, ext: string): string {
  const cleanExt = ext.replace(/^\./, '').toLowerCase() || 'bin';
  const stripped = (title || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .replace(/[^a-zA-Z0-9\s_-]+/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .toLowerCase();
  const base = stripped || 'anva-design';
  return `${base}.${cleanExt}`;
}

export function dataUrlToBytes(dataUrl: string): Uint8Array {
  const commaIdx = dataUrl.indexOf(',');
  const base64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
  if (typeof Buffer !== 'undefined' && typeof Buffer.from === 'function') {
    const buf = Buffer.from(base64, 'base64');
    return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
  }
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function triggerBrowserDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// ---------- Pure PKZIP Store Archive Builder ----------

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let c = i;
    for (let j = 0; j < 8; j += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

export function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) {
    crc = CRC32_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

export function buildZipArchive(files: readonly ZipFileEntry[]): Uint8Array {
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  for (const file of files) {
    const nameBytes = encodeUtf8(file.name);
    const data = file.data;
    const checksum = crc32(data);

    // Local file header (30 bytes + filename)
    const lh = new Uint8Array(30);
    const lv = new DataView(lh.buffer);
    lv.setUint32(0, 0x04034b50, true); // Local file header signature
    lv.setUint16(4, 20, true); // Version needed (2.0)
    lv.setUint16(6, 0x0800, true); // UTF-8 filename flag
    lv.setUint16(8, 0, true); // Store (no compression)
    lv.setUint16(10, 0, true); // Mod time
    lv.setUint16(12, 0, true); // Mod date
    lv.setUint32(14, checksum, true);
    lv.setUint32(18, data.length, true); // Compressed size
    lv.setUint32(22, data.length, true); // Uncompressed size
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true); // Extra field length

    localParts.push(lh, nameBytes, data);

    // Central directory header (46 bytes + filename)
    const ch = new Uint8Array(46);
    const cv = new DataView(ch.buffer);
    cv.setUint32(0, 0x02014b50, true); // Central directory signature
    cv.setUint16(4, 20, true); // Version made by
    cv.setUint16(6, 20, true); // Version needed
    cv.setUint16(8, 0x0800, true); // UTF-8 flag
    cv.setUint16(10, 0, true); // Store
    cv.setUint16(12, 0, true);
    cv.setUint16(14, 0, true);
    cv.setUint32(16, checksum, true);
    cv.setUint32(20, data.length, true);
    cv.setUint32(24, data.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true); // Extra length
    cv.setUint16(32, 0, true); // Comment length
    cv.setUint16(34, 0, true); // Disk number
    cv.setUint16(36, 0, true); // Internal attrs
    cv.setUint32(38, 0, true); // External attrs
    cv.setUint32(42, offset, true); // Relative offset of local header

    centralParts.push(ch, nameBytes);
    offset += lh.length + nameBytes.length + data.length;
  }

  let centralSize = 0;
  for (const part of centralParts) centralSize += part.length;

  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true); // End of central directory signature
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  return concatBytes([...localParts, ...centralParts, eocd]);
}

// ---------- Pure Binary PDF 1.4 Generator ----------

function escapePdfString(input: string): string {
  return input
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

function fmtPdfNum(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/\.?0+$/, '');
}

export function buildPdfFromJpegPages(
  pages: readonly PdfJpegPageInput[],
  title = 'Anva Design'
): Uint8Array {
  const chunks: Uint8Array[] = [];
  let cursor = 0;
  const offsets: number[] = [0]; // index 0 reserved for free object 0

  const push = (bytes: Uint8Array) => {
    chunks.push(bytes);
    cursor += bytes.length;
  };
  const pushStr = (s: string) => push(encodeUtf8(s));

  pushStr('%PDF-1.4\n%\xFF\xFF\xFF\xFF\n');

  const safePages = pages.length > 0 ? pages : [];
  const totalObjects = 3 + safePages.length * 3; // Catalog, Pages, Info + (Image, Content, Page) * N
  const pageObjIds: number[] = [];

  // Placeholder IDs: 1 = Catalog, 2 = Pages, 3 = Info
  const pageStartId = 4;
  for (let i = 0; i < safePages.length; i += 1) {
    pageObjIds.push(pageStartId + i * 3 + 2);
  }

  // Obj 1: Catalog
  offsets[1] = cursor;
  pushStr('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');

  // Obj 2: Pages
  offsets[2] = cursor;
  pushStr(
    `2 0 obj\n<< /Type /Pages /Kids [${pageObjIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${safePages.length} >>\nendobj\n`
  );

  // Obj 3: Info
  offsets[3] = cursor;
  pushStr(
    `3 0 obj\n<< /Title (${escapePdfString(title)}) /Producer (Anva Design PDF Exporter) >>\nendobj\n`
  );

  // Page Objects
  for (let i = 0; i < safePages.length; i += 1) {
    const p = safePages[i];
    const imgObjId = pageStartId + i * 3;
    const contentObjId = imgObjId + 1;
    const pageObjId = imgObjId + 2;

    const wPt = (Math.max(1, p.widthPx) * 72) / 96;
    const hPt = (Math.max(1, p.heightPx) * 72) / 96;

    // Image XObject
    offsets[imgObjId] = cursor;
    pushStr(
      `${imgObjId} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${Math.round(p.imageWidthPx)} /Height ${Math.round(p.imageHeightPx)} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.jpegBytes.length} >>\nstream\n`
    );
    push(p.jpegBytes);
    pushStr('\nendstream\nendobj\n');

    // Content stream
    const stream = `q\n${fmtPdfNum(wPt)} 0 0 ${fmtPdfNum(hPt)} 0 0 cm\n/Im0 Do\nQ\n`;
    const streamBytes = encodeUtf8(stream);
    offsets[contentObjId] = cursor;
    pushStr(
      `${contentObjId} 0 obj\n<< /Length ${streamBytes.length} >>\nstream\n`
    );
    push(streamBytes);
    pushStr('endstream\nendobj\n');

    // Page object
    offsets[pageObjId] = cursor;
    pushStr(
      `${pageObjId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${fmtPdfNum(wPt)} ${fmtPdfNum(hPt)}] /Resources << /XObject << /Im0 ${imgObjId} 0 R >> >> /Contents ${contentObjId} 0 R >>\nendobj\n`
    );
  }

  // Cross-reference table
  const xrefOffset = cursor;
  pushStr(`xref\n0 ${totalObjects + 1}\n`);
  pushStr('0000000000 65535 f \n');
  for (let id = 1; id <= totalObjects; id += 1) {
    const off = offsets[id] ?? 0;
    pushStr(`${String(off).padStart(10, '0')} 00000 n \n`);
  }

  pushStr(
    `trailer\n<< /Size ${totalObjects + 1} /Root 1 0 R /Info 3 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`
  );

  return concatBytes(chunks);
}

// ---------- Pure OOXML PowerPoint (.pptx) Generator ----------

const PX_TO_EMU = 9525; // 1 CSS px (96 dpi) = 9525 EMU

function escapeXml(raw: string): string {
  return String(raw ?? '')
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function normalizeHex6(color: string | undefined): string | null {
  if (!color) return null;
  const trimmed = color.trim();
  if (!trimmed || trimmed.toLowerCase() === 'transparent') return null;
  const shortMatch = trimmed.match(/^#([0-9a-fA-F]{3})$/);
  if (shortMatch) {
    const [r, g, b] = shortMatch[1].split('');
    return `${r}${r}${g}${g}${b}${b}`.toUpperCase();
  }
  const fullMatch = trimmed.match(/^#([0-9a-fA-F]{6})/);
  if (fullMatch) return fullMatch[1].toUpperCase();
  const rgbMatch = trimmed.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
  if (rgbMatch) {
    const toHex = (v: string) =>
      Math.max(0, Math.min(255, Number(v) || 0))
        .toString(16)
        .padStart(2, '0')
        .toUpperCase();
    return `${toHex(rgbMatch[1])}${toHex(rgbMatch[2])}${toHex(rgbMatch[3])}`;
  }
  return null;
}

function extractPrimaryFontName(cssFamily: string): string {
  const first = (cssFamily || '').split(',')[0]?.trim() || 'Arial';
  const cleaned = first.replace(/^["']|["']$/g, '').trim();
  if (!cleaned || cleaned.startsWith('var(') || cleaned.startsWith('AnvaFont_')) {
    return 'Arial';
  }
  return cleaned;
}

function buildBackgroundXml(bg: DesignBackground): string {
  if (bg.kind === 'gradient' && bg.gradient) {
    const c1 = normalizeHex6(bg.gradient.from) ?? 'FFFFFF';
    const c2 = normalizeHex6(bg.gradient.to) ?? 'EFF6FF';
    const ang = Math.round((((bg.gradient.angle % 360) + 360) % 360) * 60000);
    return `<p:bg><p:bgPr><a:gradFill><a:gsLst><a:gs pos="0"><a:srgbClr val="${c1}"/></a:gs><a:gs pos="100000"><a:srgbClr val="${c2}"/></a:gs></a:gsLst><a:lin ang="${ang}" scaled="1"/></a:gradFill><a:effectLst/></p:bgPr></p:bg>`;
  }
  const hex = normalizeHex6(bg.color) ?? 'FFFFFF';
  return `<p:bg><p:bgPr><a:solidFill><a:srgbClr val="${hex}"/></a:solidFill><a:effectLst/></p:bgPr></p:bg>`;
}

function mapShapeKindToPreset(kind: DesignShapeElement['shapeKind']): string {
  switch (kind) {
    case 'roundedRect':
    case 'badge':
      return 'roundRect';
    case 'ellipse':
      return 'ellipse';
    case 'triangle':
      return 'triangle';
    case 'diamond':
      return 'diamond';
    case 'star':
      return 'star5';
    case 'hexagon':
      return 'hexagon';
    case 'line':
      return 'line';
    case 'arrow':
      return 'rightArrow';
    default:
      return 'rect';
  }
}

function buildTextShapeXml(el: DesignTextElement, shapeId: number): string {
  const x = Math.round(el.x * PX_TO_EMU);
  const y = Math.round(el.y * PX_TO_EMU);
  const cx = Math.max(PX_TO_EMU, Math.round(el.width * PX_TO_EMU));
  const cy = Math.max(PX_TO_EMU, Math.round(el.height * PX_TO_EMU));
  const rot = Math.round((el.rotation || 0) * 60000);
  const algn = el.align === 'center' ? 'ctr' : el.align === 'right' ? 'r' : 'l';
  const sz = Math.max(600, Math.min(20000, Math.round((el.fontSize || 24) * 75)));
  const colorHex = normalizeHex6(el.fillGradient?.from ?? el.fill) ?? '111827';
  const alphaAttr =
    el.opacity < 0.999 ? `<a:alpha val="${Math.round(Math.max(0.05, el.opacity) * 100000)}"/>` : '';
  const typeface = escapeXml(extractPrimaryFontName(el.fontFamily));
  const textContent = el.uppercase ? el.text.toUpperCase() : el.text;
  const paragraphs = textContent.split('\n').map((line) => {
    const uAttr = el.underline ? ' u="sng"' : '';
    const rPr = `<a:rPr lang="vi-VN" sz="${sz}" b="${el.bold ? 1 : 0}" i="${el.italic ? 1 : 0}"${uAttr} dirty="0"><a:solidFill><a:srgbClr val="${colorHex}">${alphaAttr}</a:srgbClr></a:solidFill><a:latin typeface="${typeface}"/></a:rPr>`;
    if (!line) {
      return `<a:p><a:pPr algn="${algn}"/><a:endParaRPr lang="vi-VN" sz="${sz}"/></a:p>`;
    }
    return `<a:p><a:pPr algn="${algn}"/><a:r>${rPr}<a:t>${escapeXml(line)}</a:t></a:r></a:p>`;
  });

  const bgFill =
    el.effect === 'background' && normalizeHex6(el.effectBackground)
      ? `<a:solidFill><a:srgbClr val="${normalizeHex6(el.effectBackground)}"/></a:solidFill>`
      : '<a:noFill/>';

  return `<p:sp>
  <p:nvSpPr>
    <p:cNvPr id="${shapeId}" name="${escapeXml(el.name || `Text ${shapeId}`)}"/>
    <p:cNvSpPr txBox="1"/>
    <p:nvPr/>
  </p:nvSpPr>
  <p:spPr>
    <a:xfrm${rot ? ` rot="${rot}"` : ''}><a:off x="${x}" y="${y}"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm>
    <a:prstGeom prst="rect"><a:avLst/></a:prstGeom>
    ${bgFill}
  </p:spPr>
  <p:txBody>
    <a:bodyPr wrap="square" lIns="45720" tIns="22860" rIns="45720" bIns="22860"/>
    <a:lstStyle/>
    ${paragraphs.join('')}
  </p:txBody>
</p:sp>`;
}

function buildGeomShapeXml(el: DesignShapeElement, shapeId: number): string {
  const x = Math.round(el.x * PX_TO_EMU);
  const y = Math.round(el.y * PX_TO_EMU);
  const cx = Math.max(PX_TO_EMU, Math.round(el.width * PX_TO_EMU));
  const cy = Math.max(PX_TO_EMU, Math.round((el.shapeKind === 'line' ? Math.max(2, el.strokeWidth || 2) : el.height) * PX_TO_EMU));
  const rot = Math.round((el.rotation || 0) * 60000);
  const prst = mapShapeKindToPreset(el.shapeKind);
  const alphaAttr =
    el.opacity < 0.999 ? `<a:alpha val="${Math.round(Math.max(0.05, el.opacity) * 100000)}"/>` : '';

  let fillXml = '<a:noFill/>';
  if (el.shapeKind !== 'line') {
    if (el.fillGradient) {
      const c1 = normalizeHex6(el.fillGradient.from) ?? '2563EB';
      const c2 = normalizeHex6(el.fillGradient.to) ?? '0EA5E9';
      const ang = Math.round((((el.fillGradient.angle % 360) + 360) % 360) * 60000);
      fillXml = `<a:gradFill><a:gsLst><a:gs pos="0"><a:srgbClr val="${c1}">${alphaAttr}</a:srgbClr></a:gs><a:gs pos="100000"><a:srgbClr val="${c2}">${alphaAttr}</a:srgbClr></a:gs></a:gsLst><a:lin ang="${ang}" scaled="1"/></a:gradFill>`;
    } else {
      const fillHex = normalizeHex6(el.fill);
      if (fillHex) {
        fillXml = `<a:solidFill><a:srgbClr val="${fillHex}">${alphaAttr}</a:srgbClr></a:solidFill>`;
      }
    }
  }

  const strokeHex = normalizeHex6(el.stroke);
  const lnXml =
    strokeHex && el.strokeWidth > 0
      ? `<a:ln w="${Math.round(el.strokeWidth * 9525)}"><a:solidFill><a:srgbClr val="${strokeHex}"/></a:solidFill></a:ln>`
      : '<a:ln><a:noFill/></a:ln>';

  return `<p:sp>
  <p:nvSpPr>
    <p:cNvPr id="${shapeId}" name="${escapeXml(el.name || `Shape ${shapeId}`)}"/>
    <p:cNvSpPr/>
    <p:nvPr/>
  </p:nvSpPr>
  <p:spPr>
    <a:xfrm${rot ? ` rot="${rot}"` : ''}><a:off x="${x}" y="${y}"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm>
    <a:prstGeom prst="${prst}"><a:avLst/></a:prstGeom>
    ${fillXml}
    ${lnXml}
  </p:spPr>
  <p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:endParaRPr lang="vi-VN"/></a:p></p:txBody>
</p:sp>`;
}

function buildPictureXml(
  shapeId: number,
  name: string,
  rId: string,
  xPx: number,
  yPx: number,
  wPx: number,
  hPx: number,
  rotationDeg = 0
): string {
  const x = Math.round(xPx * PX_TO_EMU);
  const y = Math.round(yPx * PX_TO_EMU);
  const cx = Math.max(PX_TO_EMU, Math.round(wPx * PX_TO_EMU));
  const cy = Math.max(PX_TO_EMU, Math.round(hPx * PX_TO_EMU));
  const rot = Math.round((rotationDeg || 0) * 60000);
  return `<p:pic>
  <p:nvPicPr>
    <p:cNvPr id="${shapeId}" name="${escapeXml(name)}"/>
    <p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr>
    <p:nvPr/>
  </p:nvPicPr>
  <p:blipFill>
    <a:blip r:embed="${rId}"/>
    <a:stretch><a:fillRect/></a:stretch>
  </p:blipFill>
  <p:spPr>
    <a:xfrm${rot ? ` rot="${rot}"` : ''}><a:off x="${x}" y="${y}"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm>
    <a:prstGeom prst="rect"><a:avLst/></a:prstGeom>
  </p:spPr>
</p:pic>`;
}

export function buildPptxArchive(
  doc: { title: string; width: number; height: number },
  slides: readonly PptxSlideInput[],
  mode: PptxExportMode
): Uint8Array {
  const slideW = Math.round(Math.max(100, doc.width) * PX_TO_EMU);
  const slideH = Math.round(Math.max(100, doc.height) * PX_TO_EMU);
  const files: ZipFileEntry[] = [];

  const slideOverrides: string[] = [];
  const presRels: string[] = [
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="slideMasters/slideMaster1.xml"/>',
    '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="theme/theme1.xml"/>',
  ];
  const sldIdLst: string[] = [];

  for (let i = 0; i < slides.length; i += 1) {
    const slideNum = i + 1;
    const relId = `rId${slideNum + 2}`;
    const sldId = 256 + i;
    const input = slides[i];

    slideOverrides.push(
      `<Override PartName="/ppt/slides/slide${slideNum}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>`
    );
    presRels.push(
      `<Relationship Id="${relId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide${slideNum}.xml"/>`
    );
    sldIdLst.push(`<p:sldId id="${sldId}" r:id="${relId}"/>`);

    const slideRels: string[] = [
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>',
    ];
    let nextRelNum = 2;
    let nextShapeId = 2;
    const bodyNodes: string[] = [];
    let bgXml = '';

    if (mode === 'flattened' && input.flattenedImageBytes) {
      const ext = input.flattenedExt === 'png' ? 'png' : 'jpg';
      const mediaName = `slide${slideNum}.${ext}`;
      const imgRId = `rId${nextRelNum++}`;
      files.push({ name: `ppt/media/${mediaName}`, data: input.flattenedImageBytes });
      slideRels.push(
        `<Relationship Id="${imgRId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/${mediaName}"/>`
      );
      bodyNodes.push(
        buildPictureXml(nextShapeId++, `Slide ${slideNum}`, imgRId, 0, 0, doc.width, doc.height, 0)
      );
    } else {
      bgXml = buildBackgroundXml(input.page.background);
      for (const el of input.page.elements as readonly DesignElement[]) {
        if (!el.visible) continue;
        if (el.type === 'text') {
          bodyNodes.push(buildTextShapeXml(el, nextShapeId++));
        } else if (el.type === 'shape') {
          bodyNodes.push(buildGeomShapeXml(el, nextShapeId++));
        } else if (el.type === 'image' || el.type === 'qr') {
          const media = input.elementImages?.get(el.id);
          if (media) {
            const mediaName = `media_${slideNum}_${nextRelNum}.${media.ext}`;
            const imgRId = `rId${nextRelNum++}`;
            files.push({ name: `ppt/media/${mediaName}`, data: media.bytes });
            slideRels.push(
              `<Relationship Id="${imgRId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/${mediaName}"/>`
            );
            bodyNodes.push(
              buildPictureXml(nextShapeId++, el.name || el.type, imgRId, el.x, el.y, el.width, el.height, el.rotation)
            );
          }
        }
      }
    }

    const slideXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:cSld>
    ${bgXml}
    <p:spTree>
      <p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>
      <p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>
      ${bodyNodes.join('\n')}
    </p:spTree>
  </p:cSld>
  <p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr>
</p:sld>`;

    const slideRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${slideRels.join('')}</Relationships>`;

    files.push({ name: `ppt/slides/slide${slideNum}.xml`, data: encodeUtf8(slideXml) });
    files.push({ name: `ppt/slides/_rels/slide${slideNum}.xml.rels`, data: encodeUtf8(slideRelsXml) });
  }

  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Default Extension="png" ContentType="image/png"/>
  <Default Extension="jpg" ContentType="image/jpeg"/>
  <Default Extension="jpeg" ContentType="image/jpeg"/>
  <Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/>
  <Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideMaster+xml"/>
  <Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideLayout+xml"/>
  <Override PartName="/ppt/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/>
  ${slideOverrides.join('\n  ')}
</Types>`;

  const rootRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="ppt/presentation.xml"/>
</Relationships>`;

  const presentationXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:presentation xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst>
  <p:sldIdLst>${sldIdLst.join('')}</p:sldIdLst>
  <p:sldSz cx="${slideW}" cy="${slideH}" type="custom"/>
  <p:notesSz cx="6858000" cy="9144000"/>
</p:presentation>`;

  const presRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${presRels.join('')}</Relationships>`;

  const slideMasterXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sldMaster xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:cSld><p:bg><p:bgRef idx="1001"><a:schemeClr val="bg1"/></p:bgRef></p:bg><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/></p:spTree></p:cSld>
  <p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/>
  <p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst>
</p:sldMaster>`;

  const slideMasterRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="../theme/theme1.xml"/>
</Relationships>`;

  const slideLayoutXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sldLayout xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" type="blank" preserve="1">
  <p:cSld name="Blank"><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/></p:spTree></p:cSld>
  <p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr>
</p:sldLayout>`;

  const slideLayoutRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="../slideMasters/slideMaster1.xml"/>
</Relationships>`;

  const themeXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="Anva Theme">
  <a:themeElements>
    <a:clrScheme name="Anva">
      <a:dk1><a:srgbClr val="111827"/></a:dk1><a:lt1><a:srgbClr val="FFFFFF"/></a:lt1>
      <a:dk2><a:srgbClr val="1E293B"/></a:dk2><a:lt2><a:srgbClr val="F8FAFC"/></a:lt2>
      <a:accent1><a:srgbClr val="2563EB"/></a:accent1><a:accent2><a:srgbClr val="FACC15"/></a:accent2>
      <a:accent3><a:srgbClr val="0EA5E9"/></a:accent3><a:accent4><a:srgbClr val="10B981"/></a:accent4>
      <a:accent5><a:srgbClr val="F97316"/></a:accent5><a:accent6><a:srgbClr val="8B5CF6"/></a:accent6>
      <a:hlink><a:srgbClr val="2563EB"/></a:hlink><a:folHlink><a:srgbClr val="7C3AED"/></a:folHlink>
    </a:clrScheme>
    <a:fontScheme name="Anva">
      <a:majorFont><a:latin typeface="Arial"/></a:majorFont>
      <a:minorFont><a:latin typeface="Arial"/></a:minorFont>
    </a:fontScheme>
    <a:fmtScheme name="Anva">
      <a:fillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:fillStyleLst>
      <a:lnStyleLst><a:ln w="9525"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="9525"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="9525"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln></a:lnStyleLst>
      <a:effectStyleLst><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle></a:effectStyleLst>
      <a:bgFillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:bgFillStyleLst>
    </a:fmtScheme>
  </a:themeElements>
</a:theme>`;

  const allFiles: ZipFileEntry[] = [
    { name: '[Content_Types].xml', data: encodeUtf8(contentTypesXml) },
    { name: '_rels/.rels', data: encodeUtf8(rootRelsXml) },
    { name: 'ppt/presentation.xml', data: encodeUtf8(presentationXml) },
    { name: 'ppt/_rels/presentation.xml.rels', data: encodeUtf8(presRelsXml) },
    { name: 'ppt/slideMasters/slideMaster1.xml', data: encodeUtf8(slideMasterXml) },
    { name: 'ppt/slideMasters/_rels/slideMaster1.xml.rels', data: encodeUtf8(slideMasterRelsXml) },
    { name: 'ppt/slideLayouts/slideLayout1.xml', data: encodeUtf8(slideLayoutXml) },
    { name: 'ppt/slideLayouts/_rels/slideLayout1.xml.rels', data: encodeUtf8(slideLayoutRelsXml) },
    { name: 'ppt/theme/theme1.xml', data: encodeUtf8(themeXml) },
    ...files,
  ];

  return buildZipArchive(allFiles);
}
