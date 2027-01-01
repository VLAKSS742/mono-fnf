import { useEffect, useRef, useState } from 'react';
import { FlipHorizontal2, Plus, RotateCcw, Trash2, User } from 'lucide-react';
import {
  DEFAULT_CHARACTER_OVERRIDE,
  LANE_ANIM_NAMES,
  computeCharacterPlacement,
  resolveAnimFrame,
  resolveCharacterFlipX,
} from '../game/character';
import type {
  CharacterEntry,
  CharacterTransformOverride,
  LaneIndex,
} from '../game/types';

interface CharactersTabProps {
  characters: CharacterEntry[];
  activeCharacterId: string | null;
  autoFlipEnemy: boolean;
  characterYPercent: number;
  characterScale: number;
  activeBitmap: ImageBitmap | HTMLImageElement | null;
  onSelectCharacter: (id: string | null) => void;
  onUpdateOverride: (id: string, next: CharacterTransformOverride) => void;
  onDeleteCharacter: (id: string) => void;
  onOpenImportCharacter: () => void;
  onUiClick?: (strong?: boolean) => void;
}

const DIR_LABELS: Array<[LaneIndex, string]> = [
  [0, '←'],
  [1, '↓'],
  [2, '↑'],
  [3, '→'],
];

export function CharactersTab({
  characters,
  activeCharacterId,
  autoFlipEnemy,
  characterYPercent,
  characterScale,
  activeBitmap,
  onSelectCharacter,
  onUpdateOverride,
  onDeleteCharacter,
  onOpenImportCharacter,
  onUiClick,
}: CharactersTabProps) {
  const previewCanvasRef = useRef<HTMLCanvasElement>(null);
  const [previewAnim, setPreviewAnim] = useState<string>('idle');
  const animAgeRef = useRef<number>(0);
  const holdTimerRef = useRef<number>(0);
  const previewAnimRef = useRef<string>('idle');

  const selectedChar = characters.find((c) => c.id === activeCharacterId) ?? null;

  useEffect(() => {
    previewAnimRef.current = previewAnim;
    animAgeRef.current = 0;
  }, [previewAnim, activeCharacterId]);

  // Live lightweight feet-anchored character preview canvas (so user sees exact fix & flip immediately)
  useEffect(() => {
    const canvas = previewCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let lastMs = performance.now();

    const draw = (nowMs: number) => {
      rafId = window.requestAnimationFrame(draw);
      const dtSec = Math.min(0.05, Math.max(0, (nowMs - lastMs) / 1000));
      lastMs = nowMs;

      const w = canvas.width;
      const h = canvas.height;
      ctx.fillStyle = '#050505';
      ctx.fillRect(0, 0, w, h);

      // Subtle feet baseline crosshair guide so user verifies alignment immediately
      const feetY = h * 0.88;
      ctx.strokeStyle = 'rgba(255,255,255,0.14)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(w * 0.5, 10);
      ctx.lineTo(w * 0.5, h - 10);
      ctx.moveTo(20, feetY);
      ctx.lineTo(w - 20, feetY);
      ctx.stroke();

      if (!selectedChar || !activeBitmap) return;

      animAgeRef.current += dtSec;
      if (previewAnimRef.current !== 'idle') {
        holdTimerRef.current -= dtSec;
        if (holdTimerRef.current <= 0) {
          previewAnimRef.current = 'idle';
          animAgeRef.current = 0;
          setPreviewAnim('idle');
        }
      }

      const def =
        selectedChar.parsed.animations[previewAnimRef.current] ??
        selectedChar.parsed.animations.idle;
      if (!def) return;
      const frame = resolveAnimFrame(def, animAgeRef.current);
      if (!frame) return;

      const placement = computeCharacterPlacement({
        character: selectedChar.parsed,
        frame,
        animDef: def,
        viewWidth: w,
        viewHeight: h,
        userScale: characterScale * 1.45,
        userYPercent: 88,
        autoFlipEnemy,
        override: selectedChar.override,
      });

      ctx.save();
      ctx.translate(placement.anchorX, placement.anchorY);
      if (placement.flipX) ctx.scale(-1, 1);
      ctx.drawImage(
        activeBitmap,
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
    };

    rafId = window.requestAnimationFrame(draw);
    return () => window.cancelAnimationFrame(rafId);
  }, [activeBitmap, autoFlipEnemy, characterScale, characterYPercent, selectedChar]);

  const effectiveFlip = selectedChar
    ? resolveCharacterFlipX(selectedChar.parsed, selectedChar.override, autoFlipEnemy)
    : false;

  const triggerTestLane = (lane: LaneIndex) => {
    onUiClick?.(false);
    const animName = LANE_ANIM_NAMES[lane];
    holdTimerRef.current = 0.65;
    previewAnimRef.current = animName;
    animAgeRef.current = 0;
    setPreviewAnim(animName);
  };

  return (
    <div className="w-full max-w-5xl mx-auto grid grid-cols-1 md:grid-cols-[1.05fr_1fr] gap-4 md:gap-6 items-start">
      {/* Left: Live Character Preview + Flip & Position Fix */}
      <div className="rounded-2xl border border-white/15 bg-[#080808] p-3.5 space-y-2.5">
        <div className="relative h-[190px] sm:h-[220px] w-full rounded-xl border border-white/10 bg-black overflow-hidden">
          <canvas
            ref={previewCanvasRef}
            width={420}
            height={260}
            className="h-full w-full block object-contain"
          />
          {!selectedChar && (
            <div className="absolute inset-0 flex flex-col items-center justify-center text-white/40 gap-1.5 pointer-events-none">
              <User className="h-7 w-7 opacity-60" />
              <span className="text-xs font-medium">Без персонажа</span>
            </div>
          )}
          {selectedChar && (
            <div className="absolute top-2.5 left-3 right-3 flex items-center justify-between gap-2 pointer-events-none">
              <span className="text-xs font-bold text-white truncate">
                {selectedChar.name}
              </span>
              <span className="text-[10px] font-mono text-white/60 whitespace-nowrap">
                {selectedChar.isEnemy ? 'Враг' : 'Игрок'}
                {effectiveFlip ? ' · развёрнут' : ''}
              </span>
            </div>
          )}
        </div>

        {/* Directional animation test buttons */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            {DIR_LABELS.map(([lane, label]) => (
              <button
                key={lane}
                type="button"
                disabled={!selectedChar}
                onClick={() => triggerTestLane(lane)}
                aria-label={`Тест ${label}`}
                className={`ui-press h-9 w-9 rounded-full border text-sm font-bold disabled:opacity-30 ${
                  previewAnim === LANE_ANIM_NAMES[lane]
                    ? 'bg-white text-black border-white'
                    : 'bg-black text-white border-white/20 hover:border-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {selectedChar && (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  onUiClick?.(false);
                  onUpdateOverride(selectedChar.id, {
                    ...selectedChar.override,
                    flipX: !effectiveFlip,
                  });
                }}
                className={`ui-press h-9 px-3 rounded-full border text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap ${
                  effectiveFlip
                    ? 'bg-white text-black border-white'
                    : 'bg-black text-white border-white/20 hover:border-white'
                }`}
              >
                <FlipHorizontal2 className="h-3.5 w-3.5" />
                Развернуть
              </button>
              <button
                type="button"
                aria-label="Сбросить позицию персонажа"
                onClick={() => {
                  onUiClick?.(false);
                  onUpdateOverride(selectedChar.id, { ...DEFAULT_CHARACTER_OVERRIDE });
                }}
                className="ui-press h-9 w-9 rounded-full border border-white/20 bg-black text-white/75 hover:border-white hover:text-white flex items-center justify-center"
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </div>

        {/* Fine position fix sliders for the selected character */}
        {selectedChar && (
          <div className="grid grid-cols-3 gap-2.5 pt-1 border-t border-white/10">
            <div>
              <div className="flex justify-between text-[10px] mb-1">
                <span className="text-white/55">Сдвиг X</span>
                <span className="font-mono tabular-nums text-white">
                  {Math.round(selectedChar.override.offsetX)}
                </span>
              </div>
              <input
                type="range"
                min="-260"
                max="260"
                step="5"
                aria-label="Сдвиг персонажа по X"
                value={selectedChar.override.offsetX}
                onChange={(e) =>
                  onUpdateOverride(selectedChar.id, {
                    ...selectedChar.override,
                    offsetX: Number(e.target.value),
                  })
                }
                className="mono-range w-full"
              />
            </div>
            <div>
              <div className="flex justify-between text-[10px] mb-1">
                <span className="text-white/55">Сдвиг Y</span>
                <span className="font-mono tabular-nums text-white">
                  {Math.round(selectedChar.override.offsetY)}
                </span>
              </div>
              <input
                type="range"
                min="-220"
                max="220"
                step="5"
                aria-label="Сдвиг персонажа по Y"
                value={selectedChar.override.offsetY}
                onChange={(e) =>
                  onUpdateOverride(selectedChar.id, {
                    ...selectedChar.override,
                    offsetY: Number(e.target.value),
                  })
                }
                className="mono-range w-full"
              />
            </div>
            <div>
              <div className="flex justify-between text-[10px] mb-1">
                <span className="text-white/55">Размер</span>
                <span className="font-mono tabular-nums text-white">
                  {Math.round(selectedChar.override.scale * 100)}%
                </span>
              </div>
              <input
                type="range"
                min="0.4"
                max="2.0"
                step="0.05"
                aria-label="Размер выбранного персонажа"
                value={selectedChar.override.scale}
                onChange={(e) =>
                  onUpdateOverride(selectedChar.id, {
                    ...selectedChar.override,
                    scale: Number(e.target.value),
                  })
                }
                className="mono-range w-full"
              />
            </div>
          </div>
        )}
      </div>

      {/* Right: All characters from installed mods + manual import */}
      <div className="flex flex-col gap-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold text-white/55">
            Все персонажи ({characters.length})
          </span>
          <button
            type="button"
            onClick={() => {
              onUiClick?.(false);
              onOpenImportCharacter();
            }}
            className="ui-press min-h-[34px] flex items-center gap-1.5 rounded-full border border-white/25 bg-black px-3.5 py-1 text-xs font-semibold text-white hover:border-white whitespace-nowrap"
          >
            <Plus className="h-3.5 w-3.5" />
            Добавить (.json/.xml/.png)
          </button>
        </div>

        <div className="max-h-[265px] overflow-y-auto mono-scroll space-y-1.5 pr-1">
          {/* Option: No character */}
          <button
            type="button"
            onClick={() => {
              onUiClick?.(false);
              onSelectCharacter(null);
            }}
            className={`ui-press-soft w-full flex items-center justify-between gap-3 rounded-xl border px-4 py-2.5 text-left transition-colors ${
              activeCharacterId === null
                ? 'border-white bg-white text-black'
                : 'border-white/15 bg-black/85 text-white hover:border-white/40'
            }`}
          >
            <div>
              <div className="text-sm font-bold">Без персонажа</div>
              <div
                className={`text-[11px] ${
                  activeCharacterId === null ? 'text-black/60' : 'text-white/45'
                }`}
              >
                Максимальный FPS
              </div>
            </div>
          </button>

          {characters.map((ch) => {
            const isSelected = ch.id === activeCharacterId;
            return (
              <div
                key={ch.id}
                className={`flex items-center gap-2 rounded-xl border transition-colors ${
                  isSelected
                    ? 'border-white bg-white text-black'
                    : 'border-white/15 bg-black/85 text-white hover:border-white/40'
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    onUiClick?.(false);
                    onSelectCharacter(ch.id);
                  }}
                  className="ui-press-soft flex-1 min-w-0 flex items-center justify-between gap-2 px-4 py-2.5 text-left"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-bold truncate">{ch.name}</div>
                    <div
                      className={`text-[11px] truncate ${
                        isSelected ? 'text-black/65' : 'text-white/45'
                      }`}
                    >
                      {ch.modName ? `${ch.modName} · ` : ''}
                      {ch.isEnemy ? 'Враг (авторазворот)' : 'Игрок'}
                    </div>
                  </div>
                </button>
                <button
                  type="button"
                  aria-label={`Удалить ${ch.name}`}
                  onClick={() => {
                    onUiClick?.(false);
                    onDeleteCharacter(ch.id);
                  }}
                  className={`ui-press mr-2 flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${
                    isSelected
                      ? 'text-black/60 hover:bg-black/10 hover:text-black'
                      : 'text-white/45 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            );
          })}

          {characters.length === 0 && (
            <div className="rounded-xl border border-dashed border-white/15 bg-black px-4 py-5 text-center text-xs text-white/45">
              Импортируйте папку мода во вкладке «Моды» или добавьте персонажа вручную.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
