import {
  BarrierZoneItem,
  BoardDocument,
  BoardImageItem,
  InfoCenterNotice,
  ShapeItem,
  StrokeItem,
  TextItem,
  WORLD_HEIGHT,
  WORLD_WIDTH,
} from '../types/board';
import { sanitizeInfoCenterNotice } from './infoCenter';

export const BOARD_DOC_VERSION = 1;

export function serializeBoardDocument(params: {
  title: string;
  strokes: StrokeItem[];
  texts: TextItem[];
  images: BoardImageItem[];
  shapes: ShapeItem[];
  barriers?: BarrierZoneItem[];
  infoCenter?: InfoCenterNotice | null;
}): BoardDocument {
  const cleanInfoCenter = sanitizeInfoCenterNotice(params.infoCenter);
  return {
    version: BOARD_DOC_VERSION,
    title: params.title.trim() || 'Bài giảng chưa đặt tên',
    updatedAt: new Date().toISOString(),
    worldWidth: WORLD_WIDTH,
    worldHeight: WORLD_HEIGHT,
    strokes: params.strokes,
    texts: params.texts,
    images: params.images,
    shapes: params.shapes,
    barriers: params.barriers ?? [],
    ...(cleanInfoCenter ? { infoCenter: cleanInfoCenter } : {}),
  };
}

export function parseBoardDocument(raw: unknown): BoardDocument {
  if (!raw || typeof raw !== 'object') {
    throw new Error('Dữ liệu bài giảng không hợp lệ.');
  }
  const obj = raw as Record<string, unknown>;
  const strokes = Array.isArray(obj.strokes) ? (obj.strokes as StrokeItem[]) : [];
  const texts = Array.isArray(obj.texts) ? (obj.texts as TextItem[]) : [];
  const images = Array.isArray(obj.images) ? (obj.images as BoardImageItem[]) : [];
  const shapes = Array.isArray(obj.shapes) ? (obj.shapes as ShapeItem[]) : [];
  const barriers = Array.isArray(obj.barriers) ? (obj.barriers as BarrierZoneItem[]) : [];
  const infoCenter = sanitizeInfoCenterNotice(obj.infoCenter);

  return {
    version: typeof obj.version === 'number' ? obj.version : BOARD_DOC_VERSION,
    title: typeof obj.title === 'string' && obj.title.trim() ? obj.title.trim() : 'Bài giảng đã mở',
    updatedAt: typeof obj.updatedAt === 'string' ? obj.updatedAt : new Date().toISOString(),
    worldWidth: typeof obj.worldWidth === 'number' ? obj.worldWidth : WORLD_WIDTH,
    worldHeight: typeof obj.worldHeight === 'number' ? obj.worldHeight : WORLD_HEIGHT,
    strokes,
    texts,
    images,
    shapes,
    barriers,
    ...(infoCenter ? { infoCenter } : {}),
  };
}
