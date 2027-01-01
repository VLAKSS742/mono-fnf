import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  FolderUp,
  Maximize2,
  Minimize2,
  Music,
  Play,
  Settings,
  Trash2,
  Upload,
  User,
} from 'lucide-react';
import { RhythmAudioEngine } from './game/audio';
import { DEFAULT_CHARACTER_OVERRIDE, parseCharacterFiles } from './game/character';
import {
  MISS_WINDOW_MS,
  NOTE_HIT_EARLY_LIMIT_MS,
  applyJudgment,
  clampDt,
  createInitialStats,
  getDemoSongs,
  judgeTiming,
} from './game/engine';
import { scanModFiles, type VirtualModFile } from './game/modScanner';
import { MonoFnfRenderer, type ActiveNoteState } from './game/renderer';
import {
  clearBestScores,
  deleteCharacterFromDb,
  deleteCustomSongFromDb,
  deleteModFromDb,
  loadActiveCharacterId,
  loadActiveStageId,
  loadAllCharactersFromDb,
  loadAllModsFromDb,
  loadAllStagesFromDb,
  loadBestScores,
  loadCustomSongsFromDb,
  loadSettings,
  saveActiveCharacterId,
  saveActiveStageId,
  saveBestScore,
  saveCharacterToDb,
  saveCustomSongToDb,
  saveModBundleToDb,
  saveSettings,
  updateCharacterOverrideInDb,
} from './game/storage';
import type {
  CharacterEntry,
  CharacterTransformOverride,
  GameScreenState,
  GameSettings,
  GameplayStats,
  LaneIndex,
  ModEntry,
  RunSnapshot,
  SavedBestScore,
  SongEntry,
  StageEntry,
} from './game/types';
import { ImportSongModal } from './components/ImportSongModal';
import { ImportCharacterModal } from './components/ImportCharacterModal';
import { SettingsModal } from './components/SettingsModal';
import { TouchHitboxes } from './components/TouchHitboxes';
import { CharactersTab } from './components/CharactersTab';
import { ModsTab } from './components/ModsTab';
import { PauseModal, PlayingHud, ResultsModal } from './components/GameHud';

type MenuTab = 'tracks' | 'characters' | 'mods';

async function decodeBitmap(blob: Blob): Promise<ImageBitmap | HTMLImageElement> {
  if (typeof createImageBitmap === 'function') {
    try {
      return await createImageBitmap(blob);
    } catch {
      // Fallback to HTMLImageElement
    }
  }
  const url = URL.createObjectURL(blob);
  try {
    return await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Не удалось загрузить изображение.'));
      el.src = url;
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}

const KEY_TO_LANE: Record<string, LaneIndex> = {
  ArrowLeft: 0,
  ArrowDown: 1,
  ArrowUp: 2,
  ArrowRight: 3,
  KeyD: 0,
  KeyF: 1,
  KeyJ: 2,
  KeyK: 3,
  KeyA: 0,
  KeyS: 1,
  KeyW: 2,
};

export default function App() {
  const demoSongs = useMemo(() => getDemoSongs(), []);
  const [songs, setSongs] = useState<SongEntry[]>(demoSongs);
  const [characters, setCharacters] = useState<CharacterEntry[]>([]);
  const [stages, setStages] = useState<StageEntry[]>([]);
  const [mods, setMods] = useState<ModEntry[]>([]);

  const [selectedSongId, setSelectedSongId] = useState<string>(demoSongs[0].id);
  const [activeCharacterId, setActiveCharacterId] = useState<string | null>(() =>
    loadActiveCharacterId(),
  );
  const [activeStageId, setActiveStageId] = useState<string | null>(() =>
    loadActiveStageId(),
  );
  const [activeCharBitmap, setActiveCharBitmap] = useState<ImageBitmap | HTMLImageElement | null>(
    null,
  );

  const [menuTab, setMenuTab] = useState<MenuTab>('tracks');
  const [screen, setScreen] = useState<GameScreenState>('title');
  const [settings, setSettings] = useState<GameSettings>(() => loadSettings());
  const [bestScores, setBestScores] = useState<Record<string, SavedBestScore>>(() =>
    loadBestScores(),
  );
  const [hudStats, setHudStats] = useState<GameplayStats>(() => createInitialStats());
  const [snapshot, setSnapshot] = useState<RunSnapshot | null>(null);
  const [showImportModal, setShowImportModal] = useState(false);
  const [showCharacterModal, setShowCharacterModal] = useState(false);
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [loadingSong, setLoadingSong] = useState(false);
  const [importingMod, setImportingMod] = useState(false);
  const [modImportError, setModImportError] = useState<string | null>(null);
  const [modImportStatus, setModImportStatus] = useState<string | null>(null);
  const [fsNotice, setFsNotice] = useState<string | null>(null);

  const selectedSong = useMemo(
    () => songs.find((s) => s.id === selectedSongId) ?? songs[0],
    [songs, selectedSongId],
  );

  const activeCharacter = useMemo(
    () => characters.find((c) => c.id === activeCharacterId) ?? null,
    [characters, activeCharacterId],
  );

  // Isolated simulation & renderer refs (zero React reconciliation inside rAF)
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rendererRef = useRef<MonoFnfRenderer | null>(null);
  const audioRef = useRef<RhythmAudioEngine | null>(null);

  const screenRef = useRef<GameScreenState>('title');
  const menuTabRef = useRef<MenuTab>('tracks');
  const settingsRef = useRef<GameSettings>(settings);
  const activeSongRef = useRef<SongEntry>(selectedSong);
  const bestScoresRef = useRef(bestScores);

  const notesRef = useRef<ActiveNoteState[]>([]);
  const noteCursorRef = useRef<number>(0);
  const statsRef = useRef<GameplayStats>(createInitialStats());
  const heldLanesRef = useRef<boolean[]>([false, false, false, false]);
  const lastFrameMsRef = useRef<number>(0);
  const songEndingTriggeredRef = useRef(false);
  const autoStartHandledRef = useRef(false);
  const scoreElRef = useRef<HTMLDivElement>(null);
  const statsLineElRef = useRef<HTMLDivElement>(null);
  const fileModalOpenRef = useRef<boolean>(false);

  useEffect(() => {
    fileModalOpenRef.current = showImportModal || showCharacterModal || importingMod;
  }, [showImportModal, showCharacterModal, importingMod]);

  useEffect(() => {
    menuTabRef.current = menuTab;
  }, [menuTab]);

  useEffect(() => {
    settingsRef.current = settings;
    audioRef.current?.setMuted(settings.muted);
    audioRef.current?.setPlaybackRate(settings.playbackRate);
    saveSettings(settings);
  }, [settings]);

  useEffect(() => {
    bestScoresRef.current = bestScores;
  }, [bestScores]);

  useEffect(() => {
    activeSongRef.current = selectedSong;
  }, [selectedSong]);

  useEffect(() => {
    screenRef.current = screen;
    document.body.dataset.state = screen;
  }, [screen]);

  // Load saved custom songs, characters, stages & mods from IndexedDB v3
  useEffect(() => {
    let active = true;
    Promise.all([
      loadCustomSongsFromDb(),
      loadAllCharactersFromDb(),
      loadAllStagesFromDb(),
      loadAllModsFromDb(),
    ]).then(([savedSongs, savedChars, savedStages, savedMods]) => {
      if (!active) return;
      if (savedSongs.length > 0) {
        setSongs([...demoSongs, ...savedSongs]);
      }
      const parsedChars: CharacterEntry[] = [];
      for (const rec of savedChars) {
        try {
          const parsed = parseCharacterFiles(rec.jsonText, rec.xmlText, rec.name);
          parsedChars.push({
            id: rec.id,
            name: rec.name,
            parsed,
            jsonText: rec.jsonText,
            xmlText: rec.xmlText,
            pngBlob: rec.pngBlob,
            modId: rec.modId,
            modName: rec.modName,
            isEnemy: rec.isEnemy ?? parsed.isEnemy,
            override: rec.override ?? { ...DEFAULT_CHARACTER_OVERRIDE },
            addedAt: rec.addedAt,
          });
        } catch {
          // Skip broken character record cleanly
        }
      }
      setCharacters(parsedChars);
      setStages(savedStages);
      setMods(savedMods);
    });
    return () => {
      active = false;
    };
  }, [demoSongs]);

  // Decode and sync active character bitmap whenever selection changes
  useEffect(() => {
    saveActiveCharacterId(activeCharacterId);
    if (!activeCharacter) {
      setActiveCharBitmap(null);
      rendererRef.current?.setCharacter(null, null);
      return;
    }

    let alive = true;
    decodeBitmap(activeCharacter.pngBlob)
      .then((bmp) => {
        if (!alive) return;
        setActiveCharBitmap(bmp);
        rendererRef.current?.setCharacter(
          activeCharacter.parsed,
          bmp,
          activeCharacter.override,
        );
      })
      .catch(() => {
        if (!alive) return;
        setActiveCharBitmap(null);
      });
    return () => {
      alive = false;
    };
  }, [activeCharacterId, activeCharacter?.id, activeCharacter?.pngBlob]);

  // Sync manual character override live without re-decoding PNG
  useEffect(() => {
    if (activeCharacter) {
      rendererRef.current?.setCharacterOverride(activeCharacter.override);
    }
  }, [activeCharacter?.override]);

  // Decode and sync active stage background PNG into cached canvas
  useEffect(() => {
    saveActiveStageId(activeStageId);
    const st = stages.find((s) => s.id === activeStageId) ?? null;
    if (!st) {
      rendererRef.current?.setStageBackground(null);
      return;
    }

    let alive = true;
    decodeBitmap(st.imageBlob)
      .then((bmp) => {
        if (!alive) return;
        rendererRef.current?.setStageBackground(bmp);
      })
      .catch(() => {
        if (!alive) return;
        rendererRef.current?.setStageBackground(null);
      });
    return () => {
      alive = false;
    };
  }, [activeStageId, stages]);

  // Track Fullscreen state
  useEffect(() => {
    const onFsChange = () => {
      const doc = document as Document & { webkitFullscreenElement?: Element | null };
      setIsFullscreen(Boolean(document.fullscreenElement || doc.webkitFullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    document.addEventListener('webkitfullscreenchange', onFsChange);
    return () => {
      document.removeEventListener('fullscreenchange', onFsChange);
      document.removeEventListener('webkitfullscreenchange', onFsChange);
    };
  }, []);

  const toggleFullscreen = useCallback(async () => {
    audioRef.current?.unlock();
    audioRef.current?.playUiTick(false);
    setFsNotice(null);
    const doc = document as Document & {
      webkitFullscreenElement?: Element | null;
      webkitExitFullscreen?: () => Promise<void> | void;
    };
    const rootEl = document.documentElement as HTMLElement & {
      webkitRequestFullscreen?: () => Promise<void> | void;
    };

    try {
      if (document.fullscreenElement || doc.webkitFullscreenElement) {
        if (document.exitFullscreen) {
          await document.exitFullscreen();
        } else if (doc.webkitExitFullscreen) {
          await doc.webkitExitFullscreen();
        }
      } else if (rootEl.requestFullscreen) {
        await rootEl.requestFullscreen();
      } else if (rootEl.webkitRequestFullscreen) {
        await rootEl.webkitRequestFullscreen();
      } else {
        setFsNotice('Fullscreen недоступен в этом браузере');
      }
    } catch {
      setFsNotice('Fullscreen заблокирован окном предпросмотра');
    }
  }, []);

  const finishSong = useCallback((completed: boolean) => {
    if (songEndingTriggeredRef.current) return;
    songEndingTriggeredRef.current = true;
    audioRef.current?.stop();

    const song = activeSongRef.current;
    const finalStats = statsRef.current;
    const prevBest = bestScoresRef.current[song.id];
    const isNewBest = !prevBest || finalStats.score > prevBest.score;

    if (isNewBest && finalStats.totalJudged > 0) {
      const saved: SavedBestScore = {
        score: finalStats.score,
        accuracy: finalStats.accuracy,
        grade: finalStats.grade,
        clearFlag: finalStats.clearFlag,
      };
      saveBestScore(song.id, saved);
      setBestScores((prev) => ({ ...prev, [song.id]: saved }));
    }

    const snap: RunSnapshot = {
      songId: song.id,
      songTitle: song.title,
      completed,
      score: finalStats.score,
      bestScore: Math.max(prevBest?.score ?? 0, finalStats.score),
      isNewBest,
      maxCombo: finalStats.maxCombo,
      accuracy: finalStats.accuracy,
      grade: finalStats.grade,
      clearFlag: finalStats.clearFlag,
      counts: { ...finalStats.counts },
    };

    setSnapshot(snap);
    setScreen('gameover');
    screenRef.current = 'gameover';
    document.body.dataset.state = 'gameover';
  }, []);

  const commitStats = useCallback((next: GameplayStats, syncReactState = false) => {
    statsRef.current = next;
    if (scoreElRef.current) {
      scoreElRef.current.textContent = next.score.toLocaleString('ru-RU');
    }
    if (statsLineElRef.current) {
      const flagSuffix = next.totalJudged > 0 ? ` · ${next.clearFlag}` : '';
      statsLineElRef.current.textContent = `Счёт ${next.score} · Миссы ${next.counts.miss} · ${next.accuracy.toFixed(1)}% (${next.grade}${flagSuffix})`;
    }
    if (syncReactState) {
      setHudStats(next);
    }
  }, []);

  const handleLanePress = useCallback(
    (lane: LaneIndex) => {
      if (screenRef.current !== 'playing') return;
      heldLanesRef.current[lane] = true;
      // Play character animation immediately on EVERY tap, including empty taps
      rendererRef.current?.triggerCharacterLane(lane, activeSongRef.current.bpm);

      const audio = audioRef.current;
      if (!audio) return;
      const songTimeMs = audio.getTimeMs() - settingsRef.current.audioOffsetMs;
      const notes = notesRef.current;

      let bestIndex = -1;
      let bestAbs = Infinity;
      let bestSigned = 0;

      for (let i = noteCursorRef.current; i < notes.length; i++) {
        const state = notes[i];
        const n = state.note;
        const signed = songTimeMs - n.strumTime;
        if (signed < -NOTE_HIT_EARLY_LIMIT_MS) break;
        if (!n.isPlayer || state.judged || state.missed || n.lane !== lane) continue;
        const abs = Math.abs(signed);

        if (abs <= NOTE_HIT_EARLY_LIMIT_MS && abs < bestAbs) {
          bestAbs = abs;
          bestSigned = signed;
          bestIndex = i;
        }
      }

      if (bestIndex !== -1) {
        const target = notes[bestIndex];
        const kind = judgeTiming(bestAbs) ?? 'shit';
        target.judged = true;
        if (target.note.sustainLength > 0) {
          target.holding = true;
        }

        const nextStats = applyJudgment(statsRef.current, kind, bestSigned);
        commitStats(nextStats);
        rendererRef.current?.triggerNoteHit(lane, kind, nextStats.combo, bestSigned);
        audio.setVoicesVolume(1);
        if (settingsRef.current.hitSound) {
          audio.playHitSound(lane);
        }
      } else if (!settingsRef.current.ghostTapping) {
        const nextStats = applyJudgment(statsRef.current, 'miss', 0);
        commitStats(nextStats);
        rendererRef.current?.triggerNoteHit(lane, 'miss', 0, 0);
        audio.playMissSound();
      }
    },
    [commitStats],
  );

  const handleLaneRelease = useCallback((lane: LaneIndex) => {
    heldLanesRef.current[lane] = false;
    const notes = notesRef.current;
    for (let i = noteCursorRef.current; i < notes.length; i++) {
      const state = notes[i];
      if (state.holding && state.note.lane === lane) {
        state.holding = false;
        const audio = audioRef.current;
        const songTimeMs = audio ? audio.getTimeMs() - settingsRef.current.audioOffsetMs : 0;
        if (songTimeMs >= state.note.strumTime + state.note.sustainLength * 0.72) {
          state.holdCompleted = true;
        }
      }
    }
  }, []);

  const startSong = useCallback(
    async (songOverride?: SongEntry) => {
      const song = songOverride ?? activeSongRef.current;
      if (!song) return;

      activeSongRef.current = song;
      setSelectedSongId(song.id);
      setLoadingSong(true);
      setShowImportModal(false);
      setShowSettingsModal(false);
      setFsNotice(null);

      // Auto-select matching stage background from the song's mod if available and no stage chosen manually
      if (song.modId && !activeStageId) {
        const modStage =
          stages.find(
            (s) =>
              s.modId === song.modId &&
              song.stageName &&
              s.name.toLowerCase().includes(song.stageName.toLowerCase()),
          ) ?? stages.find((s) => s.modId === song.modId);
        if (modStage) {
          setActiveStageId(modStage.id);
        }
      }

      const audio = audioRef.current;
      audio?.unlock();
      audio?.setMuted(settingsRef.current.muted);
      audio?.setPlaybackRate(settingsRef.current.playbackRate);

      await audio?.loadSong(song);

      notesRef.current = song.chart.notes.map((n) => ({
        note: n,
        judged: false,
        missed: false,
        holding: false,
        holdCompleted: false,
      }));
      noteCursorRef.current = 0;
      heldLanesRef.current = [false, false, false, false];
      songEndingTriggeredRef.current = false;

      const freshStats = createInitialStats();
      commitStats(freshStats, true);
      setSnapshot(null);
      rendererRef.current?.resetEffects();

      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }

      setLoadingSong(false);
      setScreen('playing');
      screenRef.current = 'playing';
      document.body.dataset.state = 'playing';
      audio?.start(0);
    },
    [activeStageId, commitStats, stages],
  );

  const togglePause = useCallback(() => {
    const audio = audioRef.current;
    if (screenRef.current === 'playing') {
      audio?.pause();
      heldLanesRef.current = [false, false, false, false];
      setScreen('paused');
      screenRef.current = 'paused';
      document.body.dataset.state = 'paused';
    } else if (screenRef.current === 'paused') {
      audio?.unlock();
      audio?.resume();
      setScreen('playing');
      screenRef.current = 'playing';
      document.body.dataset.state = 'playing';
    }
  }, []);

  const exitToMenu = useCallback(() => {
    audioRef.current?.stop();
    heldLanesRef.current = [false, false, false, false];
    songEndingTriggeredRef.current = false;
    rendererRef.current?.resetEffects();
    setSnapshot(null);
    setScreen('title');
    screenRef.current = 'title';
    document.body.dataset.state = 'title';
  }, []);

  // Mount isolated Canvas 2D renderer, Audio Engine, and frame-rate-independent rAF loop ONCE
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const renderer = new MonoFnfRenderer(canvas);
    const audio = new RhythmAudioEngine();
    audio.setMuted(settingsRef.current.muted);
    rendererRef.current = renderer;
    audioRef.current = audio;

    const handleResize = () => {
      renderer.resize(
        window.innerWidth,
        window.innerHeight,
        settingsRef.current.performanceMode,
      );
    };
    window.addEventListener('resize', handleResize);
    handleResize();

    let rafId = 0;
    lastFrameMsRef.current = performance.now();

    const loop = (nowMs: number) => {
      rafId = window.requestAnimationFrame(loop);

      const rawDt = (nowMs - lastFrameMsRef.current) / 1000;
      lastFrameMsRef.current = nowMs;
      const dtSec = clampDt(rawDt, 0.05);

      const mode = screenRef.current;
      const curSettings = settingsRef.current;
      const song = activeSongRef.current;
      const effectiveSpeed =
        curSettings.scrollSpeedOverride > 0
          ? curSettings.scrollSpeedOverride
          : song.speed;

      let songTimeMs = 0;
      const durationMs = audio.getDurationMs();

      if (mode === 'playing' || mode === 'paused') {
        songTimeMs = audio.getTimeMs() - curSettings.audioOffsetMs;

        if (mode === 'playing') {
          const notes = notesRef.current;
          let statsChanged = false;
          let nextStats = statsRef.current;

          const pruneBeforeMs = songTimeMs - 2400;
          while (noteCursorRef.current < notes.length) {
            const head = notes[noteCursorRef.current];
            const tailEnd = head.note.strumTime + head.note.sustainLength;
            const done = head.note.isPlayer
              ? (head.judged || head.missed) && !head.holding && tailEnd < pruneBeforeMs
              : head.note.strumTime < pruneBeforeMs;
            if (!done) break;
            noteCursorRef.current += 1;
          }

          const scanEndMs = songTimeMs + 40;
          for (let i = noteCursorRef.current; i < notes.length; i++) {
            const state = notes[i];
            const n = state.note;
            if (n.strumTime > scanEndMs) break;

            if (!n.isPlayer) {
              if (!state.judged && songTimeMs >= n.strumTime) {
                state.judged = true;
              }
              continue;
            }

            if (state.holding && n.sustainLength > 0) {
              if (!heldLanesRef.current[n.lane]) {
                state.holding = false;
              } else if (songTimeMs >= n.strumTime + n.sustainLength) {
                state.holding = false;
                state.holdCompleted = true;
              }
            }

            if (!state.judged && !state.missed && songTimeMs - n.strumTime > MISS_WINDOW_MS) {
              state.missed = true;
              nextStats = applyJudgment(nextStats, 'miss', 0);
              statsChanged = true;
              renderer.triggerNoteHit(n.lane, 'miss', 0, 0);
              audio.setVoicesVolume(0.2);
              audio.playMissSound();
            }
          }

          if (statsChanged) {
            commitStats(nextStats, false);
          }

          if (durationMs > 0 && songTimeMs >= durationMs) {
            finishSong(true);
          }
        }
      }

      if (fileModalOpenRef.current) {
        return;
      }

      renderer.render({
        mode: mode === 'title' ? 'title' : 'playing',
        songTimeMs,
        durationMs,
        bpm: song.bpm,
        scrollSpeed: effectiveSpeed,
        settings: curSettings,
        stats: statsRef.current,
        notes: notesRef.current,
        activeStartIdx: noteCursorRef.current,
        heldLanes: heldLanesRef.current,
        dtSec,
        wallTimeSec: nowMs / 1000,
        showTitleCircles: menuTabRef.current === 'tracks',
      });
    };

    rafId = window.requestAnimationFrame(loop);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', handleResize);
      audio.dispose();
    };
  }, [commitStats, finishSong]);

  // Unified keyboard listener & blur safety
  useEffect(() => {
    const clearHeld = () => {
      heldLanesRef.current = [false, false, false, false];
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
        return;
      }

      if (e.code === 'KeyM' && !e.repeat) {
        setSettings((prev) => ({ ...prev, muted: !prev.muted }));
        return;
      }

      if (
        e.code === 'KeyF' &&
        screenRef.current === 'title' &&
        !showImportModal &&
        !showCharacterModal &&
        !showSettingsModal &&
        !e.repeat
      ) {
        void toggleFullscreen();
        return;
      }

      if (e.code === 'Escape' || e.code === 'KeyP') {
        if (showImportModal || showCharacterModal) {
          return;
        }
        if (showSettingsModal) {
          setShowSettingsModal(false);
          return;
        }
        if ((screenRef.current === 'playing' || screenRef.current === 'paused') && !e.repeat) {
          e.preventDefault();
          togglePause();
        }
        return;
      }

      if (
        screenRef.current === 'title' &&
        menuTabRef.current === 'tracks' &&
        !showImportModal &&
        !showCharacterModal &&
        !showSettingsModal
      ) {
        if ((e.code === 'Enter' || e.code === 'Space') && !e.repeat) {
          e.preventDefault();
          void startSong();
        }
        return;
      }

      if (screenRef.current === 'paused' && e.code === 'KeyR' && !e.repeat) {
        void startSong();
        return;
      }

      if (
        screenRef.current === 'gameover' &&
        (e.code === 'Enter' || e.code === 'Space' || e.code === 'KeyR') &&
        !e.repeat
      ) {
        e.preventDefault();
        void startSong();
        return;
      }

      if (screenRef.current === 'playing') {
        const lane = KEY_TO_LANE[e.code];
        if (lane !== undefined) {
          e.preventDefault();
          if (!e.repeat) {
            handleLanePress(lane);
          }
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      const lane = KEY_TO_LANE[e.code];
      if (lane !== undefined) {
        handleLaneRelease(lane);
      }
    };

    const onVisibility = () => {
      if (document.hidden) clearHeld();
    };

    window.addEventListener('keydown', onKeyDown, { passive: false });
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', clearHeld);
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', clearHeld);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [
    handleLanePress,
    handleLaneRelease,
    showCharacterModal,
    showImportModal,
    showSettingsModal,
    startSong,
    toggleFullscreen,
    togglePause,
  ]);

  // Support ?autostart=1
  useEffect(() => {
    if (autoStartHandledRef.current) return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') {
      autoStartHandledRef.current = true;
      void startSong(demoSongs[0]);
    }
  }, [demoSongs, startSong]);

  const handleImportSong = async (song: SongEntry) => {
    await saveCustomSongToDb(song);
    setSongs((prev) => [...prev, song]);
    setSelectedSongId(song.id);
  };

  const handleImportCharacter = async (entry: CharacterEntry) => {
    await saveCharacterToDb({
      id: entry.id,
      name: entry.name,
      jsonText: entry.jsonText,
      xmlText: entry.xmlText,
      pngBlob: entry.pngBlob,
      isEnemy: entry.isEnemy,
      override: entry.override,
      addedAt: entry.addedAt,
    });
    setCharacters((prev) => [entry, ...prev]);
    setActiveCharacterId(entry.id);
    setMenuTab('characters');
  };

  const handleUpdateCharacterOverride = (id: string, nextOverride: CharacterTransformOverride) => {
    setCharacters((prev) =>
      prev.map((c) => (c.id === id ? { ...c, override: nextOverride } : c)),
    );
    void updateCharacterOverrideInDb(id, nextOverride);
  };

  const handleDeleteCharacter = async (id: string) => {
    await deleteCharacterFromDb(id);
    setCharacters((prev) => prev.filter((c) => c.id !== id));
    if (activeCharacterId === id) {
      setActiveCharacterId(null);
    }
  };

  const handleImportModFiles = async (fileList: FileList) => {
    setImportingMod(true);
    setModImportError(null);
    setModImportStatus(null);
    try {
      const files: VirtualModFile[] = Array.from(fileList).map((file) => {
        const rel =
          (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name;
        return {
          path: rel,
          name: file.name,
          readText: () => file.text(),
          getBlob: () => file,
        };
      });

      const result = await scanModFiles(files);
      await saveModBundleToDb({
        mod: result.mod,
        songs: result.songs,
        characters: result.characters.map((c) => ({
          id: c.id,
          name: c.name,
          jsonText: c.jsonText,
          xmlText: c.xmlText,
          pngBlob: c.pngBlob,
          modId: c.modId,
          modName: c.modName,
          isEnemy: c.isEnemy,
          override: c.override,
          addedAt: c.addedAt,
        })),
        stages: result.stages,
      });

      setMods((prev) => [result.mod, ...prev]);
      if (result.songs.length > 0) {
        setSongs((prev) => [...prev, ...result.songs]);
        setSelectedSongId(result.songs[0].id);
      }
      if (result.characters.length > 0) {
        setCharacters((prev) => [...result.characters, ...prev]);
        if (!activeCharacterId) {
          setActiveCharacterId(result.characters[0].id);
        }
      }
      if (result.stages.length > 0) {
        setStages((prev) => [...result.stages, ...prev]);
        if (!activeStageId) {
          setActiveStageId(result.stages[0].id);
        }
      }

      const shaderNote =
        result.mod.optimizedShadersCount > 0
          ? ` · облегчено шейдеров: ${result.mod.optimizedShadersCount}`
          : '';
      setModImportStatus(
        `Мод «${result.mod.name}» добавлен: ${result.mod.songCount} трек., ${result.mod.characterCount} перс., ${result.mod.stageCount} фон.${shaderNote}`,
      );
    } catch (err) {
      setModImportError(err instanceof Error ? err.message : 'Ошибка импорта мода.');
    } finally {
      setImportingMod(false);
    }
  };

  const handleDeleteMod = async (modId: string) => {
    await deleteModFromDb(modId);
    setMods((prev) => prev.filter((m) => m.id !== modId));
    setSongs((prev) => {
      const next = prev.filter((s) => s.modId !== modId);
      if (!next.some((s) => s.id === selectedSongId) && next.length > 0) {
        setSelectedSongId(next[0].id);
      }
      return next;
    });
    setCharacters((prev) => {
      const next = prev.filter((c) => c.modId !== modId);
      if (activeCharacterId && !next.some((c) => c.id === activeCharacterId)) {
        setActiveCharacterId(null);
      }
      return next;
    });
    setStages((prev) => {
      const next = prev.filter((st) => st.modId !== modId);
      if (activeStageId && !next.some((st) => st.id === activeStageId)) {
        setActiveStageId(null);
      }
      return next;
    });
  };

  const handleDeleteSong = async (id: string) => {
    audioRef.current?.playUiTick(false);
    await deleteCustomSongFromDb(id);
    setSongs((prev) => {
      const next = prev.filter((s) => s.id !== id);
      if (selectedSongId === id && next.length > 0) {
        setSelectedSongId(next[0].id);
      }
      return next;
    });
  };

  const handleResetScores = () => {
    clearBestScores();
    setBestScores({});
  };

  const handleUiClick = (strong = false) => {
    audioRef.current?.unlock();
    audioRef.current?.playUiTick(strong);
  };

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-black text-white">
      <canvas
        ref={canvasRef}
        data-testid="game-canvas"
        className="fixed inset-0 h-full w-full block"
      />

      {screen === 'title' && (
        <main className="relative z-10 flex h-full w-full flex-col justify-between px-5 py-3.5 sm:px-8 sm:py-5">
          {/* Top bar: 3 sharp tabs + Fullscreen */}
          <div className="w-full max-w-5xl mx-auto flex items-center justify-between gap-3">
            <nav
              aria-label="Разделы"
              className="flex items-center gap-1 rounded-full border border-white/15 bg-black/85 p-1"
            >
              {(
                [
                  ['tracks', 'Треки', Music],
                  ['characters', 'Персонажи', User],
                  ['mods', 'Моды', FolderUp],
                ] as const
              ).map(([tabId, label, Icon]) => {
                const active = menuTab === tabId;
                return (
                  <button
                    key={tabId}
                    type="button"
                    onClick={() => {
                      handleUiClick(false);
                      setMenuTab(tabId);
                    }}
                    className={`ui-press flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-bold whitespace-nowrap transition-colors ${
                      active ? 'bg-white text-black' : 'text-white/70 hover:text-white'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    {label}
                  </button>
                );
              })}
            </nav>

            <div className="flex items-center gap-2">
              <button
                type="button"
                aria-label="Настройки"
                onClick={() => {
                  handleUiClick(false);
                  setShowImportModal(false);
                  setShowCharacterModal(false);
                  setShowSettingsModal(true);
                }}
                className="ui-press h-[38px] w-[38px] flex items-center justify-center rounded-full border border-white/25 bg-black/85 text-white hover:border-white"
              >
                <Settings className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => void toggleFullscreen()}
                aria-label={isFullscreen ? 'Выйти из полного экрана' : 'Полный экран'}
                className="ui-press min-h-[38px] flex items-center gap-1.5 rounded-full border border-white/25 bg-black/85 px-3.5 py-1.5 text-xs font-semibold text-white hover:border-white whitespace-nowrap"
              >
                {isFullscreen ? (
                  <>
                    <Minimize2 className="h-3.5 w-3.5" />
                    Выход
                  </>
                ) : (
                  <>
                    <Maximize2 className="h-3.5 w-3.5" />
                    Fullscreen
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Active tab content */}
          <div className="my-auto w-full py-2">
            {menuTab === 'tracks' && (
              <div className="w-full max-w-5xl mx-auto grid grid-cols-1 md:grid-cols-2 items-center gap-6 md:gap-12">
                {/* Left: MONO FNF wordmark anchored cleanly beneath the 4 hollow white circles */}
                <div className="flex flex-col items-center text-center pt-14 sm:pt-18 md:pt-24">
                  <svg
                    viewBox="0 0 320 68"
                    className="w-[215px] sm:w-[265px] h-auto select-none"
                    role="img"
                    aria-label="Mono FNF"
                  >
                    <circle cx="34" cy="34" r="19" fill="none" stroke="#FFFFFF" strokeWidth="4.5" />
                    <text
                      x="72"
                      y="46"
                      fill="#FFFFFF"
                      fontFamily="Outfit, system-ui, sans-serif"
                      fontWeight="800"
                      fontSize="38"
                      letterSpacing="-1"
                    >
                      MONO FNF
                    </text>
                  </svg>
                  {activeCharacter && (
                    <div className="mt-2 text-xs text-white/55">
                      Персонаж: <span className="text-white font-semibold">{activeCharacter.name}</span>
                    </div>
                  )}
                  {fsNotice && <div className="mt-1.5 text-xs text-white/60">{fsNotice}</div>}
                </div>

                {/* Right: Track list + Play & Track Import */}
                <div className="w-full max-w-md mx-auto flex flex-col gap-3">
                  <div className="w-full max-h-[42vh] md:max-h-[250px] overflow-y-auto mono-scroll space-y-1.5 pr-1">
                    {songs.map((song) => {
                      const isSelected = song.id === selectedSong.id;
                      const best = bestScores[song.id];
                      return (
                        <div
                          key={song.id}
                          className={`flex items-center gap-2 rounded-xl border transition-colors ${
                            isSelected
                              ? 'border-white bg-white text-black'
                              : 'border-white/15 bg-black/85 text-white hover:border-white/40'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              handleUiClick(false);
                              setSelectedSongId(song.id);
                            }}
                            className="ui-press-soft flex-1 min-w-0 flex items-center justify-between gap-3 px-4 py-2.5 text-left"
                          >
                            <div className="min-w-0">
                              <div className="text-sm font-bold truncate">{song.title}</div>
                              <div
                                className={`text-[11px] font-mono tabular-nums truncate ${
                                  isSelected ? 'text-black/65' : 'text-white/50'
                                }`}
                              >
                                {Math.round(song.bpm)} BPM ·{' '}
                                {song.modName
                                  ? song.modName
                                  : song.needsVoices
                                    ? 'Inst + Voices'
                                    : 'Один трек'}
                              </div>
                            </div>
                            {best && (
                              <div
                                className={`text-right shrink-0 font-mono tabular-nums ${
                                  isSelected ? 'text-black/80' : 'text-white/70'
                                }`}
                              >
                                <div className="text-xs font-bold">{best.grade}</div>
                                <div className="text-[10px]">{best.score}</div>
                              </div>
                            )}
                          </button>
                          {!song.isDemo && (
                            <button
                              type="button"
                              aria-label={`Удалить ${song.title}`}
                              onClick={() => void handleDeleteSong(song.id)}
                              className={`ui-press mr-2 flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${
                                isSelected
                                  ? 'text-black/60 hover:bg-black/10 hover:text-black'
                                  : 'text-white/45 hover:bg-white/10 hover:text-white'
                              }`}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  <div className="flex items-center gap-2 w-full">
                    <button
                      type="button"
                      data-start="true"
                      disabled={loadingSong}
                      onClick={() => {
                        handleUiClick(true);
                        void startSong();
                      }}
                      className="ui-press min-h-[48px] flex-1 flex items-center justify-center gap-2 rounded-full bg-white px-5 py-2.5 text-sm sm:text-base font-extrabold text-black hover:bg-white/90 disabled:opacity-60 whitespace-nowrap"
                    >
                      <Play className="h-4 w-4 fill-current" />
                      {loadingSong ? 'Загрузка...' : 'Играть'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        handleUiClick(false);
                        setShowSettingsModal(false);
                        setShowCharacterModal(false);
                        setShowImportModal(true);
                      }}
                      className="ui-press min-h-[48px] flex items-center justify-center gap-1.5 rounded-full border border-white/25 bg-black/85 px-4 py-2.5 text-sm font-semibold text-white hover:border-white whitespace-nowrap"
                    >
                      <Upload className="h-4 w-4" />
                      Трек
                    </button>
                  </div>
                </div>
              </div>
            )}

            {menuTab === 'characters' && (
              <CharactersTab
                characters={characters}
                activeCharacterId={activeCharacterId}
                autoFlipEnemy={settings.autoFlipEnemy}
                characterYPercent={settings.characterYPercent}
                characterScale={settings.characterScale}
                activeBitmap={activeCharBitmap}
                onSelectCharacter={setActiveCharacterId}
                onUpdateOverride={handleUpdateCharacterOverride}
                onDeleteCharacter={(id) => void handleDeleteCharacter(id)}
                onOpenImportCharacter={() => {
                  setShowSettingsModal(false);
                  setShowImportModal(false);
                  setShowCharacterModal(true);
                }}
                onUiClick={handleUiClick}
              />
            )}

            {menuTab === 'mods' && (
              <ModsTab
                mods={mods}
                stages={stages}
                activeStageId={activeStageId}
                importing={importingMod}
                importError={modImportError}
                importStatus={modImportStatus}
                onImportModFiles={(fl) => void handleImportModFiles(fl)}
                onSelectStage={setActiveStageId}
                onDeleteMod={(id) => void handleDeleteMod(id)}
                onUiClick={handleUiClick}
              />
            )}
          </div>

          <p className="text-[11px] font-mono text-white/40 text-center whitespace-nowrap">
            DFJK / ← ↓ ↑ → · Тач-хитбоксы · Esc Пауза
          </p>
        </main>
      )}

      {screen === 'playing' && (
        <>
          <TouchHitboxes
            styleMode={settings.hitboxStyle}
            layout={settings.hitboxLayout}
            onLanePress={handleLanePress}
            onLaneRelease={handleLaneRelease}
          />
          <PlayingHud
            songTitle={selectedSong.title}
            stats={hudStats}
            scoreElRef={scoreElRef}
            statsLineElRef={statsLineElRef}
            downscroll={settings.downscroll}
            muted={settings.muted}
            isFullscreen={isFullscreen}
            onToggleMute={() => setSettings((prev) => ({ ...prev, muted: !prev.muted }))}
            onToggleFullscreen={() => void toggleFullscreen()}
            onPause={togglePause}
          />
        </>
      )}

      {screen === 'paused' && (
        <PauseModal
          songTitle={selectedSong.title}
          isFullscreen={isFullscreen}
          onResume={() => {
            handleUiClick(true);
            togglePause();
          }}
          onRestart={() => {
            handleUiClick(true);
            void startSong();
          }}
          onToggleFullscreen={() => void toggleFullscreen()}
          onExitToMenu={() => {
            handleUiClick(false);
            exitToMenu();
          }}
        />
      )}

      {screen === 'gameover' && snapshot && (
        <ResultsModal
          snapshot={snapshot}
          onRetry={() => {
            handleUiClick(true);
            void startSong();
          }}
          onExitToMenu={() => {
            handleUiClick(false);
            exitToMenu();
          }}
        />
      )}

      {showImportModal && (
        <ImportSongModal
          onClose={() => setShowImportModal(false)}
          onImport={handleImportSong}
          onUiClick={handleUiClick}
        />
      )}

      {showCharacterModal && (
        <ImportCharacterModal
          activeCharacterName={activeCharacter?.name ?? null}
          onClose={() => setShowCharacterModal(false)}
          onImport={handleImportCharacter}
          onClear={async () => {
            if (activeCharacterId) {
              await handleDeleteCharacter(activeCharacterId);
            }
          }}
          onUiClick={handleUiClick}
        />
      )}

      {showSettingsModal && (
        <SettingsModal
          settings={settings}
          onChange={setSettings}
          onResetScores={handleResetScores}
          onClose={() => setShowSettingsModal(false)}
          onUiClick={handleUiClick}
        />
      )}
    </div>
  );
}
