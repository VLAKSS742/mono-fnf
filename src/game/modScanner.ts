import { DEFAULT_CHARACTER_OVERRIDE, parseCharacterFiles } from './character';
import { parseFnfChart } from './engine';
import type { CharacterEntry, ModEntry, SongEntry, StageEntry } from './types';

export interface VirtualModFile {
  path: string; // webkitRelativePath or filename
  name: string;
  readText: () => Promise<string>;
  getBlob: () => Blob;
}

export interface ScannedModResult {
  mod: ModEntry;
  songs: SongEntry[];
  characters: CharacterEntry[];
  stages: StageEntry[];
}

export function normalizeRelPath(raw: string): string {
  return raw.replace(/\\/g, '/').replace(/^\.?\//, '').replace(/\/+/g, '/').trim();
}

function stripExt(fileName: string): string {
  return fileName.replace(/\.[^.]+$/, '');
}

function baseName(path: string): string {
  const norm = normalizeRelPath(path);
  const idx = norm.lastIndexOf('/');
  return idx >= 0 ? norm.slice(idx + 1) : norm;
}

function detectModName(paths: string[]): string {
  for (const p of paths) {
    const parts = normalizeRelPath(p).split('/');
    if (parts.length >= 2 && parts[0]) {
      return parts[0];
    }
  }
  return `Мод ${new Date().toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}`;
}

function stripRootFolder(path: string, modRoot: string): string {
  const norm = normalizeRelPath(path);
  const prefix = `${modRoot}/`;
  if (norm.toLowerCase().startsWith(prefix.toLowerCase())) {
    return norm.slice(prefix.length);
  }
  return norm;
}

function isAudioFile(name: string): boolean {
  return /\.(ogg|mp3|wav|m4a|flac|webm)$/i.test(name);
}

function isImageFile(name: string): boolean {
  return /\.(png|jpg|jpeg|webp)$/i.test(name);
}

function isShaderFile(path: string): boolean {
  return /\.(frag|vert|glsl|hlsl)$/i.test(path) || /(^|\/)shaders?\//i.test(path);
}

const LUA_SHADER_PATTERN = /\b(initLuaShader|setSpriteShader|setShaderFloat|setShaderInt|addChromaticAbberationEffect|addBloomEffect|addVCREffect|addScanlineEffect|addGlitchEffect|setCameraShader|createRuntimeShader)\b/i;

/**
 * Pure Psych Engine mod folder scanner.
 * Extracts:
 * - Songs (songs/<slug>/Inst.* + optional Voices.*, paired with data/<slug>/<chart>.json)
 * - Characters (characters/*.json paired with images/<image>.xml & images/<image>.png)
 * - Stage backgrounds (stages/*.json images or loose stage/background PNGs in images/)
 * - Desktop shader files & Lua shader calls (stripped & optimized automatically for mobile!)
 */
export async function scanModFiles(
  inputFiles: VirtualModFile[],
  explicitModName?: string,
): Promise<ScannedModResult> {
  if (inputFiles.length === 0) {
    throw new Error('В выбранной папке нет файлов.');
  }

  const allNormPaths = inputFiles.map((f) => normalizeRelPath(f.path || f.name));
  const firstParts = new Set(
    allNormPaths
      .map((p) => p.split('/'))
      .filter((parts) => parts.length >= 2)
      .map((parts) => parts[0]),
  );
  const sharedRoot = firstParts.size === 1 ? Array.from(firstParts)[0] : '';
  const modName = explicitModName?.trim() || sharedRoot || detectModName(allNormPaths);
  const addedAt = Date.now();
  const modId = `mod-${addedAt}-${Math.random().toString(36).slice(2, 7)}`;

  const indexed = inputFiles.map((file, idx) => {
    const rawPath = allNormPaths[idx];
    const relPath = sharedRoot ? stripRootFolder(rawPath, sharedRoot) : rawPath;
    return {
      file,
      relPath,
      relLower: relPath.toLowerCase(),
      base: baseName(relPath),
      baseLower: baseName(relPath).toLowerCase(),
      stemLower: stripExt(baseName(relPath)).toLowerCase(),
    };
  });

  // Lookup maps for fast case-insensitive matching
  const byRelLower = new Map<string, (typeof indexed)[number]>();
  for (const item of indexed) {
    byRelLower.set(item.relLower, item);
  }

  // 1. Detect & summarize desktop shaders to replace with lightweight mobile rendering
  const shaderNamesSet = new Set<string>();
  for (const item of indexed) {
    if (isShaderFile(item.relLower)) {
      shaderNamesSet.add(stripExt(item.base));
    } else if (item.relLower.endsWith('.lua')) {
      try {
        const text = await item.file.readText();
        if (LUA_SHADER_PATTERN.test(text)) {
          shaderNamesSet.add(item.base);
        }
      } catch {
        // Ignore unreadable script
      }
    }
  }
  const shaderNames = Array.from(shaderNamesSet).slice(0, 24);

  // 2. Scan Characters (characters/*.json OR any JSON with "animations" array + matching XML & PNG)
  const characters: CharacterEntry[] = [];
  const usedXmlPaths = new Set<string>();
  const usedCharImagePaths = new Set<string>();

  const candidateCharJsons = indexed.filter(
    (item) =>
      item.baseLower.endsWith('.json') &&
      (item.relLower.includes('characters/') ||
        (!item.relLower.includes('data/') && !item.relLower.includes('stages/') && !item.relLower.includes('weeks/'))),
  );

  for (const item of candidateCharJsons) {
    let jsonText = '';
    try {
      jsonText = await item.file.readText();
    } catch {
      continue;
    }

    let rawObj: Record<string, unknown> | null = null;
    try {
      const parsed = JSON.parse(jsonText);
      if (parsed && typeof parsed === 'object' && Array.isArray((parsed as Record<string, unknown>).animations)) {
        rawObj = parsed as Record<string, unknown>;
      }
    } catch {
      continue;
    }
    if (!rawObj) continue;

    const imageField = typeof rawObj.image === 'string' ? normalizeRelPath(rawObj.image) : '';
    const imageLower = imageField.toLowerCase();
    const imageBaseLower = baseName(imageLower);

    // Find matching XML & PNG (exact path under images/, then fallback by basename)
    const exactXml = imageLower ? byRelLower.get(`images/${imageLower}.xml`) : undefined;
    const exactPng = imageLower ? byRelLower.get(`images/${imageLower}.png`) : undefined;

    const xmlItem =
      exactXml ??
      indexed.find((f) => f.baseLower === `${imageBaseLower}.xml`) ??
      indexed.find((f) => f.stemLower === item.stemLower && f.baseLower.endsWith('.xml'));
    const pngItem =
      exactPng ??
      indexed.find((f) => f.baseLower === `${imageBaseLower}.png`) ??
      indexed.find((f) => f.stemLower === item.stemLower && f.baseLower.endsWith('.png'));

    if (!xmlItem || !pngItem) continue;

    let xmlText = '';
    try {
      xmlText = await xmlItem.file.readText();
    } catch {
      continue;
    }

    const displayName = stripExt(item.base);
    try {
      const parsed = parseCharacterFiles(jsonText, xmlText, displayName);
      usedXmlPaths.add(xmlItem.relLower);
      usedCharImagePaths.add(pngItem.relLower);
      characters.push({
        id: `${modId}-char-${characters.length}-${item.stemLower}`,
        name: displayName,
        parsed,
        jsonText,
        xmlText,
        pngBlob: pngItem.file.getBlob(),
        modId,
        modName,
        isEnemy: parsed.isEnemy,
        override: { ...DEFAULT_CHARACTER_OVERRIDE },
        addedAt,
      });
    } catch {
      // Skip malformed character silently so rest of mod still imports
    }
  }

  // 3. Scan Songs (match data/<slug>/*.json with songs/<slug>/Inst.* + optional Voices.*)
  const songs: SongEntry[] = [];
  const audioByFolder = new Map<string, { inst?: (typeof indexed)[number]; voices?: (typeof indexed)[number] }>();

  for (const item of indexed) {
    if (!isAudioFile(item.baseLower)) continue;
    const parts = item.relLower.split('/');
    let folderKey = '';
    const songsIdx = parts.indexOf('songs');
    if (songsIdx >= 0 && parts.length > songsIdx + 2) {
      folderKey = parts[songsIdx + 1];
    } else if (parts.length >= 2) {
      folderKey = parts[parts.length - 2];
    } else {
      folderKey = '_root_';
    }

    const entry = audioByFolder.get(folderKey) ?? {};
    if (/^inst(\.[^.]+)?$/i.test(item.baseLower) || item.stemLower.includes('inst')) {
      entry.inst = item;
    } else if (
      item.stemLower.includes('voices-player') ||
      item.stemLower === 'voices' ||
      item.stemLower.includes('voice')
    ) {
      if (!entry.voices || item.stemLower === 'voices' || item.stemLower.includes('player')) {
        entry.voices = item;
      }
    }
    audioByFolder.set(folderKey, entry);
  }

  const chartCandidates = indexed.filter(
    (item) =>
      item.baseLower.endsWith('.json') &&
      !item.relLower.includes('characters/') &&
      !item.relLower.includes('stages/') &&
      !item.relLower.includes('weeks/'),
  );

  for (const item of chartCandidates) {
    let jsonText = '';
    try {
      jsonText = await item.file.readText();
    } catch {
      continue;
    }

    let chart;
    try {
      chart = parseFnfChart(jsonText);
    } catch {
      continue;
    }

    const parts = item.relLower.split('/');
    const dataIdx = parts.indexOf('data');
    let slug = '';
    if (dataIdx >= 0 && parts.length > dataIdx + 2) {
      slug = parts[dataIdx + 1];
    } else if (parts.length >= 2) {
      slug = parts[parts.length - 2];
    }
    const songNameSlug = chart.songName.toLowerCase().replace(/\s+/g, '-');

    const audioMatch =
      (slug ? audioByFolder.get(slug) : undefined) ??
      audioByFolder.get(songNameSlug) ??
      audioByFolder.get(chart.songName.toLowerCase()) ??
      audioByFolder.get(item.stemLower) ??
      audioByFolder.get('_root_');

    if (!audioMatch?.inst) continue;

    // Preserve difficulty suffix if different from folder slug (e.g. "bopeebo-hard")
    const diffMatch = item.stemLower.match(/-(easy|normal|hard|erect|nightmare|remix|mania)$/i);
    const title = diffMatch
      ? `${chart.songName} (${diffMatch[1].toUpperCase()})`
      : chart.songName;

    songs.push({
      id: `${modId}-song-${songs.length}-${item.stemLower}`,
      title,
      subtitle: modName,
      bpm: chart.bpm,
      speed: chart.speed,
      needsVoices: Boolean(audioMatch.voices),
      isDemo: false,
      chart,
      instBlob: audioMatch.inst.file.getBlob(),
      voicesBlob: audioMatch.voices ? audioMatch.voices.file.getBlob() : null,
      modId,
      modName,
      stageName: chart.stageName,
      addedAt,
    });
  }

  // 4. Scan Stage Backgrounds (non-character, non-icon, non-UI images inside images/ or stages/)
  const stages: StageEntry[] = [];
  const stageJsonNames = new Set<string>();
  for (const item of indexed) {
    if (item.relLower.includes('stages/') && item.baseLower.endsWith('.json')) {
      stageJsonNames.add(item.stemLower);
    }
  }

  for (const item of indexed) {
    if (!isImageFile(item.baseLower)) continue;
    if (usedCharImagePaths.has(item.relLower)) continue;
    if (
      item.relLower.includes('/icons/') ||
      item.relLower.includes('/characters/') ||
      item.relLower.includes('/alphabet') ||
      item.relLower.includes('/menucharacters/') ||
      item.relLower.includes('/noteskins/') ||
      item.baseLower.startsWith('icon-')
    ) {
      continue;
    }

    // Skip spritesheet PNGs that have a sibling XML atlas (those are animated props/characters, not flat stage BGs)
    const siblingXml = `${stripExt(item.relLower)}.xml`;
    if (usedXmlPaths.has(siblingXml) || byRelLower.has(siblingXml)) continue;

    // Prefer images inside images/ stages/ bgs/ backgrounds/ or matching stage JSON names
    const looksLikeStage =
      item.relLower.includes('stage') ||
      item.relLower.includes('bg') ||
      item.relLower.includes('back') ||
      item.relLower.includes('sky') ||
      item.relLower.includes('room') ||
      item.relLower.includes('city') ||
      item.relLower.includes('alley') ||
      item.relLower.includes('images/') ||
      stageJsonNames.has(item.stemLower);

    if (!looksLikeStage) continue;

    stages.push({
      id: `${modId}-stage-${stages.length}-${item.stemLower}`,
      name: stripExt(item.base),
      modId,
      modName,
      imageBlob: item.file.getBlob(),
      addedAt,
    });
    if (stages.length >= 20) break;
  }

  if (songs.length === 0 && characters.length === 0 && stages.length === 0) {
    throw new Error(
      'В папке не найдены песни (data + songs), персонажи (characters + images) или фоны. Проверьте структуру мода Psych Engine.',
    );
  }

  const mod: ModEntry = {
    id: modId,
    name: modName,
    songCount: songs.length,
    characterCount: characters.length,
    stageCount: stages.length,
    optimizedShadersCount: shaderNames.length,
    shaderNames,
    addedAt,
  };

  return { mod, songs, characters, stages };
}
