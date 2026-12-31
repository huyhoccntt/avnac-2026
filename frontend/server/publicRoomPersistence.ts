import { ANVA_CONFIG, isPublicRoom, normalizeRoomCode } from '../src/config/anvaConfig.ts';
import type {
  BarrierZoneItem,
  BoardImageItem,
  InfoCenterNotice,
  ShapeItem,
  StrokeItem,
  TextItem,
} from '../src/types/board.ts';
import { sanitizeInfoCenterNotice } from '../src/utils/infoCenter.ts';
import { sanitizeBoardTitle } from './inputSanitizer.ts';
import type { AccountDatabase } from './accountDatabase.ts';

export interface PublicRoomPersistableState {
  roomId: string;
  title: string;
  strokes: StrokeItem[];
  texts: TextItem[];
  images: BoardImageItem[];
  shapes: ShapeItem[];
  barriers: BarrierZoneItem[];
  infoCenter?: InfoCenterNotice | null;
}

interface SerializedPublicBoard {
  version: number;
  strokes: StrokeItem[];
  texts: TextItem[];
  images: BoardImageItem[];
  shapes: ShapeItem[];
  barriers: BarrierZoneItem[];
  infoCenter?: InfoCenterNotice | null;
}

export class PublicRoomPersistenceManager {
  private readonly db: AccountDatabase;
  private readonly debounceMs: number;
  private readonly timers = new Map<string, ReturnType<typeof setTimeout>>();
  private readonly dirtyRooms = new Map<string, PublicRoomPersistableState>();

  constructor(db: AccountDatabase, options?: { debounceMs?: number }) {
    this.db = db;
    this.debounceMs = options?.debounceMs ?? ANVA_CONFIG.persistence.publicAutoSaveDebounceMs;
  }

  public hydrateRoom(room: PublicRoomPersistableState): boolean {
    const cleanId = normalizeRoomCode(room.roomId);
    if (!isPublicRoom(cleanId)) return false;

    const record = this.db.loadPublicRoomBoard(cleanId);
    if (!record) return false;

    try {
      const parsed = JSON.parse(record.payloadJson) as Partial<SerializedPublicBoard>;
      room.title = sanitizeBoardTitle(record.title, 'Anva World');
      room.strokes = Array.isArray(parsed.strokes) ? parsed.strokes : [];
      room.texts = Array.isArray(parsed.texts) ? parsed.texts : [];
      room.images = Array.isArray(parsed.images) ? parsed.images : [];
      room.shapes = Array.isArray(parsed.shapes) ? parsed.shapes : [];
      room.barriers = Array.isArray(parsed.barriers) ? parsed.barriers : [];
      room.infoCenter = sanitizeInfoCenterNotice(parsed.infoCenter);
      return true;
    } catch {
      return false;
    }
  }

  public scheduleSave(room: PublicRoomPersistableState): void {
    const cleanId = normalizeRoomCode(room.roomId);
    if (!isPublicRoom(cleanId)) return;

    this.dirtyRooms.set(cleanId, room);
    const existingTimer = this.timers.get(cleanId);
    if (existingTimer) {
      clearTimeout(existingTimer);
    }

    const timer = setTimeout(() => {
      this.timers.delete(cleanId);
      this.flushRoom(cleanId);
    }, this.debounceMs);
    timer.unref?.();
    this.timers.set(cleanId, timer);
  }

  public flushRoom(roomId: string): boolean {
    const cleanId = normalizeRoomCode(roomId);
    const timer = this.timers.get(cleanId);
    if (timer) {
      clearTimeout(timer);
      this.timers.delete(cleanId);
    }

    if (!isPublicRoom(cleanId)) {
      this.dirtyRooms.delete(cleanId);
      return false;
    }

    const room = this.dirtyRooms.get(cleanId);
    if (!room) return false;
    this.dirtyRooms.delete(cleanId);

    const cleanInfoCenter = sanitizeInfoCenterNotice(room.infoCenter);
    const payload: SerializedPublicBoard = {
      version: 1,
      strokes: room.strokes,
      texts: room.texts,
      images: room.images,
      shapes: room.shapes,
      barriers: room.barriers,
      ...(cleanInfoCenter ? { infoCenter: cleanInfoCenter } : {}),
    };

    try {
      this.db.savePublicRoomBoard(cleanId, room.title, JSON.stringify(payload));
      return true;
    } catch (err) {
      console.error(`Failed to persist public room ${cleanId}:`, err);
      return false;
    }
  }

  public flushAll(): number {
    let flushed = 0;
    for (const roomId of Array.from(this.dirtyRooms.keys())) {
      if (this.flushRoom(roomId)) {
        flushed += 1;
      }
    }
    return flushed;
  }

  public hasPendingSave(roomId: string): boolean {
    return this.dirtyRooms.has(normalizeRoomCode(roomId));
  }
}
