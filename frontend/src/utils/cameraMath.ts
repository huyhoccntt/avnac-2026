import {
  WORLD_CENTER_X,
  WORLD_CENTER_Y,
  WORLD_HEIGHT,
  WORLD_WIDTH,
} from '../types/board.ts';
import type {
  BoardImageItem,
  CameraPreset,
  CameraState,
  ShapeItem,
  StrokeItem,
  TextItem,
} from '../types/board.ts';

export const MIN_ZOOM = 0.45;
export const MAX_ZOOM = 2.2;
export const CAMERA_EDGE_PADDING = 140;

export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function clampCameraState(cam: CameraState): CameraState {
  return {
    ...cam,
    x: clamp(cam.x, CAMERA_EDGE_PADDING, WORLD_WIDTH - CAMERA_EDGE_PADDING),
    y: clamp(cam.y, CAMERA_EDGE_PADDING, WORLD_HEIGHT - CAMERA_EDGE_PADDING),
    zoom: clamp(cam.zoom, MIN_ZOOM, MAX_ZOOM),
    pitch: clamp(cam.pitch, 0, 52),
    yaw: clamp(cam.yaw, -42, 42),
  };
}

export function getPresetAngles(preset: CameraPreset): { pitch: number; yaw: number; defaultZoom?: number } {
  switch (preset) {
    case 'flat':
      return { pitch: 0, yaw: 0 };
    case 'isometric':
      return { pitch: 40, yaw: -16, defaultZoom: 0.92 };
    case 'follow':
      return { pitch: 26, yaw: 0, defaultZoom: 1.05 };
    case 'orbit':
      return { pitch: 30, yaw: 14 };
  }
}

export function createInitialCamera(): CameraState {
  return {
    x: WORLD_CENTER_X,
    y: WORLD_CENTER_Y,
    zoom: 0.95,
    pitch: 0,
    yaw: 0,
    preset: 'flat',
  };
}

/**
 * Smoothly approaches target camera parameters using exponential damping.
 */
export function stepCameraToward(
  current: CameraState,
  target: Partial<CameraState>,
  dtSeconds: number,
  responsiveness = 9
): CameraState {
  const alpha = 1 - Math.exp(-responsiveness * Math.max(0.001, Math.min(dtSeconds, 0.1)));
  const lerp = (a: number, b: number) => (Math.abs(a - b) < 0.0005 ? b : a + (b - a) * alpha);

  return {
    x: clamp(lerp(current.x, target.x ?? current.x), CAMERA_EDGE_PADDING, WORLD_WIDTH - CAMERA_EDGE_PADDING),
    y: clamp(lerp(current.y, target.y ?? current.y), CAMERA_EDGE_PADDING, WORLD_HEIGHT - CAMERA_EDGE_PADDING),
    zoom: clamp(lerp(current.zoom, target.zoom ?? current.zoom), MIN_ZOOM, MAX_ZOOM),
    pitch: clamp(lerp(current.pitch, target.pitch ?? current.pitch), 0, 52),
    yaw: clamp(lerp(current.yaw, target.yaw ?? current.yaw), -42, 42),
    preset: target.preset ?? current.preset,
  };
}

/**
 * Converts a viewport point (relative to stage container top-left) to world coordinates.
 * Handles flat 2D transform cleanly and accounts for CSS 3D perspective/pitch/yaw tilt
 * by intersecting the camera ray with the z=0 whiteboard plane.
 */
export function screenToWorld(
  screenX: number,
  screenY: number,
  viewportWidth: number,
  viewportHeight: number,
  camera: CameraState,
  perspectivePx = 1500
): { x: number; y: number } {
  const dx = screenX - viewportWidth / 2;
  const dy = screenY - viewportHeight / 2;

  if (Math.abs(camera.pitch) < 0.01 && Math.abs(camera.yaw) < 0.01) {
    return {
      x: camera.x + dx / camera.zoom,
      y: camera.y + dy / camera.zoom,
    };
  }

  // Exact ray-plane intersection matching CSS transform:
  // perspective(P) rotateX(pitch) rotateZ(yaw) scale(zoom)
  const pitchRad = (camera.pitch * Math.PI) / 180;
  const yawRad = (camera.yaw * Math.PI) / 180;
  const cosP = Math.cos(pitchRad);
  const sinP = Math.sin(pitchRad);

  // In CSS rotateX(pitch) around origin (0,0,0), a point (u, v, 0) maps to:
  // x1 = u
  // y1 = v * cosP
  // z1 = -v * sinP
  // After perspective(P), projected screen coords are:
  // sx = x1 * P / (P - z1) = u * P / (P + v * sinP)
  // sy = y1 * P / (P - z1) = (v * cosP * P) / (P + v * sinP)
  // Solve for v first:
  // sy * (P + v * sinP) = v * cosP * P  =>  v * (cosP * P - sy * sinP) = sy * P
  const denom = cosP * perspectivePx - dy * sinP;
  const safeDenom = Math.abs(denom) < 40 ? (denom >= 0 ? 40 : -40) : denom;
  const v = (dy * perspectivePx) / safeDenom;
  const u = (dx * (perspectivePx + v * sinP)) / perspectivePx;

  // Undo rotateZ(yaw):
  const cosY = Math.cos(-yawRad);
  const sinY = Math.sin(-yawRad);
  const wx = (u * cosY - v * sinY) / camera.zoom;
  const wy = (u * sinY + v * cosY) / camera.zoom;

  return {
    x: clamp(camera.x + wx, 0, WORLD_WIDTH),
    y: clamp(camera.y + wy, 0, WORLD_HEIGHT),
  };
}

/**
 * Computes a framing camera target that fits all drawn strokes, texts, images, and shapes.
 */
export function computeFitCamera(
  strokes: StrokeItem[],
  texts: TextItem[],
  images: BoardImageItem[],
  shapes: ShapeItem[],
  viewportWidth: number,
  viewportHeight: number
): Pick<CameraState, 'x' | 'y' | 'zoom'> {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const s of strokes) {
    for (const p of s.points) {
      if (p.x < minX) minX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.x > maxX) maxX = p.x;
      if (p.y > maxY) maxY = p.y;
    }
  }
  for (const t of texts) {
    minX = Math.min(minX, t.x);
    minY = Math.min(minY, t.y);
    maxX = Math.max(maxX, t.x + t.width);
    maxY = Math.max(maxY, t.y + Math.max(48, t.fontSize * 2));
  }
  for (const img of images) {
    minX = Math.min(minX, img.x);
    minY = Math.min(minY, img.y);
    maxX = Math.max(maxX, img.x + img.width);
    maxY = Math.max(maxY, img.y + img.height);
  }
  for (const sh of shapes) {
    minX = Math.min(minX, sh.x);
    minY = Math.min(minY, sh.y);
    maxX = Math.max(maxX, sh.x + sh.width);
    maxY = Math.max(maxY, sh.y + sh.height);
  }

  if (!Number.isFinite(minX)) {
    return { x: WORLD_CENTER_X, y: WORLD_CENTER_Y, zoom: 0.95 };
  }

  const padding = 160;
  const contentW = Math.max(360, maxX - minX + padding * 2);
  const contentH = Math.max(260, maxY - minY + padding * 2);
  const fitZoom = clamp(Math.min(viewportWidth / contentW, viewportHeight / contentH), MIN_ZOOM, 1.45);

  return {
    x: (minX + maxX) / 2,
    y: (minY + maxY) / 2,
    zoom: fitZoom,
  };
}

/**
 * Computes the next camera target given whether Target Camera Follow is active.
 * - When enabled (default ON): locks camera center smoothly onto the player's live X/Y while preserving zoom.
 * - When disabled: leaves camera completely free (returns currentTarget unchanged).
 */
export function computeTargetFollowCamera(
  currentTarget: CameraState,
  selfX: number,
  selfY: number,
  isCameraFollowSelf: boolean
): CameraState {
  if (!isCameraFollowSelf) {
    return currentTarget;
  }
  return clampCameraState({
    ...currentTarget,
    x: selfX,
    y: selfY - 24,
    pitch: 0,
    yaw: 0,
    preset: 'flat',
  });
}

/**
 * Builds a GPU-composited 2D CSS transform string for the 5000x5000 spatial world.
 * Uses translate3d + scale so camera tracking runs on the compositor thread without layout reflow.
 */
export function buildWorldTransformString(
  camera: CameraState,
  viewportWidth: number,
  viewportHeight: number
): string {
  const tx = Math.round((viewportWidth / 2 - camera.x * camera.zoom) * 100) / 100;
  const ty = Math.round((viewportHeight / 2 - camera.y * camera.zoom) * 100) / 100;
  const z = Math.round(camera.zoom * 10000) / 10000;
  return `translate3d(${tx}px, ${ty}px, 0) scale(${z})`;
}

