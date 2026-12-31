export const jointOrder = ['nose','neck','rShoulder','rElbow','rWrist','lShoulder','lElbow','lWrist','rHip','rKnee','rAnkle','lHip','lKnee','lAnkle','rEye','lEye','rEar','lEar'] as const;
export type Point = [number, number];
export type GuideFrame = { joints: Point[]; phase?: string; durationMs?: number; feet?: Record<'left' | 'right', { heel: Point; toe: Point }>; [key: string]: unknown };
export type Guide = { schema: 'anva.pose-guide.v1' | 'anva.walk-pose-guide.v1'; cellSize: number; renderSize: number; baselineY?: number; facing?: string; description?: string; jointOrder: string[]; frames: GuideFrame[]; [key: string]: unknown };
export type PointKey = { kind: 'joint'; index: number } | { kind: 'foot'; side: 'left' | 'right'; part: 'heel' | 'toe' };
export const copy = <T,>(value: T): T => structuredClone(value);
export function parseGuide(raw: unknown): Guide {
  if (!raw || typeof raw !== 'object') throw Error('Tệp không chứa dữ liệu khớp.');
  const g = raw as Guide;
  if (!['anva.pose-guide.v1', 'anva.walk-pose-guide.v1'].includes(g.schema) || g.cellSize !== 256 || !Number.isInteger(g.renderSize) || g.renderSize < 256 || g.renderSize > 4096 || JSON.stringify(g.jointOrder) !== JSON.stringify(jointOrder)) throw Error('Sai định dạng, thứ tự khớp hoặc kích thước.');
  if (!Array.isArray(g.frames) || g.frames.length < 1 || g.frames.length > 64 || (g.schema === 'anva.walk-pose-guide.v1' && g.frames.length !== 8)) throw Error('Cần từ 1 đến 64 khung. Mẫu đi bộ cần đúng 8 khung.');
  const validPoint = (p: unknown): p is Point => Array.isArray(p) && p.length === 2 && p.every(n => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n < 256);
  if (g.baselineY !== undefined && (!Number.isFinite(g.baselineY) || g.baselineY < 0 || g.baselineY >= 256)) throw Error('Đường đất phải nằm trong ô.');
  for (const [i,f] of g.frames.entries()) {
    if (!f || !Array.isArray(f.joints) || f.joints.length !== 18 || !f.joints.every(validPoint)) throw Error(`Khung ${i+1} cần 18 khớp hợp lệ.`);
    if (f.feet && !(['left','right'] as const).every(s => validPoint(f.feet?.[s]?.heel) && validPoint(f.feet?.[s]?.toe))) throw Error(`Gót hoặc mũi chân khung ${i+1} không hợp lệ.`);
    if (f.durationMs !== undefined && (!Number.isFinite(f.durationMs) || f.durationMs < 20 || f.durationMs > 10000)) throw Error(`Thời gian khung ${i+1} phải từ 20 đến 10000 ms.`);
  }
  return copy(g);
}
export function getPoint(frame: GuideFrame, key: PointKey): Point {
  if (key.kind === 'joint') return frame.joints[key.index];
  if (!frame.feet) throw Error('Khung này không có gót và mũi chân.');
  return frame.feet[key.side][key.part];
}
export function movePoint(frame: GuideFrame, key: PointKey, x: number, y: number): void {
  const p = getPoint(frame, key), next: Point = [Math.min(255, Math.max(0, Math.round(x))), Math.min(255, Math.max(0, Math.round(y)))];
  if (key.kind === 'joint' && frame.feet && (key.index === 10 || key.index === 13)) {
    const foot = frame.feet[key.index === 10 ? 'right' : 'left'];
    for (const part of ['heel','toe'] as const) for (let axis=0; axis<2; axis++) foot[part][axis] = Math.min(255, Math.max(0, foot[part][axis] + next[axis] - p[axis]));
  }
  p[0]=next[0]; p[1]=next[1];
}
export function addFrame(g: Guide, index: number): number {
  if (g.frames.length >= 64) throw Error('Đã đạt tối đa 64 khung.');
  const f = copy(g.frames[index]); delete f.phase; delete f.support; delete f.swing;
  g.frames.splice(index+1,0,f); g.schema='anva.pose-guide.v1'; return index+1;
}
export function removeFrame(g: Guide, index: number): number {
  if (g.frames.length <= 1) throw Error('Cần giữ ít nhất một khung.');
  g.frames.splice(index,1); g.schema='anva.pose-guide.v1'; return Math.min(index,g.frames.length-1);
}
export function reorderFrame(g: Guide, index: number, target: number): number {
  if (target < 0 || target >= g.frames.length) return index;
  const [f]=g.frames.splice(index,1); g.frames.splice(target,0,f); g.schema='anva.pose-guide.v1'; return target;
}
