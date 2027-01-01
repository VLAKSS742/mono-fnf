import type { RefObject } from 'react';
import { Maximize2, Minimize2, Pause, Play, RotateCcw, Volume2, VolumeX } from 'lucide-react';
import type { GameplayStats, RunSnapshot } from '../game/types';

interface PlayingHudProps {
  songTitle: string;
  stats: GameplayStats;
  scoreElRef?: RefObject<HTMLDivElement | null>;
  statsLineElRef?: RefObject<HTMLDivElement | null>;
  downscroll: boolean;
  muted: boolean;
  isFullscreen: boolean;
  onToggleMute: () => void;
  onToggleFullscreen: () => void;
  onPause: () => void;
}

export function PlayingHud({
  songTitle,
  stats,
  scoreElRef,
  statsLineElRef,
  downscroll,
  muted,
  isFullscreen,
  onToggleMute,
  onToggleFullscreen,
  onPause,
}: PlayingHudProps) {
  return (
    <div className="fixed inset-0 z-20 pointer-events-none flex flex-col justify-between px-4 py-3.5 sm:px-6 sm:py-4">
      {/* Top perimeter row */}
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="text-xs font-semibold text-white/60 truncate max-w-[46vw]">
            {songTitle}
          </div>
          <div
            ref={scoreElRef}
            className="font-mono text-sm sm:text-base font-bold tabular-nums text-white mt-0.5"
          >
            {stats.score.toLocaleString('ru-RU')}
          </div>
        </div>

        <div className="flex items-center gap-2 pointer-events-auto shrink-0">
          <button
            type="button"
            tabIndex={-1}
            aria-label={muted ? 'Включить звук' : 'Выключить звук'}
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleMute();
            }}
            className="ui-press flex h-10 w-10 items-center justify-center rounded-full border border-white/20 bg-black/80 text-white hover:border-white"
          >
            {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          </button>
          <button
            type="button"
            tabIndex={-1}
            aria-label={isFullscreen ? 'Выйти из полного экрана' : 'Полный экран'}
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleFullscreen();
            }}
            className="ui-press flex h-10 w-10 items-center justify-center rounded-full border border-white/20 bg-black/80 text-white hover:border-white"
          >
            {isFullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
          </button>
          <button
            type="button"
            tabIndex={-1}
            aria-label="Пауза"
            onClick={(e) => {
              e.currentTarget.blur();
              onPause();
            }}
            className="ui-press flex h-10 w-10 items-center justify-center rounded-full border border-white/20 bg-black/80 text-white hover:border-white"
          >
            <Pause className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Psych Engine minimal stat line (mutated directly via ref during play for zero React overhead) */}
      <div
        className={`flex justify-center ${
          downscroll ? 'order-first -mt-1 mb-auto pt-10 sm:pt-11' : 'pb-1'
        }`}
      >
        <div
          ref={statsLineElRef}
          data-testid="hud-stats"
          className="font-mono text-[11px] sm:text-xs font-medium tabular-nums text-white/80 text-center whitespace-nowrap"
        >
          {`Счёт ${stats.score} · Миссы ${stats.counts.miss} · ${stats.accuracy.toFixed(1)}% (${stats.grade}${
            stats.totalJudged > 0 ? ` · ${stats.clearFlag}` : ''
          })`}
        </div>
      </div>
    </div>
  );
}

interface PauseModalProps {
  songTitle: string;
  isFullscreen: boolean;
  onResume: () => void;
  onRestart: () => void;
  onToggleFullscreen: () => void;
  onExitToMenu: () => void;
}

export function PauseModal({
  songTitle,
  isFullscreen,
  onResume,
  onRestart,
  onToggleFullscreen,
  onExitToMenu,
}: PauseModalProps) {
  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center bg-black/85 p-4 animate-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pause-title"
    >
      <div className="w-full max-w-sm rounded-2xl border border-white/20 bg-[#080808] p-6 text-center text-white animate-modal">
        <h2 id="pause-title" className="text-2xl font-extrabold tracking-tight">
          Пауза
        </h2>
        <p className="text-xs text-white/55 mt-1 truncate">{songTitle}</p>

        <div className="mt-6 flex flex-col gap-2.5">
          <button
            type="button"
            onClick={onResume}
            className="ui-press min-h-[48px] w-full flex items-center justify-center gap-2 rounded-full bg-white px-5 py-3 text-sm font-bold text-black hover:bg-white/90"
          >
            <Play className="h-4 w-4 fill-current" />
            Продолжить
          </button>
          <button
            type="button"
            onClick={onRestart}
            className="ui-press min-h-[46px] w-full flex items-center justify-center gap-2 rounded-full border border-white/25 px-5 py-2.5 text-sm font-semibold text-white hover:border-white"
          >
            <RotateCcw className="h-4 w-4" />
            Заново
          </button>
          <button
            type="button"
            onClick={onToggleFullscreen}
            className="ui-press min-h-[46px] w-full flex items-center justify-center gap-2 rounded-full border border-white/20 px-5 py-2.5 text-sm font-semibold text-white/85 hover:border-white hover:text-white"
          >
            {isFullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
            Fullscreen
          </button>
          <button
            type="button"
            onClick={onExitToMenu}
            className="ui-press min-h-[44px] w-full rounded-full border border-transparent px-5 py-2 text-sm font-semibold text-white/60 hover:text-white"
          >
            В меню
          </button>
        </div>
      </div>
    </div>
  );
}

interface ResultsModalProps {
  snapshot: RunSnapshot;
  onRetry: () => void;
  onExitToMenu: () => void;
}

export function ResultsModal({ snapshot, onRetry, onExitToMenu }: ResultsModalProps) {
  const rows: Array<[string, number]> = [
    ['SICK!!', snapshot.counts.sick],
    ['GOOD!', snapshot.counts.good],
    ['BAD', snapshot.counts.bad],
    ['SHIT', snapshot.counts.shit],
    ['MISS', snapshot.counts.miss],
  ];

  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center bg-black/88 p-4 animate-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="results-title"
    >
      <div className="w-full max-w-md rounded-2xl border border-white/20 bg-[#080808] p-6 text-white animate-modal">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <h2 id="results-title" className="text-2xl font-extrabold tracking-tight truncate">
              {snapshot.completed ? 'Трек пройден' : 'Завершено'}
            </h2>
            <p className="text-xs text-white/55 mt-0.5 truncate">{snapshot.songTitle}</p>
          </div>
          <div className="text-right shrink-0">
            <div className="text-4xl font-extrabold leading-none tabular-nums">
              {snapshot.grade}
            </div>
            <div className="font-mono text-xs text-white/60 mt-1">{snapshot.clearFlag}</div>
          </div>
        </div>

        {/* Summary metrics */}
        <div className="grid grid-cols-3 gap-3 mt-6 py-4 border-y border-white/12">
          <div>
            <div className="text-[11px] text-white/50">Счёт</div>
            <div className="font-mono text-lg font-bold tabular-nums mt-0.5">
              {snapshot.score.toLocaleString('ru-RU')}
            </div>
            {snapshot.isNewBest && (
              <div className="text-[10px] font-semibold text-white/80">Новый рекорд</div>
            )}
          </div>
          <div>
            <div className="text-[11px] text-white/50">Точность</div>
            <div className="font-mono text-lg font-bold tabular-nums mt-0.5">
              {snapshot.accuracy.toFixed(1)}%
            </div>
          </div>
          <div>
            <div className="text-[11px] text-white/50">Макс. комбо</div>
            <div className="font-mono text-lg font-bold tabular-nums mt-0.5">
              {snapshot.maxCombo}
            </div>
          </div>
        </div>

        {/* Psych Engine judgment breakdown */}
        <div className="grid grid-cols-5 gap-2 mt-4 text-center">
          {rows.map(([label, value]) => (
            <div key={label} className="rounded-xl border border-white/10 bg-black py-2.5 px-1">
              <div className="font-mono text-base font-bold tabular-nums text-white">{value}</div>
              <div className="text-[10px] font-semibold text-white/55 mt-0.5">{label}</div>
            </div>
          ))}
        </div>

        <div className="mt-6 flex items-center gap-2.5">
          <button
            type="button"
            onClick={onExitToMenu}
            className="ui-press min-h-[48px] flex-1 rounded-full border border-white/25 px-4 py-3 text-sm font-semibold text-white hover:border-white whitespace-nowrap"
          >
            В меню
          </button>
          <button
            type="button"
            data-start="true"
            onClick={onRetry}
            className="ui-press min-h-[48px] flex-1 rounded-full bg-white px-4 py-3 text-sm font-bold text-black hover:bg-white/90 whitespace-nowrap"
          >
            Ещё раз
          </button>
        </div>
      </div>
    </div>
  );
}
