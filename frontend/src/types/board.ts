export type ToolMode =
  | 'select'
  | 'walk'
  | 'pen'
  | 'highlighter'
  | 'eraser'
  | 'text'
  | 'barrier'
  | 'rect'
  | 'arrow'
  | 'hand';

export type UserRole = 'teacher' | 'student';

export type CameraPreset = 'flat' | 'isometric' | 'follow' | 'orbit';

export type ObjectLayerBand = 'below-characters' | 'above-characters';

export type CharacterLayerMode = 'normal' | 'above-all' | 'hidden-behind';

export interface StrokePoint {
  x: number;
  y: number;
  pressure: number; // 0..1 (real XP-Pen pressure or velocity-derived)
  tiltX?: number;
  tiltY?: number;
  timestamp: number;
}

export interface StrokeItem {
  id: string;
  authorId: string;
  authorName?: string;
  tool: 'pen' | 'highlighter';
  color: string; // Hex color or CSS linear-gradient(...)
  baseWidth: number;
  opacity: number;
  zIndex?: number;
  layerBand?: ObjectLayerBand;
  points: StrokePoint[];
  isPenInput: boolean; // True when captured from stylus / XP-Pen
}

export type TextFontId =
  | 'harmony'
  | 'novecento'
  | 'iosevka'
  | 'montserrat'
  | 'playfair'
  | 'poppins'
  | 'oswald'
  | 'raleway'
  | 'bebas'
  | 'quicksand'
  | 'pacifico'
  | 'jakarta'
  | 'dm-sans'
  | 'lora'
  | 'merriweather'
  | 'nunito'
  | 'open-sans'
  | 'roboto-mono'
  | 'jetbrains-mono'
  | 'display'
  | 'sans'
  | 'mono'
  | 'serif';

export interface TextItem {
  id: string;
  authorId: string;
  authorName?: string;
  x: number;
  y: number;
  width: number;
  height?: number;
  text: string;
  fontSize: number;
  fontFamily: TextFontId;
  fontWeight: 'normal' | 'bold';
  fontStyle: 'normal' | 'italic';
  align: 'left' | 'center' | 'right';
  color: string; // Solid hex or CSS linear-gradient(...)
  background: 'none' | 'white' | 'yellow' | 'blue' | 'dark' | 'custom';
  backgroundColor?: string;
  opacity?: number;
  zIndex?: number;
  layerBand?: ObjectLayerBand;
  borderEnabled?: boolean;
  borderColor?: string;
  borderWidth?: number;
  shadowEnabled?: boolean;
  borderRadius?: number;
}

export interface WorldObstacle {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  label?: string;
  /** Ground-contact Y baseline used for 2.5D MMORPG Y-sorting (defaults to y + height). */
  footY?: number;
  /** Optional structural kind for 2.5D rendering and walkability rules. */
  kind?: 'billboard' | 'kiosk' | 'pylon' | 'prop';
}

export interface PositionPacket {
  x: number;
  y: number;
  f: 'L' | 'R';
  m: 0 | 1;
  seq: number;
  /** Optional teleport flag (e.g., Summon/Teleport) to bypass per-tick walk speed clamp. */
  tp?: 1;
}

export interface WorldPositionEntry {
  id: string;
  x: number;
  y: number;
  f: 'L' | 'R';
  m: 0 | 1;
  seq: number;
}

export interface WorldPositionsPacket {
  t: number;
  p: WorldPositionEntry[];
}

export interface PositionCorrectionPacket {
  x: number;
  y: number;
  seq: number;
  blocked: boolean;
}

export type MoveActionKind = 'walkTo' | 'steer' | 'stop' | 'teleport';

export interface ClientMoveActionPacket {
  kind: MoveActionKind;
  x: number;
  y: number;
  vx?: number;
  vy?: number;
  f?: 'L' | 'R';
  seq: number;
}

export interface ServerMoveActionPacket {
  id: string;
  kind: MoveActionKind;
  x: number;
  y: number;
  tx?: number;
  ty?: number;
  vx?: number;
  vy?: number;
  f: 'L' | 'R';
  speed: number;
  seq: number;
  t: number;
}

export interface CursorPacket {
  id?: string;
  x: number;
  y: number;
}

export interface BoardImageItem {
  id: string;
  authorId: string;
  authorName?: string;
  x: number;
  y: number;
  width: number;
  height: number;
  src: string;
  name: string;
  opacity?: number;
  zIndex?: number;
  layerBand?: ObjectLayerBand;
  borderEnabled?: boolean;
  borderColor?: string;
  borderWidth?: number;
  shadowEnabled?: boolean;
  borderRadius?: number;
}

export type GeometricShapeKind =
  | 'rect'
  | 'circle'
  | 'triangle'
  | 'diamond'
  | 'star'
  | 'hexagon';

export type ConnectorKind = 'arrow' | 'line';

export type ShapeFillMode = 'none' | 'solid' | 'gradient';

export type ShapeStrokeStyle = 'solid' | 'dashed' | 'dotted';

export interface ShapeItem {
  id: string;
  authorId: string;
  authorName?: string;
  kind: 'sticky' | GeometricShapeKind | ConnectorKind;
  x: number;
  y: number;
  width: number;
  height: number;
  /** Primary stroke / outline color (solid hex or CSS linear-gradient) */
  color: string;
  /** PowerPoint-style fill mode: no fill, solid color, or gradient */
  fillMode?: ShapeFillMode;
  /** PowerPoint-style fill value (hex or CSS linear-gradient) */
  fillColor?: string;
  /** PowerPoint-style outline thickness in px (0 = No Border) */
  strokeWidth?: number;
  /** PowerPoint-style outline dash style */
  strokeStyle?: ShapeStrokeStyle;
  text?: string;
  opacity?: number;
  zIndex?: number;
  layerBand?: ObjectLayerBand;
  borderEnabled?: boolean;
  borderColor?: string;
  shadowEnabled?: boolean;
  borderRadius?: number;
}

export interface BarrierZoneItem {
  id: string;
  authorId: string;
  authorName?: string;
  x: number;
  y: number;
  width: number;
  height: number;
  color?: string;
  opacity?: number;
  zIndex?: number;
  label?: string;
}

export type IdleAnimationKind =
  | 'calmBreathe'
  | 'handsOnHips'
  | 'scratchHead'
  | 'stretchYawn'
  | 'daydream'
  | 'humMusic'
  | 'inspectBoard'
  | 'shyFidget'
  | 'dozeOff'
  | 'smugNod'
  | 'sipDrink'
  | 'tipsySway'
  | 'drunkStagger'
  | 'skullCoin'
  | 'waveHello'
  | 'sadPout'
  | 'joyHop'
  | 'usagiYaha'
  | 'usagiSquish';

export interface ChibiUser {
  id: string;
  name: string;
  role: UserRole;
  avatarId: string;
  x: number;
  y: number;
  facing: 'left' | 'right';
  isMoving: boolean;
  isFollowingTeacher: boolean;
  isMicOn: boolean;
  audioLevel: number; // 0..1
  cursorX: number | null;
  cursorY: number | null;
  color: string;
  idleVariant?: IdleAnimationKind;
  isAutoIdle?: boolean;
  drunkLevel?: number; // 0: sober, 1: sipping, 2: tipsy, 3: drunk stagger
}

export interface ReactionBurst {
  id: string;
  userId: string;
  userName: string;
  reactionId: string;
  label: string;
  x: number;
  y: number;
  createdAt: number;
}

export interface ChatMessage {
  id: string;
  userId: string;
  userName: string;
  avatarId: string;
  text: string;
  createdAt: number;
}

export interface SummonRequestPayload {
  summonId: string;
  summonerId: string;
  summonerName: string;
  targetUserId?: string;
  x: number;
  y: number;
  facing: 'left' | 'right';
}

export interface AuthorBoardSlice {
  strokes: StrokeItem[];
  texts: TextItem[];
  images: BoardImageItem[];
  shapes: ShapeItem[];
  barriers?: BarrierZoneItem[];
}

export interface AuthorDrawingZone {
  authorId: string;
  authorName: string;
  x: number;
  y: number;
  width: number;
  height: number;
  /** Optional ID when originating from an explicit user-drawn Barrier Zone */
  barrierId?: string;
  color?: string;
}

export type LayerAction = 'front' | 'forward' | 'backward' | 'back';

export interface CameraState {
  x: number; // World coordinate at viewport center
  y: number;
  zoom: number; // 0.45 .. 2.2
  pitch: number; // 0 .. 52 degrees (rotateX)
  yaw: number; // -40 .. 40 degrees (rotateZ)
  preset: CameraPreset;
}

export interface BoardDocument {
  version: number;
  title: string;
  updatedAt: string;
  worldWidth: number;
  worldHeight: number;
  strokes: StrokeItem[];
  texts: TextItem[];
  images: BoardImageItem[];
  shapes: ShapeItem[];
  barriers?: BarrierZoneItem[];
}

export interface RoomSnapshot {
  roomId: string;
  title: string;
  strokes: StrokeItem[];
  texts: TextItem[];
  images: BoardImageItem[];
  shapes: ShapeItem[];
  barriers?: BarrierZoneItem[];
  users: ChibiUser[];
  targetedUserId?: string | null;
  hostId?: string | null;
  firstUserId?: string | null;
  chatMessages?: ChatMessage[];
}

export const WORLD_WIDTH = 5000;
export const WORLD_HEIGHT = 5000;
export const WORLD_CENTER_X = WORLD_WIDTH / 2;
export const WORLD_CENTER_Y = WORLD_HEIGHT / 2;
