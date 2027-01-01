import React, { useState } from 'react';
import { Check, FileCode2, FileImage, FileJson, Trash2, X } from 'lucide-react';
import { DEFAULT_CHARACTER_OVERRIDE, parseCharacterFiles } from '../game/character';
import type { CharacterEntry } from '../game/types';

interface ImportCharacterModalProps {
  activeCharacterName: string | null;
  onClose: () => void;
  onImport: (entry: CharacterEntry) => Promise<void>;
  onClear: () => Promise<void>;
  onUiClick?: (strong?: boolean) => void;
}

/**
 * Character import modal supporting Psych Engine .json + Sparrow .xml + spritesheet .png.
 * Deliberately does NOT close on backdrop click or Escape so native mobile file pickers
 * never accidentally dismiss the modal while choosing files.
 */
export function ImportCharacterModal({
  activeCharacterName,
  onClose,
  onImport,
  onClear,
  onUiClick,
}: ImportCharacterModalProps) {
  const [jsonFile, setJsonFile] = useState<File | null>(null);
  const [jsonText, setJsonText] = useState('');
  const [xmlFile, setXmlFile] = useState<File | null>(null);
  const [xmlText, setXmlText] = useState('');
  const [pngFile, setPngFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleJsonChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] ?? null;
    e.currentTarget.value = '';
    if (!file) return;
    setError(null);
    try {
      const text = await file.text();
      JSON.parse(text);
      setJsonFile(file);
      setJsonText(text);
      onUiClick?.(false);
    } catch {
      setJsonFile(null);
      setJsonText('');
      setError('Не удалось прочитать JSON-файл персонажа.');
    }
  };

  const handleXmlChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] ?? null;
    e.currentTarget.value = '';
    if (!file) return;
    setError(null);
    try {
      const text = await file.text();
      if (!text.includes('SubTexture')) {
        setError('В XML не найдены кадры <SubTexture>.');
        return;
      }
      setXmlFile(file);
      setXmlText(text);
      onUiClick?.(false);
    } catch {
      setXmlFile(null);
      setXmlText('');
      setError('Не удалось прочитать XML-файл.');
    }
  };

  const handlePngChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] ?? null;
    e.currentTarget.value = '';
    if (!file) return;
    setError(null);
    try {
      const header = new Uint8Array(await file.slice(0, 8).arrayBuffer());
      const isPngMagic =
        header.length === 8 &&
        header[0] === 0x89 &&
        header[1] === 0x50 &&
        header[2] === 0x4e &&
        header[3] === 0x47 &&
        header[4] === 0x0d &&
        header[5] === 0x0a &&
        header[6] === 0x1a &&
        header[7] === 0x0a;
      const isPngExt = /\.png$/i.test(file.name);
      if (!isPngMagic && !isPngExt) {
        setPngFile(null);
        setError('Выберите именно .png файл со спрайтами.');
        return;
      }
      setPngFile(file);
      onUiClick?.(false);
    } catch {
      setPngFile(null);
      setError('Не удалось прочитать PNG-файл.');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!jsonText) {
      setError('Выберите .json файл персонажа.');
      return;
    }
    if (!xmlText) {
      setError('Выберите .xml файл атласа спрайтов.');
      return;
    }
    if (!pngFile) {
      setError('Выберите .png файл со спрайтами.');
      return;
    }

    setSubmitting(true);
    try {
      const fallbackName = jsonFile?.name.replace(/\.json$/i, '') || 'Персонаж';
      const parsed = parseCharacterFiles(jsonText, xmlText, fallbackName);
      const addedAt = Date.now();
      const entry: CharacterEntry = {
        id: `char-${addedAt}-${Math.random().toString(36).slice(2, 7)}`,
        name: parsed.name || fallbackName,
        parsed,
        jsonText,
        xmlText,
        pngBlob: pngFile,
        isEnemy: parsed.isEnemy,
        override: { ...DEFAULT_CHARACTER_OVERRIDE },
        addedAt,
      };
      onUiClick?.(true);
      await onImport(entry);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ошибка импорта персонажа.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-black/90 p-3 sm:p-4 animate-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="char-modal-title"
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg max-h-[92vh] overflow-y-auto mono-scroll rounded-2xl border border-white/20 bg-[#080808] p-5 text-white animate-modal"
      >
        <div className="flex items-center justify-between gap-4 mb-4">
          <div>
            <h2 id="char-modal-title" className="text-xl font-bold tracking-tight">
              Персонаж по центру
            </h2>
            <p className="text-xs text-white/55 mt-0.5">
              {activeCharacterName
                ? `Сейчас выбран: ${activeCharacterName}`
                : 'Импортируйте .json, .xml и спрайты .png'}
            </p>
          </div>
          <button
            type="button"
            aria-label="Закрыть импорт персонажа"
            onClick={() => {
              onUiClick?.(false);
              onClose();
            }}
            className="ui-press flex h-9 w-9 items-center justify-center rounded-full border border-white/20 text-white/80 hover:border-white hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-2.5">
          {/* Native <label> wrapping <input type="file"> ensures reliable mobile picker opening without synthetic click races */}
          <label
            onClick={(e) => e.stopPropagation()}
            className={`ui-press-soft w-full flex items-center gap-3.5 rounded-xl border px-4 py-3 cursor-pointer ${
              jsonFile
                ? 'border-white/70 bg-white/10'
                : 'border-dashed border-white/25 bg-black hover:border-white/60'
            }`}
          >
            <input
              type="file"
              accept=".json,application/json"
              onChange={(e) => void handleJsonChange(e)}
              onClick={(e) => e.stopPropagation()}
              className="sr-only"
            />
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-white/25">
              <FileJson className="h-4 w-4" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-sm font-semibold truncate">
                {jsonFile ? jsonFile.name : '1. Файл персонажа (.json)'}
              </div>
              <div className="text-xs text-white/50 truncate">Конфиг анимаций Psych Engine / FNF</div>
            </div>
            {jsonFile && <Check className="h-4 w-4 shrink-0 text-white" />}
          </label>

          <label
            onClick={(e) => e.stopPropagation()}
            className={`ui-press-soft w-full flex items-center gap-3.5 rounded-xl border px-4 py-3 cursor-pointer ${
              xmlFile
                ? 'border-white/70 bg-white/10'
                : 'border-dashed border-white/25 bg-black hover:border-white/60'
            }`}
          >
            <input
              type="file"
              accept=".xml,text/xml,application/xml"
              onChange={(e) => void handleXmlChange(e)}
              onClick={(e) => e.stopPropagation()}
              className="sr-only"
            />
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-white/25">
              <FileCode2 className="h-4 w-4" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-sm font-semibold truncate">
                {xmlFile ? xmlFile.name : '2. Атлас спрайтов (.xml)'}
              </div>
              <div className="text-xs text-white/50 truncate">Sparrow XML с кадрами SubTexture</div>
            </div>
            {xmlFile && <Check className="h-4 w-4 shrink-0 text-white" />}
          </label>

          <label
            onClick={(e) => e.stopPropagation()}
            className={`ui-press-soft w-full flex items-center gap-3.5 rounded-xl border px-4 py-3 cursor-pointer ${
              pngFile
                ? 'border-white/70 bg-white/10'
                : 'border-dashed border-white/25 bg-black hover:border-white/60'
            }`}
          >
            <input
              type="file"
              onChange={(e) => void handlePngChange(e)}
              onClick={(e) => e.stopPropagation()}
              className="sr-only"
            />
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-white/25">
              <FileImage className="h-4 w-4" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-sm font-semibold truncate">
                {pngFile ? pngFile.name : '3. Спрайты (.png)'}
              </div>
              <div className="text-xs text-white/50 truncate">Выбор из файлов (не галерея)</div>
            </div>
            {pngFile && <Check className="h-4 w-4 shrink-0 text-white" />}
          </label>
        </div>

        {error && (
          <div
            role="alert"
            className="mt-3 rounded-xl border border-white/40 bg-white/10 px-3.5 py-2 text-xs font-medium text-white"
          >
            {error}
          </div>
        )}

        <div className="mt-5 flex items-center justify-between gap-2.5">
          {activeCharacterName ? (
            <button
              type="button"
              onClick={() => {
                onUiClick?.(false);
                void onClear();
              }}
              className="ui-press min-h-[42px] flex items-center gap-1.5 rounded-full border border-white/20 px-4 py-2 text-xs font-semibold text-white/70 hover:border-white hover:text-white whitespace-nowrap"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Убрать
            </button>
          ) : (
            <span />
          )}

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                onUiClick?.(false);
                onClose();
              }}
              className="ui-press min-h-[42px] rounded-full border border-white/20 px-4 py-2 text-sm font-semibold text-white/80 hover:border-white hover:text-white whitespace-nowrap"
            >
              Отмена
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="ui-press min-h-[42px] rounded-full bg-white px-5 py-2 text-sm font-bold text-black hover:bg-white/90 disabled:opacity-50 whitespace-nowrap"
            >
              {submitting ? 'Загрузка...' : 'Сохранить'}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
