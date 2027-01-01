export type LaneIndex = 0 | 1 | 2 | 3;

export type JudgmentKind = 'sick' | 'good' | 'bad' | 'shit' | 'miss';

export type GameScreenState = 'title' | 'playing' | 'paused' | 'gameover';

export type HitboxStyle = 'hidden' | 'subtle' | 'visible';

export type HitboxLayout = 'full' | 'bottom';

export type ClearFlag = 'MFC' | 'GFC' | 'FC' | 'SDCB' | 'Clear';

export type PerformanceMode = 'ultra' | 'balanced' | 'quality';

export interface ChartNote {
  id: number;
  strumTime: number; // milliseconds
  lane: LaneIndex;
  sustainLength: number; // milliseconds
  isPlayer: boolean;
  noteType?: string;
}

export interface ParsedChart {
  songName: string;
  bpm: number;
  speed: number;
  needsVoices: boolean;
  notes: ChartNote[];
  durationMs: number;
  stageName?: string;
  player1?: string;
  player2?: string;
}

export interface SongEntry {
  id: string;
  title: string;
  subtitle: string;
  bpm: number;
  speed: number;
  needsVoices: boolean;
  isDemo: boolean;
  demoPattern?: 'chill' | 'hyper';
  chart: ParsedChart;
  instBlob?: Blob;
  voicesBlob?: Blob | null;
  modId?: string;
  modName?: string;
  stageName?: string;
  addedAt: number;
}

export interface GameSettings {
  downscroll: boolean;
  scrollSpeedOverride: number; // 0 means use chart speed, otherwise 0.5..6.0
  playbackRate: number; // 0.5..2.0 audio & chart speed multiplier
  audioOffsetMs: number; // -250..+250 ms
  ghostTapping: boolean;
  hitboxStyle: HitboxStyle;
  hitboxLayout: HitboxLayout;
  showOpponentNotes: boolean;
  hitSound: boolean;
  muted: boolean;
  noteSize: number; // 0.6..1.6 radius multiplier
  noteSpacing: number; // 0.15..1.2 gap multiplier relative to radius
  receptorXPercent: number; // 25..75 horizontal center %
  receptorYPercent: number; // 12..88 vertical position %
  noteMotionBlur: number; // 0..1 trail intensity
  characterMotionBlur: number; // 0..1 ghost intensity
  showCharacter: boolean;
  characterScale: number; // 0.4..2.0 multiplier
  characterYPercent: number; // 20..95 vertical feet anchor %
  performanceMode: PerformanceMode;
  showStageBackground: boolean;
  stageDimOpacity: number; // 0..0.95 darkening over stage background for white-circle readability
  autoFlipEnemy: boolean; // Automatically flip enemy skins to face the player direction
}

export interface SparrowFrame {
  name: string;
  x: number;
  y: number;
  width: number;
  height: number;
  frameX: number;
  frameY: number;
  frameWidth: number;
  frameHeight: number;
}

export interface CharacterAnimDef {
  anim: string; // e.g. 'idle', 'singLEFT', 'singDOWN', 'singUP', 'singRIGHT'
  prefix: string; // XML frame prefix
  fps: number;
  loop: boolean;
  offsetX: number;
  offsetY: number;
  frames: SparrowFrame[];
}

export interface ParsedCharacter {
  name: string;
  scale: number;
  flipX: boolean;
  isEnemy: boolean;
  posX: number;
  posY: number;
  singDurationBeats: number;
  animations: Record<string, CharacterAnimDef>;
}

export interface CharacterTransformOverride {
  flipX: boolean | null; // null = auto (respect flip_x & autoFlipEnemy)
  offsetX: number; // manual fine X adjustment (logical px at 720p)
  offsetY: number; // manual fine Y adjustment (logical px at 720p)
  scale: number; // multiplier 0.4..2.2
}

export interface CharacterEntry {
  id: string;
  name: string;
  parsed: ParsedCharacter;
  jsonText: string;
  xmlText: string;
  pngBlob: Blob;
  modId?: string;
  modName?: string;
  isEnemy: boolean;
  override: CharacterTransformOverride;
  addedAt: number;
}

export interface StageEntry {
  id: string;
  name: string;
  modId?: string;
  modName?: string;
  imageBlob: Blob;
  addedAt: number;
}

export interface ModEntry {
  id: string;
  name: string;
  songCount: number;
  characterCount: number;
  stageCount: number;
  optimizedShadersCount: number;
  shaderNames: string[];
  addedAt: number;
}

export interface JudgmentCounts {
  sick: number;
  good: number;
  bad: number;
  shit: number;
  miss: number;
}

export interface GameplayStats {
  score: number;
  combo: number;
  maxCombo: number;
  health: number; // 0..100
  counts: JudgmentCounts;
  totalJudged: number;
  accuracy: number; // 0..100
  grade: string;
  clearFlag: ClearFlag;
  lastJudgment: JudgmentKind | null;
  lastDeltaMs: number;
}

export interface RunSnapshot {
  songId: string;
  songTitle: string;
  completed: boolean;
  score: number;
  bestScore: number;
  isNewBest: boolean;
  maxCombo: number;
  accuracy: number;
  grade: string;
  clearFlag: ClearFlag;
  counts: JudgmentCounts;
}

export interface SavedBestScore {
  score: number;
  accuracy: number;
  grade: string;
  clearFlag: ClearFlag;
}
