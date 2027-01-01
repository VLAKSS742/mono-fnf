import React, { useState } from 'react';
import { Check, FileAudio, FileJson, Upload, X } from 'lucide-react';
import { parseFnfChart } from '../game/engine';
import type { ParsedChart, SongEntry } from '../game/types';

interface ImportSongModalProps {
  onClose: () => void;
  onImport: (song: SongEntry) => Promise<void>;
  onUiClick?: (strong?: boolean) => void;
}

/**
 * Hardened song import modal:
 * - Uses native <label>-wrapped <input type="file"> instead of synthetic .click() calls.
 * - Never closes on backdrop click or accidental mobile focus-loss events while choosing files.
 */
export function ImportSongModal({ onClose, onImport, onUiClick }: ImportSongModalProps) {
  const [chartFile, setChartFile] = useState<File | null>(null);
  const [parsedChart, setParsedChart] = useState<ParsedChart | null>(null);
  const [instFile, setInstFile] = useState<File | null>(null);
  const [voicesFile, setVoicesFile] = useState<File | null>(null);
  const [noVocals, setNoVocals] = useState(false);
  const [customTitle, setCustomTitle] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleJsonSelected = async (file: File | null) => {
    if (!file) return;
    setError(null);
    try {
      const text = await file.text();
      const chart = parseFnfChart(text);
      setChartFile(file);
      setParsedChart(chart);
      setCustomTitle(chart.songName || file.name.replace(/\.json$/i, ''));
      if (!chart.needsVoices) {
        setNoVocals(true);
      }
      onUiClick?.(false);
    } catch (err) {
      setChartFile(null);
      setParsedChart(null);
      setError(err instanceof Error ? err.message : 'Ошибка чтения JSON-файла.');
    }
  };

  const handleInstSelected = (file: File | null) => {
    if (!file) return;
    setError(null);
    setInstFile(file);
    onUiClick?.(false);
  };

  const handleVoicesSelected = (file: File | null) => {
    if (!file) return;
    setError(null);
    setVoicesFile(file);
    setNoVocals(false);
    onUiClick?.(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!parsedChart) {
      setError('Сначала выберите корректный .json файл с чартом.');
      return;
    }
    if (!instFile) {
      setError('Выберите аудиофайл песни (инструментал или полный трек).');
      return;
    }
    if (!noVocals && !voicesFile) {
      setError('Добавьте файл вокалов или включите галочку «Нет отдельных вокалов».');
      return;
    }

    setSubmitting(true);
    try {
      const title = customTitle.trim() || parsedChart.songName;
      const song: SongEntry = {
        id: `custom-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        title,
        subtitle: noVocals ? 'Импорт · Один трек' : 'Импорт · С вокалами',
        bpm: parsedChart.bpm,
        speed: parsedChart.speed,
        needsVoices: !noVocals && Boolean(voicesFile),
        isDemo: false,
        chart: { ...parsedChart, songName: title },
        instBlob: instFile,
        voicesBlob: noVocals ? null : voicesFile,
        addedAt: Date.now(),
      };
      onUiClick?.(true);
      await onImport(song);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось добавить песню.');
    } finally {
      setSubmitting(false);
    }
  };

  const playerNoteCount = parsedChart
    ? parsedChart.notes.filter((n) => n.isPlayer).length
    : 0;

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-black/90 p-3 sm:p-4 animate-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="import-modal-title"
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg max-h-[92vh] overflow-y-auto mono-scroll rounded-2xl border border-white/20 bg-[#080808] p-5 text-white animate-modal"
      >
        <div className="flex items-center justify-between gap-4 mb-4">
          <div>
            <h2 id="import-modal-title" className="text-xl font-bold tracking-tight">
              Импорт песни
            </h2>
            <p className="text-xs text-white/55 mt-0.5">
              FNF / Psych Engine (.json) + аудиофайлы
            </p>
          </div>
          <button
            type="button"
            aria-label="Закрыть импорт"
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
          {/* JSON chart picker (native label wrapping file input prevents picker cancellation race!) */}
          <label
            onClick={(e) => e.stopPropagation()}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              void handleJsonSelected(e.dataTransfer.files?.[0] ?? null);
            }}
            className={`ui-press-soft w-full flex items-center gap-3.5 rounded-xl border px-4 py-3 text-left cursor-pointer ${
              parsedChart
                ? 'border-white/70 bg-white/10'
                : 'border-dashed border-white/25 bg-black hover:border-white/60'
            }`}
          >
            <input
              type="file"
              accept=".json,application/json"
              aria-label="Выбрать JSON файл чарта"
              onClick={(e) => e.stopPropagation()}
              onChange={(e) => {
                void handleJsonSelected(e.target.files?.[0] ?? null);
                e.currentTarget.value = '';
              }}
              className="sr-only"
            />
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-white/25">
              <FileJson className="h-4 w-4" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-sm font-semibold truncate">
                {chartFile ? chartFile.name : '1. Файл чарта (.json)'}
              </div>
              <div className="text-xs text-white/55 font-mono tabular-nums truncate mt-0.5">
                {parsedChart
                  ? `${playerNoteCount} нот · ${Math.round(parsedChart.bpm)} BPM · Скорость ${parsedChart.speed.toFixed(2)}`
                  : 'Нажмите или перетащите файл сюда'}
              </div>
            </div>
            {parsedChart && <Check className="h-4 w-4 shrink-0 text-white" />}
          </label>

          {/* Song title override */}
          {parsedChart && (
            <label className="block">
              <span className="text-xs text-white/60 block mb-1">Название в списке</span>
              <input
                type="text"
                value={customTitle}
                onChange={(e) => setCustomTitle(e.target.value)}
                placeholder="Название трека"
                className="ui-press-soft w-full rounded-xl border border-white/20 bg-black px-3.5 py-2 text-sm text-white placeholder:text-white/35 focus:border-white focus:outline-none"
              />
            </label>
          )}

          {/* Instrumental / main track picker */}
          <label
            onClick={(e) => e.stopPropagation()}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              handleInstSelected(e.dataTransfer.files?.[0] ?? null);
            }}
            className={`ui-press-soft w-full flex items-center gap-3.5 rounded-xl border px-4 py-3 text-left cursor-pointer ${
              instFile
                ? 'border-white/70 bg-white/10'
                : 'border-dashed border-white/25 bg-black hover:border-white/60'
            }`}
          >
            <input
              type="file"
              accept="audio/*,.ogg,.mp3,.wav,.m4a,.flac"
              aria-label="Выбрать инструментал или основную песню"
              onClick={(e) => e.stopPropagation()}
              onChange={(e) => {
                handleInstSelected(e.target.files?.[0] ?? null);
                e.currentTarget.value = '';
              }}
              className="sr-only"
            />
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-white/25">
              <FileAudio className="h-4 w-4" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-sm font-semibold truncate">
                {instFile
                  ? instFile.name
                  : noVocals
                  ? '2. Аудиофайл песни'
                  : '2. Инструментал (Inst)'}
              </div>
              <div className="text-xs text-white/55 truncate mt-0.5">
                {instFile
                  ? `${(instFile.size / (1024 * 1024)).toFixed(2)} МБ`
                  : '.ogg, .mp3, .wav или другой аудиоформат'}
              </div>
            </div>
            {instFile && <Check className="h-4 w-4 shrink-0 text-white" />}
          </label>

          {/* No separate vocals checkbox */}
          <label
            onClick={(e) => e.stopPropagation()}
            className="ui-press-soft flex items-center gap-3 rounded-xl border border-white/15 bg-white/[0.03] px-4 py-2.5 cursor-pointer"
          >
            <input
              type="checkbox"
              checked={noVocals}
              onChange={(e) => {
                const checked = e.target.checked;
                setNoVocals(checked);
                if (checked) setVoicesFile(null);
                setError(null);
                onUiClick?.(false);
              }}
              className="sr-only"
            />
            <span
              className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition-colors ${
                noVocals ? 'bg-white border-white text-black' : 'bg-black border-white/40 text-transparent'
              }`}
            >
              <Check className="h-3.5 w-3.5 stroke-[3]" />
            </span>
            <span className="text-sm font-medium text-white/90">
              Нет отдельных вокалов (один трек)
            </span>
          </label>

          {/* Vocals track picker */}
          <label
            onClick={(e) => e.stopPropagation()}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              if (!noVocals) handleVoicesSelected(e.dataTransfer.files?.[0] ?? null);
            }}
            className={`ui-press-soft w-full flex items-center gap-3.5 rounded-xl border px-4 py-3 text-left ${
              noVocals
                ? 'opacity-35 pointer-events-none border-white/15 bg-black'
                : voicesFile
                ? 'border-white/70 bg-white/10 cursor-pointer'
                : 'border-dashed border-white/25 bg-black hover:border-white/60 cursor-pointer'
            }`}
          >
            <input
              type="file"
              accept="audio/*,.ogg,.mp3,.wav,.m4a,.flac"
              disabled={noVocals}
              aria-label="Выбрать файл вокалов"
              onClick={(e) => e.stopPropagation()}
              onChange={(e) => {
                handleVoicesSelected(e.target.files?.[0] ?? null);
                e.currentTarget.value = '';
              }}
              className="sr-only"
            />
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-white/25">
              <Upload className="h-4 w-4" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-sm font-semibold truncate">
                {voicesFile ? voicesFile.name : '3. Вокалы (Voices)'}
              </div>
              <div className="text-xs text-white/55 truncate mt-0.5">
                {noVocals
                  ? 'Отключено галочкой выше'
                  : voicesFile
                  ? `${(voicesFile.size / (1024 * 1024)).toFixed(2)} МБ`
                  : 'Синхронизируются с инструменталом'}
              </div>
            </div>
            {voicesFile && <Check className="h-4 w-4 shrink-0 text-white" />}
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

        <div className="mt-5 flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={() => {
              onUiClick?.(false);
              onClose();
            }}
            className="ui-press min-h-[42px] rounded-full border border-white/20 px-5 py-2 text-sm font-semibold text-white/80 hover:border-white hover:text-white whitespace-nowrap"
          >
            Отмена
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="ui-press min-h-[42px] rounded-full bg-white px-6 py-2 text-sm font-bold text-black hover:bg-white/90 disabled:opacity-50 whitespace-nowrap"
          >
            {submitting ? 'Сохранение...' : 'Добавить песню'}
          </button>
        </div>
      </form>
    </div>
  );
}
