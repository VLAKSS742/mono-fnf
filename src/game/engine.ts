import type {
  ChartNote,
  ClearFlag,
  GameSettings,
  GameplayStats,
  JudgmentCounts,
  JudgmentKind,
  LaneIndex,
  ParsedChart,
  SongEntry,
} from './types';

/**
 * Exact Psych Engine default judgment windows (in milliseconds).
 */
export const JUDGMENT_WINDOWS_MS = {
  sick: 45,
  good: 90,
  bad: 135,
  shit: 166,
} as const;

export const MISS_WINDOW_MS = 166;
export const NOTE_HIT_EARLY_LIMIT_MS = 166;

export const JUDGMENT_SCORES: Record<JudgmentKind, number> = {
  sick: 350,
  good: 200,
  bad: 100,
  shit: 50,
  miss: -10,
};

export const JUDGMENT_ACC_WEIGHT: Record<JudgmentKind, number> = {
  sick: 1.0,
  good: 0.67,
  bad: 0.34,
  shit: 0.0,
  miss: 0.0,
};

export const JUDGMENT_HEALTH_DELTA: Record<JudgmentKind, number> = {
  sick: 2.3,
  good: 1.4,
  bad: -1.8,
  shit: -3.2,
  miss: -4.8,
};

export const JUDGMENT_LABELS: Record<JudgmentKind, string> = {
  sick: 'SICK!!',
  good: 'GOOD!',
  bad: 'BAD',
  shit: 'SHIT',
  miss: 'MISS',
};

export const DEFAULT_SETTINGS: GameSettings = {
  downscroll: false,
  scrollSpeedOverride: 0,
  playbackRate: 1.0,
  audioOffsetMs: 0,
  ghostTapping: true,
  hitboxStyle: 'hidden',
  hitboxLayout: 'full',
  showOpponentNotes: false,
  hitSound: false,
  muted: false,
  noteSize: 1.0,
  noteSpacing: 0.55,
  receptorXPercent: 50,
  receptorYPercent: 20,
  noteMotionBlur: 0.45,
  characterMotionBlur: 0.35,
  showCharacter: true,
  characterScale: 1.0,
  characterYPercent: 84,
  performanceMode: 'balanced',
  showStageBackground: true,
  stageDimOpacity: 0.45,
  autoFlipEnemy: true,
};

/**
 * Frame-rate-independent exponential smoothing.
 * Moving from current -> target produces the exact same value at 12 FPS, 60 FPS, or 144 FPS
 * after the same elapsed wall time.
 */
export function damp(current: number, target: number, lambda: number, dtSeconds: number): number {
  const safeDt = Math.max(0, dtSeconds);
  if (safeDt === 0) return current;
  return target + (current - target) * Math.exp(-lambda * safeDt);
}

/**
 * Clamp frame delta time so tab switches or spikes never break simulation.
 */
export function clampDt(rawDtSeconds: number, maxDt = 0.05): number {
  if (!Number.isFinite(rawDtSeconds) || rawDtSeconds <= 0) return 0;
  return Math.min(rawDtSeconds, maxDt);
}

/**
 * Pure analytical note Y coordinate based purely on song time (ms).
 * Identical physics at 12 FPS, 60 FPS, 120 FPS, and 240 FPS.
 * Matches classic FNF / Psych Engine scroll math: 0.45 * speed px/ms on a 720p logical scale.
 */
export function computeNoteY(
  strumTimeMs: number,
  songTimeMs: number,
  receptorY: number,
  scrollSpeed: number,
  downscroll: boolean,
  scaleFactor = 1,
): number {
  const diffMs = strumTimeMs - songTimeMs;
  const pxPerMs = 0.45 * Math.max(0.5, scrollSpeed) * scaleFactor;
  const offset = diffMs * pxPerMs;
  return downscroll ? receptorY - offset : receptorY + offset;
}

/**
 * Compute sustain tail height in pixels purely from sustain duration and scroll speed.
 */
export function computeSustainHeight(
  sustainLengthMs: number,
  scrollSpeed: number,
  scaleFactor = 1,
): number {
  if (sustainLengthMs <= 0) return 0;
  return sustainLengthMs * 0.45 * Math.max(0.5, scrollSpeed) * scaleFactor;
}

/**
 * Judge a note hit given absolute timing difference in milliseconds.
 */
export function judgeTiming(absDeltaMs: number): JudgmentKind | null {
  if (!Number.isFinite(absDeltaMs)) return null;
  if (absDeltaMs <= JUDGMENT_WINDOWS_MS.sick) return 'sick';
  if (absDeltaMs <= JUDGMENT_WINDOWS_MS.good) return 'good';
  if (absDeltaMs <= JUDGMENT_WINDOWS_MS.bad) return 'bad';
  if (absDeltaMs <= JUDGMENT_WINDOWS_MS.shit) return 'shit';
  return null;
}

/**
 * Compute weighted accuracy percentage (0..100) matching Psych Engine formula.
 */
export function computeAccuracy(counts: JudgmentCounts): number {
  const total = counts.sick + counts.good + counts.bad + counts.shit + counts.miss;
  if (total <= 0) return 100;
  const weighted =
    counts.sick * JUDGMENT_ACC_WEIGHT.sick +
    counts.good * JUDGMENT_ACC_WEIGHT.good +
    counts.bad * JUDGMENT_ACC_WEIGHT.bad +
    counts.shit * JUDGMENT_ACC_WEIGHT.shit;
  return Math.max(0, Math.min(100, (weighted / total) * 100));
}

/**
 * Compute letter rank and clear flag matching Psych Engine.
 */
export function computeRank(
  accuracy: number,
  counts: JudgmentCounts,
): { grade: string; clearFlag: ClearFlag } {
  const total = counts.sick + counts.good + counts.bad + counts.shit + counts.miss;
  let grade = 'F';
  if (total === 0) {
    grade = '—';
  } else if (accuracy >= 99.99) {
    grade = 'S++';
  } else if (accuracy >= 95) {
    grade = 'S+';
  } else if (accuracy >= 90) {
    grade = 'S';
  } else if (accuracy >= 80) {
    grade = 'A';
  } else if (accuracy >= 70) {
    grade = 'B';
  } else if (accuracy >= 60) {
    grade = 'C';
  } else if (accuracy >= 50) {
    grade = 'D';
  }

  let clearFlag: ClearFlag = 'Clear';
  if (counts.miss === 0 && counts.bad === 0 && counts.shit === 0 && counts.good === 0 && counts.sick > 0) {
    clearFlag = 'MFC';
  } else if (counts.miss === 0 && counts.bad === 0 && counts.shit === 0 && counts.good > 0) {
    clearFlag = 'GFC';
  } else if (counts.miss === 0) {
    clearFlag = 'FC';
  } else if (counts.miss < 10) {
    clearFlag = 'SDCB';
  }

  return { grade, clearFlag };
}

export function createInitialStats(): GameplayStats {
  return {
    score: 0,
    combo: 0,
    maxCombo: 0,
    health: 50,
    counts: { sick: 0, good: 0, bad: 0, shit: 0, miss: 0 },
    totalJudged: 0,
    accuracy: 100,
    grade: '—',
    clearFlag: 'Clear',
    lastJudgment: null,
    lastDeltaMs: 0,
  };
}

/**
 * Pure stats update on a judgment event (tap hit or miss).
 */
export function applyJudgment(
  stats: GameplayStats,
  kind: JudgmentKind,
  signedDeltaMs = 0,
): GameplayStats {
  const counts: JudgmentCounts = { ...stats.counts };
  counts[kind] += 1;

  const isComboBreak = kind === 'miss' || kind === 'shit';
  const combo = isComboBreak ? 0 : stats.combo + 1;
  const maxCombo = Math.max(stats.maxCombo, combo);
  const score = stats.score + JUDGMENT_SCORES[kind];
  const health = Math.max(0, Math.min(100, stats.health + JUDGMENT_HEALTH_DELTA[kind]));
  const totalJudged = stats.totalJudged + 1;
  const accuracy = computeAccuracy(counts);
  const { grade, clearFlag } = computeRank(accuracy, counts);

  return {
    score,
    combo,
    maxCombo,
    health,
    counts,
    totalJudged,
    accuracy,
    grade,
    clearFlag,
    lastJudgment: kind,
    lastDeltaMs: signedDeltaMs,
  };
}

/**
 * Parse classic FNF / Psych Engine 0.6 / 0.7 / 1.0 JSON charts.
 * Throws descriptive Russian Error messages when invalid.
 */
export function parseFnfChart(rawInput: string | unknown): ParsedChart {
  let data: unknown = rawInput;
  if (typeof rawInput === 'string') {
    const trimmed = rawInput.trim();
    if (!trimmed) {
      throw new Error('JSON-файл пустой.');
    }
    try {
      data = JSON.parse(trimmed);
    } catch {
      throw new Error('Не удалось прочитать JSON. Проверьте синтаксис файла.');
    }
  }

  if (!data || typeof data !== 'object') {
    throw new Error('Неверный формат чарта: ожидается объект JSON.');
  }

  const rootObj = data as Record<string, unknown>;
  const songObj =
    rootObj.song && typeof rootObj.song === 'object'
      ? (rootObj.song as Record<string, unknown>)
      : rootObj;

  const rawSections = songObj.notes;
  if (!Array.isArray(rawSections) || rawSections.length === 0) {
    throw new Error('В JSON не найдены секции нот (поле "notes").');
  }

  const songName =
    typeof songObj.song === 'string' && songObj.song.trim()
      ? songObj.song.trim()
      : 'Imported Track';

  const bpmRaw = Number(songObj.bpm);
  const bpm = Number.isFinite(bpmRaw) && bpmRaw > 20 && bpmRaw < 600 ? bpmRaw : 120;

  const speedRaw = Number(songObj.speed);
  const speed = Number.isFinite(speedRaw) && speedRaw >= 0.4 && speedRaw <= 8 ? speedRaw : 2.2;

  const needsVoices = typeof songObj.needsVoices === 'boolean' ? songObj.needsVoices : true;

  const notes: ChartNote[] = [];
  let nextId = 1;

  for (const sec of rawSections) {
    if (!sec || typeof sec !== 'object') continue;
    const section = sec as Record<string, unknown>;
    const mustHitSection = Boolean(section.mustHitSection);
    const sectionNotes = section.sectionNotes;
    if (!Array.isArray(sectionNotes)) continue;

    for (const entry of sectionNotes) {
      if (!Array.isArray(entry) || entry.length < 2) continue;

      const strumTime = Number(entry[0]);
      const rawLane = Number(entry[1]);
      const sustainLength = entry.length >= 3 ? Math.max(0, Number(entry[2]) || 0) : 0;
      const noteType = typeof entry[3] === 'string' ? entry[3] : undefined;

      if (!Number.isFinite(strumTime) || strumTime < 0 || !Number.isFinite(rawLane)) continue;

      // Ignore special hurt/unplayable notes cleanly (keep standard & alt/no-anim notes)
      if (
        noteType === 'Hurt Note' ||
        noteType === 'Mine' ||
        noteType === 'Death Note'
      ) {
        continue;
      }

      const intLane = Math.floor(rawLane);
      if (intLane < 0 || intLane > 7) continue;

      // Psych Engine / classic FNF lane mapping:
      // If mustHitSection === true: lanes 0..3 belong to Player, 4..7 belong to Opponent
      // If mustHitSection === false: lanes 0..3 belong to Opponent, 4..7 belong to Player
      const isPlayer = mustHitSection ? intLane < 4 : intLane >= 4;
      const lane = (intLane % 4) as LaneIndex;

      notes.push({
        id: nextId++,
        strumTime,
        lane,
        sustainLength: sustainLength >= 25 ? sustainLength : 0,
        isPlayer,
        noteType,
      });
    }
  }

  if (notes.length === 0) {
    throw new Error('В выбранном JSON нет игровых нот.');
  }

  // Sort chronologically, breaking ties by lane for determinism
  notes.sort((a, b) => a.strumTime - b.strumTime || a.lane - b.lane || a.id - b.id);

  // Deduplicate ultra-close stacked notes in the same lane (< 12ms)
  const deduped: ChartNote[] = [];
  for (const n of notes) {
    const prev = deduped.length > 0 ? deduped[deduped.length - 1] : null;
    if (
      prev &&
      prev.isPlayer === n.isPlayer &&
      prev.lane === n.lane &&
      Math.abs(n.strumTime - prev.strumTime) < 12
    ) {
      if (n.sustainLength > prev.sustainLength) {
        prev.sustainLength = n.sustainLength;
      }
      continue;
    }
    deduped.push(n);
  }

  const lastNote = deduped[deduped.length - 1];
  const durationMs = lastNote.strumTime + lastNote.sustainLength + 2000;

  const stageName = typeof songObj.stage === 'string' && songObj.stage.trim() ? songObj.stage.trim() : undefined;
  const player1 = typeof songObj.player1 === 'string' && songObj.player1.trim() ? songObj.player1.trim() : undefined;
  const player2 = typeof songObj.player2 === 'string' && songObj.player2.trim() ? songObj.player2.trim() : undefined;

  return {
    songName,
    bpm,
    speed,
    needsVoices,
    notes: deduped,
    durationMs,
    stageName,
    player1,
    player2,
  };
}

/**
 * Generates clean, musical built-in demo songs synthesized in real time via Web Audio.
 */
function buildChillDemoChart(): ParsedChart {
  const bpm = 124;
  const beatMs = 60000 / bpm;
  const stepMs = beatMs / 2; // eighth note grid
  const notes: ChartNote[] = [];
  let id = 1;

  // 16 bars (~31 seconds), fun balanced rhythm
  const pattern: Array<[number, LaneIndex, number]> = [
    // Intro phrase (bar 0..3) - approachable & groovy
    [4, 0, 0], [6, 1, 0], [8, 2, 0], [10, 3, 0],
    [12, 2, 0], [14, 1, 0], [16, 0, beatMs * 0.75],
    [18, 3, 0], [20, 2, 0], [22, 1, 0], [24, 0, 0],
    [26, 2, 0], [28, 3, beatMs * 0.8],

    // Verse A (bar 4..7) - smooth staircases
    [32, 0, 0], [33, 1, 0], [34, 2, 0], [36, 3, 0],
    [38, 2, 0], [40, 1, 0], [42, 0, 0], [44, 2, beatMs * 0.6],
    [48, 3, 0], [49, 2, 0], [50, 1, 0], [52, 0, 0],
    [54, 1, 0], [56, 2, 0], [58, 3, 0], [60, 1, beatMs * 0.7],

    // Hook with gentle chords (bar 8..11)
    [64, 0, 0], [64, 3, 0], [66, 1, 0], [68, 2, 0],
    [70, 0, 0], [72, 1, 0], [72, 2, 0], [74, 3, 0],
    [76, 1, 0], [78, 2, beatMs * 0.7],
    [80, 0, 0], [81, 2, 0], [82, 1, 0], [83, 3, 0],
    [84, 2, 0], [86, 0, 0], [88, 3, 0], [90, 1, 0], [92, 0, beatMs * 1.1],

    // Finale (bar 12..15)
    [96, 0, 0], [97, 1, 0], [98, 2, 0], [99, 3, 0],
    [100, 2, 0], [102, 1, 0], [104, 0, 0], [106, 3, 0],
    [108, 1, 0], [110, 2, 0], [112, 0, 0], [112, 3, 0],
    [114, 2, 0], [116, 1, 0], [118, 3, 0], [120, 0, beatMs * 1.2],
  ];

  // Add subtle opponent notes before player sections for optional opponent view
  for (const [step, lane, sustain] of pattern) {
    const strumTime = 1400 + step * stepMs;
    notes.push({
      id: id++,
      strumTime,
      lane,
      sustainLength: sustain,
      isPlayer: true,
    });
    if (step % 4 === 0) {
      notes.push({
        id: id++,
        strumTime,
        lane: ((lane + 2) % 4) as LaneIndex,
        sustainLength: 0,
        isPlayer: false,
      });
    }
  }

  notes.sort((a, b) => a.strumTime - b.strumTime || a.lane - b.lane);
  const last = notes[notes.length - 1];

  return {
    songName: 'Mono Pulse',
    bpm,
    speed: 2.35,
    needsVoices: false,
    notes,
    durationMs: last.strumTime + last.sustainLength + 1800,
  };
}

function buildHyperDemoChart(): ParsedChart {
  const bpm = 152;
  const beatMs = 60000 / bpm;
  const stepMs = beatMs / 2;
  const notes: ChartNote[] = [];
  let id = 1;

  const sequence: LaneIndex[] = [0, 2, 1, 3, 2, 0, 3, 1];
  for (let i = 0; i < 96; i++) {
    const strumTime = 1200 + i * stepMs;
    const lane = sequence[i % sequence.length];
    const isDrop = i >= 32 && i < 64;

    if (i < 4) {
      if (i % 2 === 0) {
        notes.push({ id: id++, strumTime, lane, sustainLength: 0, isPlayer: true });
      }
      continue;
    }

    if (i % 16 === 15) {
      notes.push({ id: id++, strumTime, lane, sustainLength: beatMs * 0.75, isPlayer: true });
      continue;
    }

    notes.push({ id: id++, strumTime, lane, sustainLength: 0, isPlayer: true });
    if (isDrop && i % 8 === 0) {
      notes.push({
        id: id++,
        strumTime,
        lane: ((lane + 3) % 4) as LaneIndex,
        sustainLength: 0,
        isPlayer: true,
      });
    }
  }

  notes.sort((a, b) => a.strumTime - b.strumTime || a.lane - b.lane);
  const last = notes[notes.length - 1];

  return {
    songName: 'Night Runner',
    bpm,
    speed: 2.9,
    needsVoices: false,
    notes,
    durationMs: last.strumTime + last.sustainLength + 1600,
  };
}

export function getDemoSongs(): SongEntry[] {
  const chill = buildChillDemoChart();
  const hyper = buildHyperDemoChart();
  return [
    {
      id: 'demo-mono-pulse',
      title: chill.songName,
      subtitle: 'Встроенный трек',
      bpm: chill.bpm,
      speed: chill.speed,
      needsVoices: false,
      isDemo: true,
      demoPattern: 'chill',
      chart: chill,
      addedAt: 1,
    },
    {
      id: 'demo-night-runner',
      title: hyper.songName,
      subtitle: 'Встроенный трек · Быстрый',
      bpm: hyper.bpm,
      speed: hyper.speed,
      needsVoices: false,
      isDemo: true,
      demoPattern: 'hyper',
      chart: hyper,
      addedAt: 2,
    },
  ];
}
