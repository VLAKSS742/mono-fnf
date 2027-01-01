import type {
  CharacterAnimDef,
  CharacterTransformOverride,
  LaneIndex,
  ParsedCharacter,
  SparrowFrame,
} from './types';

export const LANE_ANIM_NAMES: Record<LaneIndex, string> = {
  0: 'singLEFT',
  1: 'singDOWN',
  2: 'singUP',
  3: 'singRIGHT',
};

export const DEFAULT_CHARACTER_OVERRIDE: CharacterTransformOverride = {
  flipX: null,
  offsetX: 0,
  offsetY: 0,
  scale: 1.0,
};

/**
 * Heuristic to detect whether a Psych Engine character JSON represents an enemy/opponent skin.
 * In Psych Engine, player/BF skins almost always have flip_x: true (facing left) or player names;
 * opponent skins almost always have flip_x: false (facing right).
 */
export function isLikelyEnemyCharacter(name: string, rawFlipX: boolean): boolean {
  const lower = name.toLowerCase();
  const explicitPlayer =
    /(^|[-_\s/])(bf|boyfriend|player|pico-player|gf-player)([-_\s/]|$)/i.test(lower);
  if (explicitPlayer) return false;

  const explicitGf = /(^|[-_\s/])(gf|girlfriend)([-_\s/]|$)/i.test(lower);
  if (explicitGf) return false;

  const explicitEnemy =
    /(^|[-_\s/])(dad|opponent|enemy|spooky|mom|parents|senpai|spirit|tankman|monster|pico|whitty|tricky|sarv|ruv|garcello|agoti|tabi|kapi|shaggy|bob|ron|exe|sonic\.?exe|mx|hypno|bendy|cuphead|sans|impostor)([-_\s/]|$)/i.test(
      lower,
    );
  if (explicitEnemy && !rawFlipX) return true;

  return !rawFlipX;
}

/**
 * Resolves whether the character should be rendered mirrored horizontally.
 * When autoFlipEnemy is enabled and user hasn't set a manual override,
 * enemy skins flip horizontally so they face consistently as the player character.
 */
export function resolveCharacterFlipX(
  ch: Pick<ParsedCharacter, 'flipX' | 'isEnemy'>,
  override: Pick<CharacterTransformOverride, 'flipX'> | null | undefined,
  autoFlipEnemy: boolean,
): boolean {
  if (override && override.flipX !== null && override.flipX !== undefined) {
    return override.flipX;
  }
  if (autoFlipEnemy && ch.isEnemy) {
    return !ch.flipX;
  }
  return ch.flipX;
}

export interface CharacterPlacementResult {
  anchorX: number;
  anchorY: number;
  scale: number;
  flipX: boolean;
  dx: number;
  dy: number;
  drawW: number;
  drawH: number;
}

/**
 * Computes rock-solid feet-anchored placement for a Sparrow character frame.
 * Fixes the classic Psych Engine crooked/jumping sprite issue by:
 * 1. Auto-normalizing visual height from the idle frame (so huge 4K & tiny pixel sheets stand cleanly).
 * 2. Anchoring horizontally at center and vertically at the idle frame's bottom baseline (feet!).
 * 3. Subtracting the idle animation's global stage offset so raw stage coordinates never shove the sprite off-screen.
 * 4. Applying manual user fine-tuning (offsetX, offsetY, scale, flipX) in screen space.
 */
export function computeCharacterPlacement(params: {
  character: ParsedCharacter;
  frame: SparrowFrame;
  animDef: CharacterAnimDef;
  viewWidth: number;
  viewHeight: number;
  userScale: number;
  userYPercent: number;
  autoFlipEnemy: boolean;
  override?: CharacterTransformOverride | null;
}): CharacterPlacementResult {
  const {
    character,
    frame,
    animDef,
    viewWidth,
    viewHeight,
    userScale,
    userYPercent,
    autoFlipEnemy,
    override,
  } = params;

  const idleDef = character.animations.idle ?? animDef;
  const idleFrame = idleDef.frames[0] ?? frame;
  const refH = Math.max(40, idleFrame.frameHeight || idleFrame.height || 400);

  // Target visual height proportional to viewport height (fits landscape phones & desktops alike)
  const targetIdleHeight = viewHeight * 0.48;
  const fitScale = targetIdleHeight / refH;
  // Blend gently with authored character scale so relative sizing stays meaningful without blowing up screen
  const safeCharScale = Math.max(0.4, Math.min(2.2, character.scale || 1));
  const safeOverrideScale = Math.max(0.4, Math.min(2.2, override?.scale ?? 1));
  const safeUserScale = Math.max(0.4, Math.min(2.2, userScale || 1));
  const scale = fitScale * Math.min(1.6, Math.max(0.65, safeCharScale)) * safeUserScale * safeOverrideScale;

  const flipX = resolveCharacterFlipX(character, override, autoFlipEnemy);

  // Anchor at center horizontally, feet baseline vertically
  const anchorX = viewWidth * 0.5 + (override?.offsetX ?? 0) * (viewHeight / 720);
  const clampedYPct = Math.max(20, Math.min(98, userYPercent || 84));
  const anchorY = viewHeight * (clampedYPct / 100) + (override?.offsetY ?? 0) * (viewHeight / 720);

  // Subtract idle animation offset so huge Psych stage offsets stay centered on feet
  const relOffsetX = animDef.offsetX - idleDef.offsetX;
  const relOffsetY = animDef.offsetY - idleDef.offsetY;

  const drawW = frame.width * scale;
  const drawH = frame.height * scale;
  const fullW = Math.max(frame.width, frame.frameWidth) * scale;
  const fullH = Math.max(frame.height, frame.frameHeight) * scale;

  // Frame trim coordinates relative to full untrimmed canvas box (bottom-center aligned)
  const dx = -fullW * 0.5 - frame.frameX * scale - relOffsetX * scale * 0.45;
  const dy = -fullH - frame.frameY * scale - relOffsetY * scale * 0.45;

  return { anchorX, anchorY, scale, flipX, dx, dy, drawW, drawH };
}

/**
 * Pure, dependency-free Sparrow Atlas XML parser.
 * Works identically in browser and Node unit tests (no DOMParser required).
 */
export function parseSparrowXml(xmlText: string): SparrowFrame[] {
  const trimmed = xmlText.trim();
  if (!trimmed) {
    throw new Error('XML-файл пустой.');
  }

  const frames: SparrowFrame[] = [];
  const tagRegex = /<SubTexture\b([^>]*?)\/?>/gi;
  let match: RegExpExecArray | null;

  while ((match = tagRegex.exec(trimmed)) !== null) {
    const attrBlock = match[1];
    const attrs: Record<string, string> = {};
    const attrRegex = /([a-zA-Z_:][\w:.-]*)\s*=\s*"([^"]*)"/g;
    let am: RegExpExecArray | null;
    while ((am = attrRegex.exec(attrBlock)) !== null) {
      attrs[am[1]] = am[2];
    }

    const name = attrs.name ?? '';
    const x = Number(attrs.x);
    const y = Number(attrs.y);
    const width = Number(attrs.width);
    const height = Number(attrs.height);

    if (!name || !Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(width) || !Number.isFinite(height)) {
      continue;
    }

    const frameX = attrs.frameX !== undefined ? Number(attrs.frameX) || 0 : 0;
    const frameY = attrs.frameY !== undefined ? Number(attrs.frameY) || 0 : 0;
    const frameWidth = attrs.frameWidth !== undefined ? Number(attrs.frameWidth) || width : width;
    const frameHeight = attrs.frameHeight !== undefined ? Number(attrs.frameHeight) || height : height;

    frames.push({ name, x, y, width, height, frameX, frameY, frameWidth, frameHeight });
  }

  if (frames.length === 0) {
    throw new Error('В XML не найдены кадры <SubTexture>.');
  }

  return frames;
}

/**
 * Matches frames belonging to an animation prefix (classic FNF / Psych Engine Sparrow matching).
 */
function pickFramesForAnim(allFrames: SparrowFrame[], prefix: string, indices?: number[]): SparrowFrame[] {
  const cleanPrefix = prefix.trim();
  if (!cleanPrefix) return [];

  let matched = allFrames.filter((f) => f.name.startsWith(cleanPrefix));
  if (matched.length === 0) {
    const lower = cleanPrefix.toLowerCase();
    matched = allFrames.filter((f) => f.name.toLowerCase().startsWith(lower));
    if (matched.length === 0) return [];
  }

  matched.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));

  if (indices && indices.length > 0) {
    return indices.map((idx) => matched[idx]).filter((f): f is SparrowFrame => Boolean(f));
  }

  return matched;
}

/**
 * Parse a Psych Engine / FNF character JSON together with its Sparrow XML atlas.
 */
export function parseCharacterFiles(
  jsonText: string,
  xmlText: string,
  fallbackName = 'Персонаж',
): ParsedCharacter {
  const trimmedJson = jsonText.trim();
  if (!trimmedJson) {
    throw new Error('JSON-файл персонажа пустой.');
  }

  let raw: unknown;
  try {
    raw = JSON.parse(trimmedJson);
  } catch {
    throw new Error('Не удалось прочитать JSON персонажа. Проверьте формат файла.');
  }

  if (!raw || typeof raw !== 'object') {
    throw new Error('JSON персонажа должен быть объектом.');
  }

  const allFrames = parseSparrowXml(xmlText);
  const obj = raw as Record<string, unknown>;
  const rawAnims = Array.isArray(obj.animations) ? obj.animations : [];

  const animations: Record<string, CharacterAnimDef> = {};

  for (const item of rawAnims) {
    if (!item || typeof item !== 'object') continue;
    const a = item as Record<string, unknown>;
    const anim = typeof a.anim === 'string' ? a.anim.trim() : '';
    const prefix = typeof a.name === 'string' ? a.name.trim() : '';
    if (!anim || !prefix) continue;

    const fpsRaw = Number(a.fps);
    const fps = Number.isFinite(fpsRaw) && fpsRaw > 0 && fpsRaw <= 120 ? fpsRaw : 24;
    const loop = Boolean(a.loop);
    const offsets = Array.isArray(a.offsets) ? a.offsets : [0, 0];
    const offsetX = Number(offsets[0]) || 0;
    const offsetY = Number(offsets[1]) || 0;
    const indices = Array.isArray(a.indices)
      ? a.indices.map((n) => Math.floor(Number(n))).filter((n) => Number.isFinite(n) && n >= 0)
      : undefined;

    const frames = pickFramesForAnim(allFrames, prefix, indices);
    if (frames.length === 0) continue;

    animations[anim] = { anim, prefix, fps, loop, offsetX, offsetY, frames };
  }

  // Fallback: if no JSON animations matched XML, synthesize basic idle from all frames
  if (Object.keys(animations).length === 0) {
    animations.idle = {
      anim: 'idle',
      prefix: allFrames[0].name,
      fps: 24,
      loop: true,
      offsetX: 0,
      offsetY: 0,
      frames: allFrames,
    };
  }

  // Ensure idle exists (fall back to danceLeft or first available animation)
  if (!animations.idle) {
    if (animations.danceLeft) {
      animations.idle = { ...animations.danceLeft, anim: 'idle', loop: true };
    } else {
      const firstKey = Object.keys(animations)[0];
      animations.idle = { ...animations[firstKey], anim: 'idle', loop: true };
    }
  }

  const scaleRaw = Number(obj.scale);
  const scale = Number.isFinite(scaleRaw) && scaleRaw > 0.1 && scaleRaw <= 6 ? scaleRaw : 1.0;
  const flipX = Boolean(obj.flip_x);
  const posArr = Array.isArray(obj.position) ? obj.position : [0, 0];
  const posX = Number(posArr[0]) || 0;
  const posY = Number(posArr[1]) || 0;
  const singDurationRaw = Number(obj.sing_duration);
  const singDurationBeats =
    Number.isFinite(singDurationRaw) && singDurationRaw > 0.5 && singDurationRaw <= 20
      ? singDurationRaw
      : 4.0;

  const imageName = typeof obj.image === 'string' ? obj.image.split('/').pop()?.trim() : '';
  const name = fallbackName !== 'Персонаж' ? fallbackName : imageName || fallbackName;
  const isEnemy = isLikelyEnemyCharacter(`${fallbackName} ${imageName ?? ''}`, flipX);

  return {
    name,
    scale,
    flipX,
    isEnemy,
    posX,
    posY,
    singDurationBeats,
    animations,
  };
}

/**
 * Pure frame index calculation (frame-rate independent: identical at 12 FPS and 60 FPS).
 */
export function resolveAnimFrame(def: CharacterAnimDef, ageSec: number): SparrowFrame | null {
  const count = def.frames.length;
  if (count === 0) return null;
  const rawIdx = Math.floor(Math.max(0, ageSec) * def.fps);
  const idx = def.loop ? rawIdx % count : Math.min(count - 1, rawIdx);
  return def.frames[idx] ?? null;
}
