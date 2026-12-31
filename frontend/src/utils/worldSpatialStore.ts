import type {
  CameraState,
  ChibiUser,
  ServerMoveActionPacket,
  WorldPositionEntry,
} from '../types/board';
import { buildWorldTransformString } from './cameraMath';
import { decodeFacing } from './mmorpgNet';
import { CHIBI_WALK_SPEED, stepRemoteActionPlayback } from './serverMoveProcessor';
import { computeDepthZIndex, INFO_CENTER_OBSTACLES } from './worldCollision';

export interface SpatialActorEntry {
  id: string;
  x: number;
  y: number;
  targetX: number;
  targetY: number;
  facing: 'left' | 'right';
  isMoving: boolean;
  serverMoving: boolean;
  actionKind: 'idle' | 'walkTo' | 'steer';
  vx: number;
  vy: number;
  speed: number;
  lastSeq: number;
  el: HTMLDivElement | null;
  onMotionChange?: (facing: 'left' | 'right', isMoving: boolean) => void;
  lastNotifiedFacing: 'left' | 'right';
  lastNotifiedMoving: boolean;
  lastAppliedZ: number;
  lastDataX: number;
  lastDataY: number;
}

interface SpatialCursorEntry {
  x: number;
  y: number;
  visible: boolean;
  el: HTMLDivElement | null;
}

interface ActorDomBinding {
  el: HTMLDivElement;
  onMotionChange?: (facing: 'left' | 'right', isMoving: boolean) => void;
}

/**
 * Imperative 60fps spatial & camera transform store for Anva World (TS Online 2.5D style).
 * Keeps high-frequency X:Y movement, GPU camera tracking, 2.5D Y-sorting z-index, remote player
 * interpolation, cursor positions, and tether lines completely outside React state so moving and
 * following your character causes ZERO React re-renders per frame.
 */
export class WorldSpatialStore {
  private actors = new Map<string, SpatialActorEntry>();
  private actorBindings = new Map<string, ActorDomBinding>();
  private cursors = new Map<string, SpatialCursorEntry>();
  private tetherLines = new Map<string, SVGLineElement>();
  private coordEl: HTMLElement | null = null;
  private lastCoordText = '';

  // Imperative 60fps GPU Camera Viewport Refs
  private worldEl: HTMLDivElement | null = null;
  private stageEl: HTMLDivElement | null = null;
  private liveCamera: CameraState | null = null;
  private lastCameraTransform = '';
  private characterLayerOffset = 0;

  public setCharacterLayerOffset(offset: number): void {
    if (this.characterLayerOffset === offset) return;
    this.characterLayerOffset = offset;
    for (const actor of this.actors.values()) {
      actor.lastAppliedZ = -1;
      this.applyActorDom(actor);
    }
  }

  private createActorEntry(
    init: Omit<
      SpatialActorEntry,
      'el' | 'onMotionChange' | 'lastNotifiedFacing' | 'lastNotifiedMoving' | 'lastAppliedZ' | 'lastDataX' | 'lastDataY'
    >
  ): SpatialActorEntry {
    const binding = this.actorBindings.get(init.id);
    const entry: SpatialActorEntry = {
      ...init,
      el: binding?.el ?? null,
      onMotionChange: binding?.onMotionChange,
      lastNotifiedFacing: init.facing,
      lastNotifiedMoving: init.isMoving,
      lastAppliedZ: -1,
      lastDataX: NaN,
      lastDataY: NaN,
    };
    this.actors.set(init.id, entry);
    if (binding) {
      this.applyActorDom(entry);
      binding.onMotionChange?.(entry.facing, entry.isMoving);
    }
    return entry;
  }

  public registerCameraViewport(
    worldEl: HTMLDivElement | null,
    stageEl: HTMLDivElement | null,
    initialCamera?: CameraState,
    viewportWidth?: number,
    viewportHeight?: number
  ): void {
    this.worldEl = worldEl;
    this.stageEl = stageEl;
    this.lastCameraTransform = '';
    if (initialCamera) {
      this.liveCamera = initialCamera;
      if (worldEl && viewportWidth && viewportHeight) {
        this.setCameraTransform(initialCamera, viewportWidth, viewportHeight);
      }
    }
  }

  public getLiveCamera(): CameraState | null {
    return this.liveCamera;
  }

  /**
   * Applies camera pan/zoom directly to the world container's GPU transform with ZERO React re-renders.
   */
  public setCameraTransform(
    camera: CameraState,
    viewportWidth: number,
    viewportHeight: number
  ): void {
    this.liveCamera = camera;
    if (!this.worldEl) return;
    const nextTransform = buildWorldTransformString(camera, viewportWidth, viewportHeight);
    if (nextTransform !== this.lastCameraTransform) {
      this.lastCameraTransform = nextTransform;
      this.worldEl.style.transform = nextTransform;
    }
    if (this.stageEl) {
      const rx = String(Math.round(camera.x));
      const ry = String(Math.round(camera.y));
      if (this.stageEl.dataset.cameraX !== rx) this.stageEl.dataset.cameraX = rx;
      if (this.stageEl.dataset.cameraY !== ry) this.stageEl.dataset.cameraY = ry;
    }
  }

  public syncRoster(users: readonly ChibiUser[], selfId: string): void {
    const activeIds = new Set<string>();
    for (const u of users) {
      activeIds.add(u.id);
      const existing = this.actors.get(u.id);
      if (!existing) {
        this.createActorEntry({
          id: u.id,
          x: u.x,
          y: u.y,
          targetX: u.x,
          targetY: u.y,
          facing: u.facing,
          isMoving: u.isMoving,
          serverMoving: u.isMoving,
          actionKind: 'idle',
          vx: 0,
          vy: 0,
          speed: CHIBI_WALK_SPEED,
          lastSeq: 0,
        });
      } else {
        const binding = this.actorBindings.get(u.id);
        if (binding && existing.el !== binding.el) {
          existing.el = binding.el;
          existing.onMotionChange = binding.onMotionChange;
          existing.lastAppliedZ = -1;
          existing.lastDataX = NaN;
          existing.lastDataY = NaN;
          this.applyActorDom(existing);
          binding.onMotionChange?.(existing.facing, existing.isMoving);
        }
        if (u.id !== selfId && existing.lastSeq === 0 && existing.actionKind === 'idle') {
          existing.targetX = u.x;
          existing.targetY = u.y;
          existing.facing = u.facing;
        }
      }
    }

    for (const id of Array.from(this.actors.keys())) {
      if (!activeIds.has(id)) {
        this.actors.delete(id);
        this.cursors.delete(id);
        this.tetherLines.delete(id);
      }
    }
  }

  public getActorPosition(
    id: string
  ): { x: number; y: number; facing: 'left' | 'right'; isMoving: boolean } | null {
    const a = this.actors.get(id);
    if (!a) return null;
    return { x: a.x, y: a.y, facing: a.facing, isMoving: a.isMoving };
  }

  public registerActorElement(
    id: string,
    el: HTMLDivElement | null,
    onMotionChange?: (facing: 'left' | 'right', isMoving: boolean) => void
  ): void {
    if (el) {
      this.actorBindings.set(id, { el, onMotionChange });
    } else {
      this.actorBindings.delete(id);
    }

    const entry = this.actors.get(id);
    if (!entry) return;
    entry.el = el;
    entry.onMotionChange = onMotionChange;
    entry.lastAppliedZ = -1;
    entry.lastDataX = NaN;
    entry.lastDataY = NaN;
    if (el) {
      this.applyActorDom(entry);
      entry.lastNotifiedFacing = entry.facing;
      entry.lastNotifiedMoving = entry.isMoving;
      onMotionChange?.(entry.facing, entry.isMoving);
    }
  }

  public registerCursorElement(id: string, el: HTMLDivElement | null): void {
    const cur = this.cursors.get(id);
    if (cur) {
      cur.el = el;
      if (el) {
        this.applyCursorDom(cur);
      }
    } else if (el) {
      const next: SpatialCursorEntry = { x: 0, y: 0, visible: false, el };
      this.cursors.set(id, next);
      this.applyCursorDom(next);
    }
  }

  public registerTetherLine(studentId: string, el: SVGLineElement | null): void {
    if (el) {
      this.tetherLines.set(studentId, el);
    } else {
      this.tetherLines.delete(studentId);
    }
  }

  public registerCoordReadout(el: HTMLElement | null): void {
    this.coordEl = el;
    this.lastCoordText = '';
  }

  /**
   * Immediately updates the local player's rendered DOM transform + Y-depth + coordinate HUD.
   */
  public setSelfTransform(
    selfId: string,
    x: number,
    y: number,
    facing: 'left' | 'right',
    isMoving: boolean
  ): void {
    let entry = this.actors.get(selfId);
    if (!entry) {
      entry = this.createActorEntry({
        id: selfId,
        x,
        y,
        targetX: x,
        targetY: y,
        facing,
        isMoving,
        serverMoving: isMoving,
        actionKind: 'idle',
        vx: 0,
        vy: 0,
        speed: CHIBI_WALK_SPEED,
        lastSeq: 0,
      });
    } else {
      entry.x = x;
      entry.y = y;
      entry.targetX = x;
      entry.targetY = y;
      entry.facing = facing;
      entry.isMoving = isMoving;
      entry.serverMoving = isMoving;
      this.applyActorDom(entry);
      this.notifyDiscreteMotionIfChanged(entry);
    }

    this.updateCoordHud(x, y);
  }

  /**
   * Reproduces a remote player's discrete movement action from the Server Coordinate Processor
   * locally at 60fps so remote characters walk smoothly with full animation instead of lagging or teleporting.
   */
  public applyServerMoveAction(action: ServerMoveActionPacket, selfId: string): void {
    if (action.id === selfId) return;
    const facing = decodeFacing(action.f, 'right');
    let actor = this.actors.get(action.id);
    if (!actor) {
      this.createActorEntry({
        id: action.id,
        x: action.x,
        y: action.y,
        targetX: action.tx ?? action.x,
        targetY: action.ty ?? action.y,
        facing,
        isMoving: action.kind === 'walkTo' || action.kind === 'steer',
        serverMoving: action.kind === 'walkTo' || action.kind === 'steer',
        actionKind: action.kind === 'walkTo' ? 'walkTo' : action.kind === 'steer' ? 'steer' : 'idle',
        vx: action.vx ?? 0,
        vy: action.vy ?? 0,
        speed: action.speed || CHIBI_WALK_SPEED,
        lastSeq: action.seq,
      });
      return;
    }

    if (action.seq > 0 && action.seq < actor.lastSeq) return;
    actor.lastSeq = action.seq;
    actor.speed = action.speed || CHIBI_WALK_SPEED;

    if (action.kind === 'teleport') {
      actor.x = action.x;
      actor.y = action.y;
      actor.targetX = action.x;
      actor.targetY = action.y;
      actor.actionKind = 'idle';
      actor.vx = 0;
      actor.vy = 0;
      actor.facing = facing;
      actor.isMoving = false;
      actor.serverMoving = false;
      this.applyActorDom(actor);
      this.notifyDiscreteMotionIfChanged(actor);
      return;
    }

    if (action.kind === 'walkTo') {
      // If local rendered position drifted significantly from server start, gently rebase before walking
      if (Math.hypot(action.x - actor.x, action.y - actor.y) > 260) {
        actor.x = action.x;
        actor.y = action.y;
      }
      actor.actionKind = 'walkTo';
      actor.targetX = action.tx ?? action.x;
      actor.targetY = action.ty ?? action.y;
      actor.vx = 0;
      actor.vy = 0;
      actor.facing = facing;
      actor.isMoving = true;
      actor.serverMoving = true;
      this.notifyDiscreteMotionIfChanged(actor);
      return;
    }

    if (action.kind === 'steer') {
      const drift = Math.hypot(action.x - actor.x, action.y - actor.y);
      if (drift > 140) {
        actor.x = actor.x + (action.x - actor.x) * 0.55;
        actor.y = actor.y + (action.y - actor.y) * 0.55;
      }
      actor.actionKind = 'steer';
      actor.vx = action.vx ?? 0;
      actor.vy = action.vy ?? 0;
      actor.targetX = action.x;
      actor.targetY = action.y;
      actor.facing = facing;
      actor.isMoving = Math.hypot(actor.vx, actor.vy) > 0.05;
      actor.serverMoving = actor.isMoving;
      this.notifyDiscreteMotionIfChanged(actor);
      return;
    }

    // 'stop': walk smoothly to the exact final coordinate and then transition to idle
    actor.actionKind = 'idle';
    actor.targetX = action.x;
    actor.targetY = action.y;
    actor.vx = 0;
    actor.vy = 0;
    actor.facing = facing;
    actor.serverMoving = false;
    if (Math.hypot(actor.targetX - actor.x, actor.targetY - actor.y) <= 1.2) {
      actor.x = actor.targetX;
      actor.y = actor.targetY;
      actor.isMoving = false;
      this.applyActorDom(actor);
      this.notifyDiscreteMotionIfChanged(actor);
    }
  }

  /**
   * Ingests a legacy batched server `world:positions` packet for remote characters.
   */
  public applyServerPositionBatch(entries: readonly WorldPositionEntry[], selfId: string): void {
    for (const p of entries) {
      if (p.id === selfId) continue;
      const facing = decodeFacing(p.f, 'right');
      const moving = p.m === 1;
      let actor = this.actors.get(p.id);
      if (!actor) {
        this.createActorEntry({
          id: p.id,
          x: p.x,
          y: p.y,
          targetX: p.x,
          targetY: p.y,
          facing,
          isMoving: moving,
          serverMoving: moving,
          actionKind: moving ? 'walkTo' : 'idle',
          vx: 0,
          vy: 0,
          speed: CHIBI_WALK_SPEED,
          lastSeq: p.seq,
        });
        continue;
      }
      if (p.seq > 0 && p.seq < actor.lastSeq) continue;
      actor.lastSeq = p.seq;
      actor.targetX = p.x;
      actor.targetY = p.y;
      actor.facing = facing;
      actor.serverMoving = moving;
      actor.actionKind = moving ? 'walkTo' : 'idle';
    }
  }

  /**
   * Updates a remote collaborator's cursor directly on its DOM element (0 React re-renders).
   */
  public applyRemoteCursor(userId: string, x: number, y: number): void {
    let cur = this.cursors.get(userId);
    if (!cur) {
      cur = { x, y, visible: true, el: null };
      this.cursors.set(userId, cur);
    } else {
      cur.x = x;
      cur.y = y;
      cur.visible = true;
    }
    this.applyCursorDom(cur);
  }

  public hideRemoteCursor(userId: string): void {
    const cur = this.cursors.get(userId);
    if (!cur) return;
    cur.visible = false;
    this.applyCursorDom(cur);
  }

  public hideAllRemoteCursors(): void {
    for (const cur of this.cursors.values()) {
      cur.visible = false;
      this.applyCursorDom(cur);
    }
  }

  /**
   * Runs inside the 60fps requestAnimationFrame loop to smoothly replay remote walking actions
   * (with local collision sliding & walking animation) and keep follow-teacher SVG tethers synced.
   */
  public tickRemoteActors(dtSeconds: number, selfId: string, teacherId: string | null): void {
    for (const actor of this.actors.values()) {
      if (actor.id === selfId) continue;
      const changed = stepRemoteActionPlayback(actor, dtSeconds, INFO_CENTER_OBSTACLES);
      if (changed) {
        this.applyActorDom(actor);
        this.notifyDiscreteMotionIfChanged(actor);
      }
    }

    if (teacherId && this.tetherLines.size > 0) {
      const teacher = this.actors.get(teacherId);
      if (teacher) {
        for (const [studentId, lineEl] of this.tetherLines.entries()) {
          const student = this.actors.get(studentId);
          if (!student) continue;
          lineEl.setAttribute('x1', String(Math.round(student.x)));
          lineEl.setAttribute('y1', String(Math.round(student.y)));
          lineEl.setAttribute('x2', String(Math.round(teacher.x)));
          lineEl.setAttribute('y2', String(Math.round(teacher.y)));
        }
      }
    }
  }

  public updateCoordHud(x: number, y: number): void {
    if (!this.coordEl) return;
    const text = `X: ${Math.round(x)}  Y: ${Math.round(y)}`;
    if (text !== this.lastCoordText) {
      this.lastCoordText = text;
      this.coordEl.textContent = text;
    }
  }

  private applyActorDom(entry: SpatialActorEntry): void {
    const el = entry.el;
    if (!el) return;
    const rx = Math.round(entry.x * 10) / 10;
    const ry = Math.round(entry.y * 10) / 10;
    el.style.transform = `translate3d(${rx}px, ${ry}px, 0) translate(-50%, -100%)`;

    // Only write zIndex when the integer depth changes (avoids unnecessary stacking-context rebuilds)
    const nextZ = Math.max(1, computeDepthZIndex(ry) + this.characterLayerOffset);
    if (nextZ !== entry.lastAppliedZ) {
      entry.lastAppliedZ = nextZ;
      el.style.zIndex = String(nextZ);
    }

    const intX = Math.round(entry.x);
    const intY = Math.round(entry.y);
    if (intX !== entry.lastDataX) {
      entry.lastDataX = intX;
      el.dataset.worldX = String(intX);
    }
    if (intY !== entry.lastDataY) {
      entry.lastDataY = intY;
      el.dataset.worldY = String(intY);
    }
  }

  private applyCursorDom(cur: SpatialCursorEntry): void {
    if (!cur.el) return;
    if (!cur.visible) {
      cur.el.style.opacity = '0';
      return;
    }
    cur.el.style.opacity = '1';
    cur.el.style.transform = `translate3d(${Math.round(cur.x)}px, ${Math.round(cur.y)}px, 0)`;
  }

  private notifyDiscreteMotionIfChanged(entry: SpatialActorEntry): void {
    if (
      entry.facing !== entry.lastNotifiedFacing ||
      entry.isMoving !== entry.lastNotifiedMoving
    ) {
      entry.lastNotifiedFacing = entry.facing;
      entry.lastNotifiedMoving = entry.isMoving;
      entry.onMotionChange?.(entry.facing, entry.isMoving);
    }
  }
}
