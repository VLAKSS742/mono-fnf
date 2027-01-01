import {
  DEFAULT_CHARACTER_OVERRIDE,
  LANE_ANIM_NAMES,
  computeCharacterPlacement,
  resolveAnimFrame,
} from './character';
import {
  JUDGMENT_LABELS,
  computeNoteY,
  computeSustainHeight,
  damp,
} from './engine';
import type {
  CharacterTransformOverride,
  ChartNote,
  GameScreenState,
  GameSettings,
  GameplayStats,
  JudgmentKind,
  LaneIndex,
  ParsedCharacter,
  PerformanceMode,
  SparrowFrame,
} from './types';

export interface ActiveNoteState {
  note: ChartNote;
  judged: boolean;
  missed: boolean;
  holding: boolean;
  holdCompleted: boolean;
}

export interface RenderFrameInput {
  mode: GameScreenState;
  songTimeMs: number;
  durationMs: number;
  bpm: number;
  scrollSpeed: number;
  settings: GameSettings;
  stats: GameplayStats;
  notes: ActiveNoteState[];
  activeStartIdx: number;
  heldLanes: readonly boolean[];
  dtSec: number;
  wallTimeSec: number;
  showTitleCircles?: boolean;
}

interface RatingDisplay {
  active: boolean;
  label: string;
  subLabel: string;
  kind: JudgmentKind;
  combo: number;
  age: number;
  maxAge: number;
}

interface CharacterGhost {
  frame: SparrowFrame;
  animDefName: string;
  age: number;
}

/**
 * High-performance, mobile-optimized Canvas 2D renderer:
 * - Zero heavy WebGL/fragment shaders (desktop mod shaders replaced by lightweight 2D rendering).
 * - Performance presets (ultra / balanced / quality) control DPR cap, cached stage resolution, and blur layers.
 * - Pre-scaled cached stage background canvas (1 single cheap blit per frame even for 4K mod PNGs).
 * - Feet-anchored centered character with idle-offset subtraction, enemy auto-flip, and manual overrides.
 * - Preserves crisp white circle note skin, instant white receptor fill on press, and full-width oval sustains.
 */
export class MonoFnfRenderer {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private width = 1280;
  private height = 720;
  private dpr = 1;
  private appliedPerfMode: PerformanceMode = 'balanced';

  private displayHealth = 50;
  private laneCentersX = [0, 0, 0, 0];
  private receptorY = 140;
  private radius = 34;

  // Pre-scaled cached stage background canvas for smooth mobile performance
  private rawStageImage: ImageBitmap | HTMLImageElement | null = null;
  private cachedStageCanvas: HTMLCanvasElement | null = null;
  private cachedStageKey = '';

  // Imported single centered character state
  private character: ParsedCharacter | null = null;
  private characterImage: ImageBitmap | HTMLImageElement | null = null;
  private characterOverride: CharacterTransformOverride = { ...DEFAULT_CHARACTER_OVERRIDE };
  private currentAnimName = 'idle';
  private animAgeSec = 0;
  private singHoldRemainingSec = 0;
  private lastRecordedFrameName = '';
  private charGhosts: CharacterGhost[] = [];

  private rating: RatingDisplay = {
    active: false,
    label: '',
    subLabel: '',
    kind: 'sick',
    combo: 0,
    age: 0,
    maxAge: 0.58,
  };

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const context = canvas.getContext('2d', { alpha: false });
    if (!context) {
      throw new Error('Could not initialize 2D canvas context');
    }
    this.ctx = context;
    this.resize(window.innerWidth, window.innerHeight);
  }

  private getDprCap(mode: PerformanceMode): number {
    if (mode === 'ultra') return 1;
    if (mode === 'balanced') return 1.5;
    return 2;
  }

  private getStageMaxWidth(mode: PerformanceMode): number {
    if (mode === 'ultra') return 960;
    if (mode === 'balanced') return 1280;
    return 1920;
  }

  public resize(cssWidth: number, cssHeight: number, mode?: PerformanceMode): void {
    this.width = Math.max(1, cssWidth);
    this.height = Math.max(1, cssHeight);
    if (mode) this.appliedPerfMode = mode;
    this.dpr = Math.min(window.devicePixelRatio || 1, this.getDprCap(this.appliedPerfMode));
    this.canvas.width = Math.round(this.width * this.dpr);
    this.canvas.height = Math.round(this.height * this.dpr);
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.cachedStageKey = '';
  }

  public setStageBackground(image: ImageBitmap | HTMLImageElement | null): void {
    this.rawStageImage = image;
    this.cachedStageCanvas = null;
    this.cachedStageKey = '';
  }

  private ensureStageCache(mode: PerformanceMode): HTMLCanvasElement | null {
    const src = this.rawStageImage;
    if (!src) return null;

    const maxW = this.getStageMaxWidth(mode);
    const targetW = Math.max(1, Math.min(maxW, Math.round(this.width)));
    const targetH = Math.max(1, Math.round((targetW / Math.max(1, this.width)) * this.height));
    const key = `${targetW}x${targetH}`;

    if (this.cachedStageCanvas && this.cachedStageKey === key) {
      return this.cachedStageCanvas;
    }

    const off = document.createElement('canvas');
    off.width = targetW;
    off.height = targetH;
    const octx = off.getContext('2d');
    if (!octx) return null;

    const srcW = src instanceof HTMLImageElement ? src.naturalWidth || src.width : src.width;
    const srcH = src instanceof HTMLImageElement ? src.naturalHeight || src.height : src.height;
    if (srcW > 0 && srcH > 0) {
      // Cover scaling so background fills landscape screen without distortion
      const scale = Math.max(targetW / srcW, targetH / srcH);
      const dw = srcW * scale;
      const dh = srcH * scale;
      const dx = (targetW - dw) * 0.5;
      const dy = (targetH - dh) * 0.5;
      octx.drawImage(src, dx, dy, dw, dh);
    }

    this.cachedStageCanvas = off;
    this.cachedStageKey = key;
    return off;
  }

  public setCharacter(
    parsed: ParsedCharacter | null,
    image: ImageBitmap | HTMLImageElement | null,
    override?: CharacterTransformOverride | null,
  ): void {
    this.character = parsed;
    this.characterImage = image;
    this.characterOverride = override ? { ...override } : { ...DEFAULT_CHARACTER_OVERRIDE };
    this.currentAnimName = 'idle';
    this.animAgeSec = 0;
    this.singHoldRemainingSec = 0;
    this.lastRecordedFrameName = '';
    this.charGhosts = [];
  }

  public setCharacterOverride(override: CharacterTransformOverride): void {
    this.characterOverride = { ...override };
  }

  public triggerCharacterLane(lane: LaneIndex, bpm: number): void {
    if (!this.character) return;
    const desired = LANE_ANIM_NAMES[lane];
    const animDef = this.character.animations[desired] ?? this.character.animations.idle;
    if (!animDef) return;

    this.recordCurrentGhost();
    this.currentAnimName = animDef.anim;
    this.animAgeSec = 0;
    const beatSec = 60 / Math.max(40, bpm || 120);
    this.singHoldRemainingSec = Math.max(0.28, beatSec * this.character.singDurationBeats * 0.28);
  }

  public resetEffects(): void {
    this.displayHealth = 50;
    this.rating.active = false;
    this.currentAnimName = 'idle';
    this.animAgeSec = 0;
    this.singHoldRemainingSec = 0;
    this.charGhosts = [];
    this.lastRecordedFrameName = '';
  }

  public triggerNoteHit(_lane: LaneIndex, kind: JudgmentKind, combo: number, deltaMs: number): void {
    this.rating.active = true;
    this.rating.kind = kind;
    this.rating.label = JUDGMENT_LABELS[kind];
    this.rating.combo = combo;
    this.rating.age = 0;
    this.rating.maxAge = 0.58;
    if (kind === 'miss') {
      this.rating.subLabel = '';
    } else {
      const sign = deltaMs >= 0 ? '+' : '';
      this.rating.subLabel = `${sign}${Math.round(deltaMs)} ms`;
    }
  }

  private recordCurrentGhost(): void {
    if (!this.character) return;
    const def = this.character.animations[this.currentAnimName] ?? this.character.animations.idle;
    if (!def) return;
    const frame = resolveAnimFrame(def, this.animAgeSec);
    if (!frame) return;
    this.charGhosts.unshift({
      frame,
      animDefName: def.anim,
      age: 0,
    });
    if (this.charGhosts.length > 3) {
      this.charGhosts.length = 3;
    }
  }

  private computeLayout(settings: GameSettings): {
    radius: number;
    scaleFactor: number;
  } {
    const baseRadius = Math.max(22, Math.min(44, Math.min(this.width * 0.048, this.height * 0.072)));
    const radius = Math.max(14, baseRadius * Math.max(0.5, Math.min(1.8, settings.noteSize || 1)));
    const gap = radius * Math.max(0.1, Math.min(1.5, settings.noteSpacing ?? 0.55));
    const step = radius * 2 + gap;
    const totalW = step * 3;

    const xPct = Math.max(15, Math.min(85, settings.receptorXPercent ?? 50));
    const yPct = Math.max(10, Math.min(90, settings.receptorYPercent ?? (settings.downscroll ? 80 : 20)));

    const centerX = this.width * (xPct / 100);
    for (let i = 0; i < 4; i++) {
      this.laneCentersX[i] = centerX - totalW * 0.5 + i * step;
    }

    this.receptorY = this.height * (yPct / 100);
    this.radius = radius;

    const scaleFactor = Math.max(0.65, Math.min(1.25, this.height / 720));
    return { radius, scaleFactor };
  }

  public render(frame: RenderFrameInput): void {
    const { ctx, width, height } = this;
    const {
      settings,
      dtSec,
      mode,
      songTimeMs,
      notes,
      activeStartIdx,
      heldLanes,
      scrollSpeed,
      stats,
      durationMs,
    } = frame;

    const perfMode = settings.performanceMode ?? 'balanced';
    if (perfMode !== this.appliedPerfMode) {
      this.resize(width, height, perfMode);
    }

    const { radius, scaleFactor } = this.computeLayout(settings);

    // Pure pitch-black clear
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, width, height);

    if (mode === 'title') {
      if (frame.showTitleCircles !== false) {
        this.renderTitleBackdrop(settings);
      }
      return;
    }

    this.displayHealth = damp(this.displayHealth, stats.health, 14, dtSec);

    // 0. Lightweight cached stage background (single blit, dimmed so white circles stay razor-sharp)
    if (settings.showStageBackground && this.rawStageImage) {
      const stageCanvas = this.ensureStageCache(perfMode);
      if (stageCanvas) {
        ctx.drawImage(stageCanvas, 0, 0, width, height);
        const dim = Math.max(0, Math.min(0.95, settings.stageDimOpacity ?? 0.45));
        if (dim > 0.01) {
          ctx.fillStyle = `rgba(0,0,0,${dim.toFixed(2)})`;
          ctx.fillRect(0, 0, width, height);
        }
      }
    }

    // 1. Single centered imported character (feet-anchored, auto-flipped if enemy, mobile-optimized blur)
    if (settings.showCharacter && this.character && this.characterImage) {
      this.updateAndDrawCharacter(settings, heldLanes, dtSec, perfMode);
    }

    // Exact visible time window (O(visible) culling for dense spam charts)
    const pxPerMs = 0.45 * Math.max(0.5, scrollSpeed) * scaleFactor;
    const maxDistPx = height + radius * 3;
    const futureLimitMs = songTimeMs + maxDistPx / pxPerMs;
    const pastLimitMs = songTimeMs - maxDistPx / pxPerMs;

    // 2. Long sustain notes: full-width gray-filled oval capsules with crisp white borders
    this.drawOvalSustains(notes, activeStartIdx, futureLimitMs, pastLimitMs, songTimeMs, scrollSpeed, settings.downscroll, scaleFactor, radius);

    // 3. Player receptors: black inside with white border when idle, instant solid WHITE when pressed
    const strokeW = Math.max(2, radius * 0.09);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = strokeW;
    for (let i = 0; i < 4; i++) {
      const cx = this.laneCentersX[i];
      ctx.beginPath();
      ctx.arc(cx, this.receptorY, radius, 0, Math.PI * 2);
      ctx.fillStyle = heldLanes[i] ? '#ffffff' : '#000000';
      ctx.fill();
      ctx.stroke();
    }

    // 4. Batched note motion blur trails (disabled in ultra low-end mode!)
    const noteBlur = perfMode === 'ultra' ? 0 : Math.max(0, Math.min(1, settings.noteMotionBlur ?? 0));
    const noteRadius = radius * 0.9;
    if (noteBlur > 0.02) {
      const dir = settings.downscroll ? -1 : 1;
      const stepDist = (4 + scrollSpeed * 5.2) * noteBlur * scaleFactor;
      const layers = perfMode === 'balanced' ? (noteBlur > 0.55 ? 2 : 1) : noteBlur > 0.45 ? 3 : 2;
      for (let l = layers; l >= 1; l--) {
        const offsetY = dir * stepDist * l;
        const alpha = (1 - l / (layers + 1)) * 0.34 * noteBlur;
        ctx.fillStyle = `rgba(255,255,255,${alpha.toFixed(3)})`;
        ctx.beginPath();
        for (let i = activeStartIdx; i < notes.length; i++) {
          const state = notes[i];
          const n = state.note;
          if (n.strumTime > futureLimitMs) break;
          if (!n.isPlayer || state.judged || state.missed) continue;
          const y = computeNoteY(n.strumTime, songTimeMs, this.receptorY, scrollSpeed, settings.downscroll, scaleFactor) + offsetY;
          if (y < -radius * 2 || y > height + radius * 2) continue;
          const x = this.laneCentersX[n.lane];
          ctx.moveTo(x + noteRadius * 0.96, y);
          ctx.arc(x, y, noteRadius * 0.96, 0, Math.PI * 2);
        }
        ctx.fill();
      }
    }

    // 5. Batch ALL active solid white note circles into ONE draw call!
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    for (let i = activeStartIdx; i < notes.length; i++) {
      const state = notes[i];
      const n = state.note;
      if (n.strumTime > futureLimitMs) break;
      if (!n.isPlayer || state.judged || state.missed) continue;
      const y = computeNoteY(n.strumTime, songTimeMs, this.receptorY, scrollSpeed, settings.downscroll, scaleFactor);
      if (y < -radius * 2 || y > height + radius * 2) continue;
      const x = this.laneCentersX[n.lane];
      ctx.moveTo(x + noteRadius, y);
      ctx.arc(x, y, noteRadius, 0, Math.PI * 2);
    }
    ctx.fill();

    // 6. Batch ALL missed note circles into ONE draw call!
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    ctx.beginPath();
    for (let i = activeStartIdx; i < notes.length; i++) {
      const state = notes[i];
      const n = state.note;
      if (n.strumTime > futureLimitMs) break;
      if (!n.isPlayer || state.judged || !state.missed) continue;
      const y = computeNoteY(n.strumTime, songTimeMs, this.receptorY, scrollSpeed, settings.downscroll, scaleFactor);
      if (y < -radius * 2 || y > height + radius * 2) continue;
      const x = this.laneCentersX[n.lane];
      ctx.moveTo(x + noteRadius, y);
      ctx.arc(x, y, noteRadius, 0, Math.PI * 2);
    }
    ctx.fill();

    // 7. Static crisp Psych Engine rating readout
    this.renderRating(dtSec, settings.receptorXPercent ?? 50);

    // 8. Minimal 2px top progress line
    const progress = durationMs > 0 ? Math.max(0, Math.min(1, songTimeMs / durationMs)) : 0;
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.fillRect(0, 0, width, 2);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width * progress, 2);

    // 9. Minimal monochrome health bar
    this.drawHealthBar(settings.downscroll, width, height);
  }

  private drawOvalSustains(
    notes: ActiveNoteState[],
    activeStartIdx: number,
    futureLimitMs: number,
    pastLimitMs: number,
    songTimeMs: number,
    scrollSpeed: number,
    downscroll: boolean,
    scaleFactor: number,
    radius: number,
  ): void {
    const ctx = this.ctx;
    const noteDiameter = radius * 0.9 * 2;
    const dir = downscroll ? -1 : 1;

    for (let i = activeStartIdx; i < notes.length; i++) {
      const state = notes[i];
      const n = state.note;
      if (n.strumTime > futureLimitMs) break;
      if (!n.isPlayer || n.sustainLength <= 0 || state.holdCompleted) continue;
      if (n.strumTime + n.sustainLength < pastLimitMs) continue;

      const lineW = state.missed ? 2 : state.holding ? 3 : 2.5;
      const tailWidth = Math.max(16, noteDiameter - lineW);
      const halfTail = tailWidth * 0.5;

      const headY = computeNoteY(n.strumTime, songTimeMs, this.receptorY, scrollSpeed, downscroll, scaleFactor);
      const tailHeight = computeSustainHeight(n.sustainLength, scrollSpeed, scaleFactor);
      const anchorY = state.holding ? this.receptorY : headY;
      const startY = anchorY - dir * halfTail;
      const endY = headY + dir * tailHeight;
      const rawTop = Math.min(startY, endY);
      const rawBot = Math.max(startY, endY);
      const topY = Math.max(-tailWidth, rawTop);
      const botY = Math.min(this.height + tailWidth, rawBot);
      const h = botY - topY;
      if (h <= 4) continue;

      const x = this.laneCentersX[n.lane] - halfTail;
      const cornerR = Math.min(halfTail, h * 0.5);

      ctx.beginPath();
      ctx.roundRect(x, topY, tailWidth, h, cornerR);

      if (state.missed) {
        ctx.fillStyle = '#2a2a2a';
        ctx.strokeStyle = 'rgba(255,255,255,0.48)';
      } else if (state.holding) {
        ctx.fillStyle = '#7a7a7a';
        ctx.strokeStyle = '#ffffff';
      } else {
        ctx.fillStyle = '#555555';
        ctx.strokeStyle = '#ffffff';
      }
      ctx.lineWidth = lineW;
      ctx.fill();
      ctx.stroke();
    }
  }

  private updateAndDrawCharacter(
    settings: GameSettings,
    heldLanes: readonly boolean[],
    dtSec: number,
    perfMode: PerformanceMode,
  ): void {
    const ch = this.character;
    const img = this.characterImage;
    if (!ch || !img) return;

    const anyHeld = heldLanes[0] || heldLanes[1] || heldLanes[2] || heldLanes[3];
    this.animAgeSec += dtSec;

    if (this.currentAnimName !== 'idle' && !anyHeld) {
      this.singHoldRemainingSec -= dtSec;
      if (this.singHoldRemainingSec <= 0) {
        this.recordCurrentGhost();
        this.currentAnimName = 'idle';
        this.animAgeSec = 0;
      }
    }

    const animDef = ch.animations[this.currentAnimName] ?? ch.animations.idle;
    if (!animDef) return;

    const frame = resolveAnimFrame(animDef, this.animAgeSec);
    if (!frame) return;

    const charBlur = perfMode === 'ultra' ? 0 : Math.max(0, Math.min(1, settings.characterMotionBlur ?? 0));
    if (charBlur > 0.02 && frame.name !== this.lastRecordedFrameName) {
      if (this.lastRecordedFrameName) {
        this.recordCurrentGhost();
      }
      this.lastRecordedFrameName = frame.name;
    }

    // Age & prune ghosts
    for (let i = this.charGhosts.length - 1; i >= 0; i--) {
      this.charGhosts[i].age += dtSec;
      if (this.charGhosts[i].age > 0.16) {
        this.charGhosts.splice(i, 1);
      }
    }

    const maxGhosts = perfMode === 'balanced' ? 2 : 3;
    if (charBlur > 0.02 && this.charGhosts.length > 0) {
      for (let i = Math.min(this.charGhosts.length, maxGhosts) - 1; i >= 0; i--) {
        const g = this.charGhosts[i];
        const alpha = (1 - g.age / 0.16) * 0.3 * charBlur * (1 - i * 0.25);
        if (alpha <= 0.01) continue;
        const gDef = ch.animations[g.animDefName] ?? animDef;
        const placement = computeCharacterPlacement({
          character: ch,
          frame: g.frame,
          animDef: gDef,
          viewWidth: this.width,
          viewHeight: this.height,
          userScale: settings.characterScale ?? 1.0,
          userYPercent: settings.characterYPercent ?? 84,
          autoFlipEnemy: settings.autoFlipEnemy ?? true,
          override: this.characterOverride,
        });
        this.drawSparrowPlaced(img, g.frame, placement, alpha);
      }
    }

    const placement = computeCharacterPlacement({
      character: ch,
      frame,
      animDef,
      viewWidth: this.width,
      viewHeight: this.height,
      userScale: settings.characterScale ?? 1.0,
      userYPercent: settings.characterYPercent ?? 84,
      autoFlipEnemy: settings.autoFlipEnemy ?? true,
      override: this.characterOverride,
    });
    this.drawSparrowPlaced(img, frame, placement, 1);
  }

  private drawSparrowPlaced(
    img: ImageBitmap | HTMLImageElement,
    frame: SparrowFrame,
    placement: { anchorX: number; anchorY: number; flipX: boolean; dx: number; dy: number; drawW: number; drawH: number },
    alpha: number,
  ): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(placement.anchorX, placement.anchorY);
    if (placement.flipX) {
      ctx.scale(-1, 1);
    }
    ctx.drawImage(
      img,
      frame.x,
      frame.y,
      frame.width,
      frame.height,
      placement.dx,
      placement.dy,
      placement.drawW,
      placement.drawH,
    );
    ctx.restore();
  }

  private renderTitleBackdrop(settings: GameSettings): void {
    const { ctx, width, height } = this;
    const isShort = height < 500;
    const baseR = Math.max(20, Math.min(38, Math.min(width * 0.036, height * 0.072)));
    const r = baseR * Math.max(0.6, Math.min(1.4, settings.noteSize || 1));
    const gap = r * Math.max(0.2, Math.min(1.1, settings.noteSpacing ?? 0.55));
    const step = r * 2 + gap;
    const gridW = Math.min(width - 80, 1024);
    const colCenterX = width >= 768 ? width * 0.5 - gridW * 0.25 - 12 : width * 0.5;
    const startX = colCenterX - step * 1.5;
    const y = isShort ? height * 0.27 : height * 0.34;

    ctx.strokeStyle = 'rgba(255,255,255,0.92)';
    ctx.lineWidth = Math.max(2, r * 0.09);
    ctx.beginPath();
    for (let i = 0; i < 4; i++) {
      const cx = startX + i * step;
      ctx.moveTo(cx + r, y);
      ctx.arc(cx, y, r, 0, Math.PI * 2);
    }
    ctx.stroke();
  }

  private renderRating(dtSec: number, xPct: number): void {
    const r = this.rating;
    if (!r.active) return;
    r.age += dtSec;
    if (r.age >= r.maxAge) {
      r.active = false;
      return;
    }

    const ctx = this.ctx;
    const x = this.width * (Math.max(15, Math.min(85, xPct)) / 100);
    const y = this.receptorY > this.height * 0.5 ? this.height * 0.38 : this.height * 0.52;
    const alpha = r.age < 0.38 ? 1 : Math.max(0, 1 - (r.age - 0.38) / 0.2);

    ctx.globalAlpha = r.kind === 'miss' ? alpha * 0.55 : alpha;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    ctx.font = '800 32px "Outfit", system-ui, sans-serif';
    if (r.kind === 'sick') ctx.fillStyle = '#ffffff';
    else if (r.kind === 'good') ctx.fillStyle = 'rgba(255,255,255,0.85)';
    else if (r.kind === 'bad') ctx.fillStyle = 'rgba(255,255,255,0.65)';
    else ctx.fillStyle = 'rgba(255,255,255,0.45)';
    ctx.fillText(r.label, x, y);

    if (r.subLabel) {
      ctx.font = '700 12px "JetBrains Mono", monospace';
      ctx.fillStyle = 'rgba(255,255,255,0.55)';
      ctx.fillText(r.subLabel, x, y + 24);
    }

    if (r.combo >= 1 && r.kind !== 'miss') {
      ctx.font = '700 20px "JetBrains Mono", monospace';
      ctx.fillStyle = '#ffffff';
      ctx.fillText(String(r.combo).padStart(3, '0'), x, y + 46);
    }
    ctx.globalAlpha = 1;
  }

  private drawHealthBar(downscroll: boolean, width: number, height: number): void {
    const ctx = this.ctx;
    const barW = Math.min(340, width - 56);
    const barH = 5;
    const x = (width - barW) * 0.5;
    const y = downscroll ? 60 : height - 42;
    const ratio = Math.max(0, Math.min(1, this.displayHealth / 100));

    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    ctx.fillRect(x, y, barW, barH);

    const fillW = barW * ratio;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(x + barW - fillW, y, fillW, barH);
  }
}
