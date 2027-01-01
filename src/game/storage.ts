import { DEFAULT_CHARACTER_OVERRIDE } from './character';
import { DEFAULT_SETTINGS } from './engine';
import type {
  CharacterTransformOverride,
  GameSettings,
  ModEntry,
  ParsedChart,
  SavedBestScore,
  SongEntry,
  StageEntry,
} from './types';

const SETTINGS_KEY = 'mono_fnf_settings_v1';
const SCORES_KEY = 'mono_fnf_scores_v1';
const ACTIVE_CHAR_KEY = 'mono_fnf_active_char_id_v1';
const ACTIVE_STAGE_KEY = 'mono_fnf_active_stage_id_v1';

const IDB_NAME = 'mono_fnf_songs_db';
const IDB_VERSION = 3;
const IDB_STORE_SONGS = 'songs';
const IDB_STORE_CHARS = 'characters';
const IDB_STORE_STAGES = 'stages';
const IDB_STORE_MODS = 'mods';

export function loadSettings(): GameSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<GameSettings>;
    return {
      ...DEFAULT_SETTINGS,
      ...parsed,
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(settings: GameSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadActiveCharacterId(): string | null {
  try {
    return localStorage.getItem(ACTIVE_CHAR_KEY);
  } catch {
    return null;
  }
}

export function saveActiveCharacterId(id: string | null): void {
  try {
    if (id) localStorage.setItem(ACTIVE_CHAR_KEY, id);
    else localStorage.removeItem(ACTIVE_CHAR_KEY);
  } catch {
    // Ignore
  }
}

export function loadActiveStageId(): string | null {
  try {
    return localStorage.getItem(ACTIVE_STAGE_KEY);
  } catch {
    return null;
  }
}

export function saveActiveStageId(id: string | null): void {
  try {
    if (id) localStorage.setItem(ACTIVE_STAGE_KEY, id);
    else localStorage.removeItem(ACTIVE_STAGE_KEY);
  } catch {
    // Ignore
  }
}

export function loadBestScores(): Record<string, SavedBestScore> {
  try {
    const raw = localStorage.getItem(SCORES_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, SavedBestScore>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function saveBestScore(songId: string, entry: SavedBestScore): void {
  try {
    const all = loadBestScores();
    all[songId] = entry;
    localStorage.setItem(SCORES_KEY, JSON.stringify(all));
  } catch {
    // Ignore storage quota errors
  }
}

export function clearBestScores(): void {
  try {
    localStorage.removeItem(SCORES_KEY);
  } catch {
    // Ignore
  }
}

interface StoredSongRecord {
  id: string;
  title: string;
  subtitle: string;
  bpm: number;
  speed: number;
  needsVoices: boolean;
  chart: ParsedChart;
  instBlob: Blob;
  voicesBlob: Blob | null;
  modId?: string;
  modName?: string;
  stageName?: string;
  addedAt: number;
}

export interface StoredCharacterRecord {
  id: string;
  name: string;
  jsonText: string;
  xmlText: string;
  pngBlob: Blob;
  modId?: string;
  modName?: string;
  isEnemy?: boolean;
  override?: CharacterTransformOverride;
  addedAt: number;
}

export interface StoredStageRecord {
  id: string;
  name: string;
  modId?: string;
  modName?: string;
  imageBlob: Blob;
  addedAt: number;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const request = indexedDB.open(IDB_NAME, IDB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(IDB_STORE_SONGS)) {
        db.createObjectStore(IDB_STORE_SONGS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(IDB_STORE_CHARS)) {
        db.createObjectStore(IDB_STORE_CHARS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(IDB_STORE_STAGES)) {
        db.createObjectStore(IDB_STORE_STAGES, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(IDB_STORE_MODS)) {
        db.createObjectStore(IDB_STORE_MODS, { keyPath: 'id' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('IndexedDB error'));
  });
}

function reqToPromise<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

// --- Songs ---
export async function loadCustomSongsFromDb(): Promise<SongEntry[]> {
  try {
    const db = await openDb();
    const tx = db.transaction(IDB_STORE_SONGS, 'readonly');
    const records = ((await reqToPromise(tx.objectStore(IDB_STORE_SONGS).getAll())) as StoredSongRecord[]) || [];
    return records
      .sort((a, b) => b.addedAt - a.addedAt)
      .map((r) => ({
        id: r.id,
        title: r.title,
        subtitle: r.subtitle,
        bpm: r.bpm,
        speed: r.speed,
        needsVoices: r.needsVoices,
        isDemo: false,
        chart: r.chart,
        instBlob: r.instBlob,
        voicesBlob: r.voicesBlob,
        modId: r.modId,
        modName: r.modName,
        stageName: r.stageName,
        addedAt: r.addedAt,
      }));
  } catch {
    return [];
  }
}

export async function saveCustomSongToDb(song: SongEntry): Promise<void> {
  if (!song.instBlob) return;
  try {
    const db = await openDb();
    const tx = db.transaction(IDB_STORE_SONGS, 'readwrite');
    const record: StoredSongRecord = {
      id: song.id,
      title: song.title,
      subtitle: song.subtitle,
      bpm: song.bpm,
      speed: song.speed,
      needsVoices: song.needsVoices,
      chart: song.chart,
      instBlob: song.instBlob,
      voicesBlob: song.voicesBlob ?? null,
      modId: song.modId,
      modName: song.modName,
      stageName: song.stageName,
      addedAt: song.addedAt,
    };
    await reqToPromise(tx.objectStore(IDB_STORE_SONGS).put(record));
  } catch {
    // Non-fatal
  }
}

export async function deleteCustomSongFromDb(id: string): Promise<void> {
  try {
    const db = await openDb();
    const tx = db.transaction(IDB_STORE_SONGS, 'readwrite');
    await reqToPromise(tx.objectStore(IDB_STORE_SONGS).delete(id));
  } catch {
    // Ignore
  }
}

// --- Characters (multiple, from mods + manual imports) ---
export async function loadAllCharactersFromDb(): Promise<StoredCharacterRecord[]> {
  try {
    const db = await openDb();
    const tx = db.transaction(IDB_STORE_CHARS, 'readonly');
    const records = ((await reqToPromise(tx.objectStore(IDB_STORE_CHARS).getAll())) as StoredCharacterRecord[]) || [];
    return records
      .sort((a, b) => b.addedAt - a.addedAt)
      .map((r) => ({
        ...r,
        override: r.override ? { ...DEFAULT_CHARACTER_OVERRIDE, ...r.override } : { ...DEFAULT_CHARACTER_OVERRIDE },
      }));
  } catch {
    return [];
  }
}

export async function saveCharacterToDb(record: StoredCharacterRecord): Promise<void> {
  try {
    const db = await openDb();
    const tx = db.transaction(IDB_STORE_CHARS, 'readwrite');
    await reqToPromise(tx.objectStore(IDB_STORE_CHARS).put(record));
  } catch {
    // Non-fatal
  }
}

export async function updateCharacterOverrideInDb(
  id: string,
  override: CharacterTransformOverride,
): Promise<void> {
  try {
    const db = await openDb();
    const tx = db.transaction(IDB_STORE_CHARS, 'readwrite');
    const store = tx.objectStore(IDB_STORE_CHARS);
    const existing = (await reqToPromise(store.get(id))) as StoredCharacterRecord | undefined;
    if (!existing) return;
    existing.override = override;
    await reqToPromise(store.put(existing));
  } catch {
    // Ignore
  }
}

export async function deleteCharacterFromDb(id: string): Promise<void> {
  try {
    const db = await openDb();
    const tx = db.transaction(IDB_STORE_CHARS, 'readwrite');
    await reqToPromise(tx.objectStore(IDB_STORE_CHARS).delete(id));
  } catch {
    // Ignore
  }
}

// --- Stages / Backgrounds ---
export async function loadAllStagesFromDb(): Promise<StageEntry[]> {
  try {
    const db = await openDb();
    const tx = db.transaction(IDB_STORE_STAGES, 'readonly');
    const records = ((await reqToPromise(tx.objectStore(IDB_STORE_STAGES).getAll())) as StoredStageRecord[]) || [];
    return records.sort((a, b) => b.addedAt - a.addedAt);
  } catch {
    return [];
  }
}

export async function saveStageToDb(stage: StageEntry): Promise<void> {
  try {
    const db = await openDb();
    const tx = db.transaction(IDB_STORE_STAGES, 'readwrite');
    await reqToPromise(tx.objectStore(IDB_STORE_STAGES).put(stage));
  } catch {
    // Non-fatal
  }
}

// --- Mods ---
export async function loadAllModsFromDb(): Promise<ModEntry[]> {
  try {
    const db = await openDb();
    const tx = db.transaction(IDB_STORE_MODS, 'readonly');
    const records = ((await reqToPromise(tx.objectStore(IDB_STORE_MODS).getAll())) as ModEntry[]) || [];
    return records.sort((a, b) => b.addedAt - a.addedAt);
  } catch {
    return [];
  }
}

export async function saveModBundleToDb(bundle: {
  mod: ModEntry;
  songs: SongEntry[];
  characters: StoredCharacterRecord[];
  stages: StageEntry[];
}): Promise<void> {
  try {
    const db = await openDb();
    const tx = db.transaction(
      [IDB_STORE_MODS, IDB_STORE_SONGS, IDB_STORE_CHARS, IDB_STORE_STAGES],
      'readwrite',
    );
    tx.objectStore(IDB_STORE_MODS).put(bundle.mod);
    const songsStore = tx.objectStore(IDB_STORE_SONGS);
    for (const s of bundle.songs) {
      if (!s.instBlob) continue;
      songsStore.put({
        id: s.id,
        title: s.title,
        subtitle: s.subtitle,
        bpm: s.bpm,
        speed: s.speed,
        needsVoices: s.needsVoices,
        chart: s.chart,
        instBlob: s.instBlob,
        voicesBlob: s.voicesBlob ?? null,
        modId: s.modId,
        modName: s.modName,
        stageName: s.stageName,
        addedAt: s.addedAt,
      });
    }
    const charsStore = tx.objectStore(IDB_STORE_CHARS);
    for (const c of bundle.characters) {
      charsStore.put(c);
    }
    const stagesStore = tx.objectStore(IDB_STORE_STAGES);
    for (const st of bundle.stages) {
      stagesStore.put(st);
    }
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Non-fatal
  }
}

export async function deleteModFromDb(modId: string): Promise<void> {
  try {
    const db = await openDb();
    const tx = db.transaction(
      [IDB_STORE_MODS, IDB_STORE_SONGS, IDB_STORE_CHARS, IDB_STORE_STAGES],
      'readwrite',
    );
    tx.objectStore(IDB_STORE_MODS).delete(modId);

    for (const storeName of [IDB_STORE_SONGS, IDB_STORE_CHARS, IDB_STORE_STAGES]) {
      const store = tx.objectStore(storeName);
      const all = (await reqToPromise(store.getAll())) as Array<{ id: string; modId?: string }>;
      for (const item of all) {
        if (item.modId === modId) {
          store.delete(item.id);
        }
      }
    }
  } catch {
    // Ignore
  }
}
