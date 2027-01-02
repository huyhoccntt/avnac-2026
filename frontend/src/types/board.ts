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

export type CursorVisibilityMode = 'off' | 'mutual' | 'peek_only';

export type MarkerBlendMode = 'layered' | 'uniform';

export interface StrokeItem {
  id: string;
  authorId: string;
  authorName?: string;
  tool: 'pen' | 'highlighter' | 'eraser';
  color: string; // Hex color or CSS linear-gradient(...)
  baseWidth: number;
  opacity: number;
  /** Highlighter/Marker blend behavior: 'layered' darkens overlaps; 'uniform' keeps overlaps flat. */
  markerBlendMode?: MarkerBlendMode;
  zIndex?: number;
  layerBand?: ObjectLayerBand;
  points: StrokePoint[];
  isPenInput: boolean; // True when captured from stylus / XP-Pen
  groupId?: string;
  createdAt?: number;
}

export type AnvaCustomFontId = `anva-font:${string}`;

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
  | 'serif'
  | AnvaCustomFontId;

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
  /** Epoch ms when the text box became empty (trimmed length 0); null when non-empty. */
  emptySince?: number | null;
}

export type BoardImageMaskShape =
  | 'none'
  | 'square'
  | 'rounded'
  | 'circle'
  | 'triangle'
  | 'diamond'
  | 'heart'
  | 'star'
  | 'hexagon'
  | 'cloud';

export interface BoardImageMask {
  shape: BoardImageMaskShape;
  /** Softens the inside edge of the mask in pixels, from 0 to 24. */
  feather: number;
  /** Fades from the center outward, from 0 (off) to 100 (strong). */
  radialFade: number;
}

export interface TextShapeStyle {
  fontSize: number;
  fontFamily: TextFontId;
  fontWeight: 'normal' | 'bold';
  fontStyle: 'normal' | 'italic';
  align: 'left' | 'center' | 'right';
  color: string;
  background: TextItem['background'];
  backgroundColor?: string;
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

export type ImageHeartTier = 'base' | 'active' | 'immune';

export interface ImageHeartEntry {
  userId: string;
  userName: string;
}

export interface ImageInteractionState {
  imageId: string;
  hearts: ImageHeartEntry[];
  deleteVoterIds: string[];
  /** Weighted total delete votes (NOTRI = 2 votes, regular = 1 vote). */
  deleteVoteCount?: number;
  roomMemberCount: number;
  isImmune: boolean;
  deleteVoteRatio: number;
  deleteCountdownEndsAt: number | null;
  reportCount: number;
  reportedByIds: string[];
}

export interface StrokeGroupModerationState {
  groupId: string;
  deleteVoterIds: string[];
  /** Weighted total delete votes (NOTRI = 2 votes, regular = 1 vote). */
  deleteVoteCount?: number;
  roomMemberCount: number;
  deleteVoteRatio: number;
  deleteCountdownEndsAt: number | null;
}

export interface BoardImageItem {
  id: string;
  authorId: string;
  authorName?: string;
  /** Author @ID handle (e.g. @tiendung10 for logged-in accounts or @Khách for guests). */
  authorHandle?: string;
  /** Epoch ms when guest-uploaded images auto-expire (24h); null/undefined for logged-in uploads. */
  expiresAt?: number | null;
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
  mask?: BoardImageMask;
  isProArtwork?: boolean;
}

export type GeometricShapeKind =
  | 'rect'
  | 'circle'
  | 'triangle'
  | 'diamond'
  | 'star'
  | 'hexagon'
  | 'custom';

export type CustomShapePresetId =
  | 'freeform'
  | 'heart'
  | 'cloud'
  | 'speech'
  | 'bolt'
  | 'pentagon';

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
  /** Normalized 0..100 polygon vertices for kind === 'custom'. */
  customPoints?: Array<{ x: number; y: number }>;
  text?: string;
  /** Editable text preserved when a text object is converted to a shape layer. */
  textStyle?: TextShapeStyle;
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
  | 'sit'
  | 'kick'
  | 'vacuum'
  | 'rage'
  | 'handsOnHips'
  | 'scratchHead'
  | 'stretchYawn'
  | 'daydream'
  | 'humMusic'
  | 'inspectBoard'
  | 'shyFidget'
  | 'dozeOff'
  | 'smugNod'
  | 'angry'
  | 'sipDrink'
  | 'tipsySway'
  | 'drunkStagger'
  | 'skullCoin'
  | 'waveHello'
  | 'sadPout'
  | 'joyHop'
  | 'usagiYaha'
  | 'usagiSquish'
  | 'tomatoSleep'
  | 'tomatoAngry'
  | 'tomatoCry'
  | 'tomatoThumbsUp'
  | 'tomatoSassy'
  | 'tomatoFlex'
  | 'tomatoDrool'
  | 'owlFlop'
  | 'owlStare'
  | 'owlPaperBag'
  | 'owlFoodBowl'
  | 'owlBellyUp'
  | 'owlLoveHeart'
  | 'owlCryFlood'
  | 'larvaWiggle'
  | 'larvaGasp'
  | 'v1Robot'
  | 'v1Cry'
  | 'herstamBow'
  | 'herstamSaiyan'
  | 'herstamFairy'
  | 'herstamNerd'
  | 'herstamSip'
  | 'rukiaSeductive'
  | 'rukiaIceDance'
  | 'rukiaChappy'
  | 'tieuDatIris'
  | 'tieuDatSmirk'
  | 'tieuDatJacket'
  | 'mainNuTwirl'
  | 'mainNuBloom'
  | 'mainNuHeart'
  | 'mikuHeart'
  | 'mikuDonut'
  | 'mikuExcited'
  | 'mikuTease'
  | 'hoshinoUhe'
  | 'hoshinoWhale'
  | 'hoshinoShield'
  | 'hoshinoHeart'
  | 'duoSuper'
  | 'duoSuperFlex'
;

export interface NotriStyleConfig {
  nameGradientFrom: string;
  nameGradientTo: string;
  chatTextGradientEnabled: boolean;
  chatTextGradientFrom: string;
  chatTextGradientTo: string;
  chatBorderGradientEnabled: boolean;
  chatBorderGradientFrom: string;
  chatBorderGradientTo: string;
  chatBubbleBgColor?: string | null;
  nameFontFamily?: NotriNameFontId;
  customAvatarUrl?: string | null;
  avatarUpdatedAt?: number | null;
}

export type NotriNameFontId = 'harmony' | 'jakarta' | 'poppins' | 'nunito' | 'oswald' | 'playfair' | 'iosevka';

export type ImageQuotaWindowType = 'unlimited' | 'daily' | '5h';

export interface DailyImageQuota {
  used: number;
  limit: number;
  unlimited: boolean;
  windowType?: ImageQuotaWindowType;
  resetAt?: number | null;
  isPrivateRoom?: boolean;
}

export type PresenceStatus = 'online' | 'idle' | 'dnd' | 'invisible';

export type ProActivityMode = 'studio' | 'design';

export interface ChibiUser {
  id: string;
  username?: string;
  xp?: number;
  isAdmin?: boolean;
  isNotri?: boolean;
  isNotriPro?: boolean;
  notriStyle?: NotriStyleConfig;
  customAvatarUrl?: string | null;
  presenceStatus?: PresenceStatus;
  bioStatus?: string | null;
  profileBannerColor?: string | null;
  profileBorderId?: string | null;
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
  isProDrawing?: boolean;
  /** Active creative mode when isProDrawing is true: 'studio' (Anva Studio) or 'design' (Anva Design). */
  proActivityMode?: ProActivityMode;
  /** True while the user is exploring inside the Spatial Rift mini-game dimension (still online in Public Room). */
  inRift?: boolean;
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

export type MusicPlatform = 'youtube' | 'spotify' | 'soundcloud';
export type SpotifyItemKind = 'track' | 'episode' | 'playlist' | 'album' | 'artist';
export type SoundCloudItemKind = 'track' | 'playlist' | 'shortlink';
export type PlaylistPlayMode = 'order' | 'random';

export interface PlaylistTrackEntry {
  title: string;
  artist: string;
  durationMs?: number | null;
  spotifyTrackId?: string;
  /** Direct SoundCloud track URL (permalink or api.soundcloud.com/tracks/{id}) for SC playlist entries. */
  soundcloudUrl?: string;
  /** True when SoundCloud marks the track as Go+ preview-only (SNIP), triggering YouTube full-stream lookup. */
  soundcloudIsPreview?: boolean;
  playbackYoutubeId?: string;
  fallbackYoutubeIds?: string[];
}

export interface RoomMusicTrack {
  id: string;
  platform: MusicPlatform;
  sourceId: string;
  spotifyKind?: SpotifyItemKind;
  soundcloudKind?: SoundCloudItemKind;
  canonicalUrl: string;
  title: string;
  artist?: string;
  durationSec?: number;
  /** Resolved YouTube video ID for full-length playback of Spotify / SoundCloud Go+ tracks. */
  playbackYoutubeId?: string;
  /** Backup YouTube video IDs in case the primary video restricts iframe embedding. */
  fallbackYoutubeIds?: string[];
  /** Direct SoundCloud track URL played via hidden SoundCloud Widget API for full original SoundCloud audio. */
  playbackSoundCloudUrl?: string;
  /** Grouped playlist metadata (1 playlist occupies 1 slot in the 20-slot room queue). */
  isPlaylist?: boolean;
  playlistName?: string;
  playlistPlayMode?: PlaylistPlayMode;
  playlistTrackCount?: number;
  /** 1-based position of the currently playing song inside the playlist. */
  playlistCurrentNumber?: number;
  /** Changes on each song inside a playlist so the player reloads and tracks ended events accurately. */
  activeSongId?: string;
  addedByUserId: string;
  addedByName: string;
  addedAt: number;
}

export interface RoomMusicSkipVoteState {
  trackId: string;
  voterIds: string[];
  /** Weighted total skip votes (NOTRI = 2 votes, regular = 1 vote). */
  voteCount?: number;
  requiredVotes: number;
  roomMemberCount: number;
  ratio: number;
  status: 'active' | 'skipped' | 'ended';
}

export interface RoomMusicState {
  currentTrack: RoomMusicTrack | null;
  queue: RoomMusicTrack[];
  startedAt: number | null;
  /** Skip current single track, OR skip 1 song inside the active playlist. */
  skipVote: RoomMusicSkipVoteState | null;
  /** Present ONLY when currentTrack.isPlaylist === true: skip the entire playlist. */
  playlistSkipVote?: RoomMusicSkipVoteState | null;
  trackStatuses: Record<string, 'queued' | 'playing' | 'skipped' | 'ended'>;
}

export interface ChatMusicAnnouncement {
  trackId: string;
  platform: MusicPlatform;
  title: string;
  addedByName: string;
  canonicalUrl: string;
  isPlaylist?: boolean;
  playlistTrackCount?: number;
  playlistPlayMode?: PlaylistPlayMode;
}

export interface ChatEasterEggAnnouncement {
  eggId: string;
  username: string;
  xpReward: number;
  unlockedCount: number;
  totalCount: number;
}

export interface ChatMessage {
  id: string;
  userId: string;
  userName: string;
  avatarId: string;
  customAvatarUrl?: string | null;
  isAdmin?: boolean;
  isNotri?: boolean;
  notriStyle?: NotriStyleConfig;
  text: string;
  createdAt: number;
  musicAnnouncement?: ChatMusicAnnouncement;
  easterEggAnnouncement?: ChatEasterEggAnnouncement;
}

export interface ProLiveViewer {
  userId: string;
  username?: string;
  name: string;
  avatarId: string;
}

export interface ProLiveChatMessage {
  id: string;
  artistId: string;
  userId: string;
  userName: string;
  senderHandle?: string;
  avatarId: string;
  text: string;
  createdAt: number;
  isArtist?: boolean;
  isSystem?: boolean;
  isNotri?: boolean;
  notriStyle?: NotriStyleConfig;
}

export interface ProLiveToolStatus {
  toolId: string;
  toolLabel: string;
  brushSize: number;
  opacity: number;
  color: string;
  isEraser: boolean;
  canvasWidth: number;
  canvasHeight: number;
}

export interface ProLiveCursorPacket {
  userId?: string;
  xNorm: number;
  yNorm: number;
  sizeNorm: number;
  color: string;
  isEraser: boolean;
  isDrawing: boolean;
  visible: boolean;
  toolStatus?: ProLiveToolStatus;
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
  infoCenter?: InfoCenterNotice | null;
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


export type InfoCenterLayout = 'two-column' | 'banner';

export interface InfoCenterNotice {
  /** Layout mode for the INFO CENTER main cabinet: 2 columns or full-width announcement banner. */
  layout: InfoCenterLayout;
  /** Optional custom right louver badge (replaces "TRẠM KHỞI ĐẦU" / "START STATION"). */
  stationLabel?: string;
  /** Left column title (or main announcement headline when layout === 'banner'). */
  leftTitle?: string;
  /** Left column body (or main announcement body when layout === 'banner'). */
  leftBody?: string;
  /** Right column title (used when layout === 'two-column'). */
  rightTitle?: string;
  /** Right column body (used when layout === 'two-column'). */
  rightBody?: string;
  /** Optional custom cycling announcements for the bottom dark ticker bar (up to 6). */
  tickerItems?: string[];
  /** Display name of the Admin or Room Host who last edited the board. */
  updatedByName?: string;
  /** Epoch ms timestamp of the last edit. */
  updatedAt?: number;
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
  infoCenter?: InfoCenterNotice | null;
}

export interface RoomSnapshot {
  roomId: string;
  title: string;
  strokes: StrokeItem[];
  texts: TextItem[];
  images: BoardImageItem[];
  shapes: ShapeItem[];
  barriers?: BarrierZoneItem[];
  infoCenter?: InfoCenterNotice | null;
  users: ChibiUser[];
  targetedUserId?: string | null;
  hostId?: string | null;
  firstUserId?: string | null;
  chatMessages?: ChatMessage[];
  imageInteractions?: Record<string, ImageInteractionState>;
  strokeGroupModerations?: Record<string, StrokeGroupModerationState>;
  musicState?: RoomMusicState;
}

export const WORLD_WIDTH = 5000;
export const WORLD_HEIGHT = 5000;
export const WORLD_CENTER_X = WORLD_WIDTH / 2;
export const WORLD_CENTER_Y = WORLD_HEIGHT / 2;
