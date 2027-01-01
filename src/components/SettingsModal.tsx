import { X } from 'lucide-react';
import { DEFAULT_SETTINGS } from '../game/engine';
import type { GameSettings, HitboxLayout, HitboxStyle, PerformanceMode } from '../game/types';

interface SettingsModalProps {
  settings: GameSettings;
  onChange: (next: GameSettings) => void;
  onResetScores: () => void;
  onClose: () => void;
  onUiClick?: (strong?: boolean) => void;
}

const SCROLL_PRESETS = [0, 1.5, 2.0, 2.5, 3.0, 3.5, 4.0];
const RATE_PRESETS = [0.5, 0.75, 1.0, 1.25, 1.5, 2.0];

export function SettingsModal({
  settings,
  onChange,
  onResetScores,
  onClose,
  onUiClick,
}: SettingsModalProps) {
  const update = <K extends keyof GameSettings>(key: K, value: GameSettings[K]) => {
    onUiClick?.(false);
    onChange({ ...settings, [key]: value });
  };

  const resetGeometry = () => {
    onUiClick?.(false);
    onChange({
      ...settings,
      noteSize: DEFAULT_SETTINGS.noteSize,
      noteSpacing: DEFAULT_SETTINGS.noteSpacing,
      receptorXPercent: DEFAULT_SETTINGS.receptorXPercent,
      receptorYPercent: settings.downscroll ? 80 : 20,
    });
  };

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-black/88 p-3 sm:p-4 animate-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onUiClick?.(false);
          onClose();
        }
      }}
    >
      <div className="w-full max-w-4xl max-h-[95vh] overflow-y-auto mono-scroll rounded-2xl border border-white/20 bg-[#080808] p-4 text-white animate-modal">
        <div className="flex items-center justify-between gap-4 mb-2.5">
          <h2 id="settings-modal-title" className="text-lg font-bold tracking-tight">
            Настройки
          </h2>
          <button
            type="button"
            aria-label="Закрыть настройки"
            onClick={() => {
              onUiClick?.(false);
              onClose();
            }}
            className="ui-press flex h-8 w-8 items-center justify-center rounded-full border border-white/20 text-white/80 hover:border-white hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-3">
          {/* Left column: Speed & Gameplay */}
          <div className="space-y-2">
            <div className="text-xs font-semibold text-white/45">Скорость и геймплей</div>

            {/* Scroll direction */}
            <div className="grid grid-cols-2 gap-1.5 rounded-full border border-white/15 bg-black p-1">
              <button
                type="button"
                onClick={() => {
                  onUiClick?.(false);
                  onChange({ ...settings, downscroll: false, receptorYPercent: 20 });
                }}
                className={`ui-press rounded-full py-1.5 text-xs font-semibold whitespace-nowrap ${
                  !settings.downscroll ? 'bg-white text-black' : 'text-white/70 hover:text-white'
                }`}
              >
                Upscroll
              </button>
              <button
                type="button"
                onClick={() => {
                  onUiClick?.(false);
                  onChange({ ...settings, downscroll: true, receptorYPercent: 80 });
                }}
                className={`ui-press rounded-full py-1.5 text-xs font-semibold whitespace-nowrap ${
                  settings.downscroll ? 'bg-white text-black' : 'text-white/70 hover:text-white'
                }`}
              >
                Downscroll
              </button>
            </div>

            {/* Scroll speed slider + presets */}
            <div>
              <div className="flex items-center justify-between text-xs mb-1">
                <span className="text-white/65">Скорость падения нот</span>
                <span className="font-mono tabular-nums text-white">
                  {settings.scrollSpeedOverride === 0
                    ? 'Из JSON'
                    : settings.scrollSpeedOverride.toFixed(1)}
                </span>
              </div>
              <input
                type="range"
                min="0"
                max="6.0"
                step="0.1"
                aria-label="Скорость падения нот"
                value={settings.scrollSpeedOverride}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  onChange({ ...settings, scrollSpeedOverride: v < 0.5 ? 0 : v });
                }}
                className="mono-range w-full"
              />
              <div className="flex flex-wrap gap-1.5 mt-1.5">
                {SCROLL_PRESETS.map((val) => {
                  const active = Math.abs(settings.scrollSpeedOverride - val) < 0.05;
                  return (
                    <button
                      key={val}
                      type="button"
                      onClick={() => update('scrollSpeedOverride', val)}
                      className={`ui-press rounded-full px-2.5 py-0.5 text-[11px] font-mono tabular-nums border ${
                        active
                          ? 'bg-white text-black border-white font-bold'
                          : 'bg-black text-white/65 border-white/15 hover:border-white/50 hover:text-white'
                      }`}
                    >
                      {val === 0 ? 'Авто' : val.toFixed(1)}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Playback rate */}
            <div>
              <div className="flex items-center justify-between text-xs mb-1">
                <span className="text-white/65">Скорость песни</span>
                <span className="font-mono tabular-nums text-white">
                  {settings.playbackRate.toFixed(2)}×
                </span>
              </div>
              <input
                type="range"
                min="0.5"
                max="2.0"
                step="0.05"
                aria-label="Скорость песни"
                value={settings.playbackRate}
                onChange={(e) => onChange({ ...settings, playbackRate: Number(e.target.value) })}
                className="mono-range w-full"
              />
              <div className="flex flex-wrap gap-1.5 mt-1.5">
                {RATE_PRESETS.map((val) => {
                  const active = Math.abs(settings.playbackRate - val) < 0.01;
                  return (
                    <button
                      key={val}
                      type="button"
                      onClick={() => update('playbackRate', val)}
                      className={`ui-press rounded-full px-2.5 py-0.5 text-[11px] font-mono tabular-nums border ${
                        active
                          ? 'bg-white text-black border-white font-bold'
                          : 'bg-black text-white/65 border-white/15 hover:border-white/50 hover:text-white'
                      }`}
                    >
                      {val}×
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Audio offset */}
            <div>
              <div className="flex items-center justify-between text-xs mb-1">
                <span className="text-white/65">Смещение аудио (Offset)</span>
                <span className="font-mono tabular-nums text-white">
                  {settings.audioOffsetMs > 0 ? `+${settings.audioOffsetMs}` : settings.audioOffsetMs} ms
                </span>
              </div>
              <input
                type="range"
                min="-200"
                max="200"
                step="5"
                aria-label="Смещение аудио"
                value={settings.audioOffsetMs}
                onChange={(e) => onChange({ ...settings, audioOffsetMs: Number(e.target.value) })}
                className="mono-range w-full"
              />
            </div>

            {/* Motion Blur controls */}
            <div className="grid grid-cols-2 gap-3 pt-2 border-t border-white/10">
              <div>
                <div className="flex items-center justify-between text-[11px] mb-1">
                  <span className="text-white/65">Blur нот</span>
                  <span className="font-mono tabular-nums text-white">
                    {Math.round(settings.noteMotionBlur * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="1"
                  step="0.05"
                  aria-label="Motion blur нот"
                  value={settings.noteMotionBlur}
                  onChange={(e) => onChange({ ...settings, noteMotionBlur: Number(e.target.value) })}
                  className="mono-range w-full"
                />
              </div>

              <div>
                <div className="flex items-center justify-between text-[11px] mb-1">
                  <span className="text-white/65">Blur персонажа</span>
                  <span className="font-mono tabular-nums text-white">
                    {Math.round(settings.characterMotionBlur * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="1"
                  step="0.05"
                  aria-label="Motion blur персонажа"
                  value={settings.characterMotionBlur}
                  onChange={(e) => onChange({ ...settings, characterMotionBlur: Number(e.target.value) })}
                  className="mono-range w-full"
                />
              </div>
            </div>

            {/* Performance / Mobile shader optimization */}
            <div className="pt-1.5 border-t border-white/10">
              <div className="text-[11px] text-white/65 mb-1">Оптимизация (телефон)</div>
              <div className="grid grid-cols-3 gap-1 rounded-full border border-white/15 bg-black p-0.5">
                {(
                  [
                    ['ultra', 'Слабый'],
                    ['balanced', 'Авто'],
                    ['quality', 'Макс'],
                  ] as Array<[PerformanceMode, string]>
                ).map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    onClick={() => update('performanceMode', value)}
                    className={`ui-press rounded-full py-1 text-[11px] font-semibold whitespace-nowrap ${
                      settings.performanceMode === value
                        ? 'bg-white text-black'
                        : 'text-white/70 hover:text-white'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {/* Toggles */}
            <div className="space-y-1 pt-1.5 border-t border-white/10">
              <div className="grid grid-cols-2 gap-3">
                <ToggleRow
                  label="Персонаж"
                  checked={settings.showCharacter}
                  onToggle={() => update('showCharacter', !settings.showCharacter)}
                />
                <ToggleRow
                  label="Авто-разворот"
                  checked={settings.autoFlipEnemy}
                  onToggle={() => update('autoFlipEnemy', !settings.autoFlipEnemy)}
                />
              </div>
              {settings.showCharacter && (
                <div className="grid grid-cols-2 gap-3 pb-1">
                  <div>
                    <div className="flex items-center justify-between text-[11px] mb-1">
                      <span className="text-white/55">Размер перс.</span>
                      <span className="font-mono tabular-nums text-white">
                        {Math.round(settings.characterScale * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min="0.4"
                      max="2.0"
                      step="0.05"
                      aria-label="Размер персонажа"
                      value={settings.characterScale}
                      onChange={(e) => onChange({ ...settings, characterScale: Number(e.target.value) })}
                      className="mono-range w-full"
                    />
                  </div>
                  <div>
                    <div className="flex items-center justify-between text-[11px] mb-1">
                      <span className="text-white/55">Позиция Y</span>
                      <span className="font-mono tabular-nums text-white">
                        {Math.round(settings.characterYPercent)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min="25"
                      max="92"
                      step="1"
                      aria-label="Позиция персонажа по вертикали"
                      value={settings.characterYPercent}
                      onChange={(e) => onChange({ ...settings, characterYPercent: Number(e.target.value) })}
                      className="mono-range w-full"
                    />
                  </div>
                </div>
              )}
              <div className="grid grid-cols-2 gap-3 pt-1">
                <ToggleRow
                  label="Ghost Tapping"
                  checked={settings.ghostTapping}
                  onToggle={() => update('ghostTapping', !settings.ghostTapping)}
                />
                <ToggleRow
                  label="Звук клика"
                  checked={settings.hitSound}
                  onToggle={() => update('hitSound', !settings.hitSound)}
                />
              </div>
            </div>
          </div>

          {/* Right column: Circle customization & Hitboxes */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-white/45">Кружки и позиция</span>
              <button
                type="button"
                onClick={resetGeometry}
                className="ui-press text-[11px] font-semibold text-white/60 hover:text-white underline underline-offset-4"
              >
                Сбросить
              </button>
            </div>

            {/* Live mini landscape preview of circles */}
            <div className="relative h-16 w-full rounded-xl border border-white/15 bg-black overflow-hidden">
              <div
                style={{
                  left: `${settings.receptorXPercent}%`,
                  top: `${settings.receptorYPercent}%`,
                  gap: `${Math.round(14 * settings.noteSpacing * settings.noteSize)}px`,
                  transform: 'translate(-50%, -50%)',
                }}
                className="absolute flex items-center"
              >
                {[0, 1, 2, 3].map((i) => (
                  <div
                    key={i}
                    style={{
                      width: `${Math.round(20 * settings.noteSize)}px`,
                      height: `${Math.round(20 * settings.noteSize)}px`,
                    }}
                    className={`rounded-full border-2 border-white ${i === 1 ? 'bg-white' : 'bg-black'}`}
                  />
                ))}
              </div>
            </div>

            {/* Note Size */}
            <div>
              <div className="flex items-center justify-between text-xs mb-1.5">
                <span className="text-white/65">Размер кружков</span>
                <span className="font-mono tabular-nums text-white">
                  {Math.round(settings.noteSize * 100)}%
                </span>
              </div>
              <input
                type="range"
                min="0.6"
                max="1.6"
                step="0.05"
                aria-label="Размер кружков"
                value={settings.noteSize}
                onChange={(e) => onChange({ ...settings, noteSize: Number(e.target.value) })}
                className="mono-range w-full"
              />
            </div>

            {/* Note Spacing */}
            <div>
              <div className="flex items-center justify-between text-xs mb-1.5">
                <span className="text-white/65">Расстояние между кружками</span>
                <span className="font-mono tabular-nums text-white">
                  {Math.round(settings.noteSpacing * 100)}%
                </span>
              </div>
              <input
                type="range"
                min="0.15"
                max="1.2"
                step="0.05"
                aria-label="Расстояние между кружками"
                value={settings.noteSpacing}
                onChange={(e) => onChange({ ...settings, noteSpacing: Number(e.target.value) })}
                className="mono-range w-full"
              />
            </div>

            {/* Horizontal position X */}
            <div>
              <div className="flex items-center justify-between text-xs mb-1.5">
                <span className="text-white/65">Позиция по горизонтали (X)</span>
                <span className="font-mono tabular-nums text-white">
                  {Math.round(settings.receptorXPercent)}%
                </span>
              </div>
              <input
                type="range"
                min="25"
                max="75"
                step="1"
                aria-label="Позиция по горизонтали"
                value={settings.receptorXPercent}
                onChange={(e) => onChange({ ...settings, receptorXPercent: Number(e.target.value) })}
                className="mono-range w-full"
              />
            </div>

            {/* Vertical position Y */}
            <div>
              <div className="flex items-center justify-between text-xs mb-1.5">
                <span className="text-white/65">Позиция по вертикали (Y)</span>
                <span className="font-mono tabular-nums text-white">
                  {Math.round(settings.receptorYPercent)}%
                </span>
              </div>
              <input
                type="range"
                min="12"
                max="88"
                step="1"
                aria-label="Позиция по вертикали"
                value={settings.receptorYPercent}
                onChange={(e) => onChange({ ...settings, receptorYPercent: Number(e.target.value) })}
                className="mono-range w-full"
              />
            </div>

            {/* Hitbox style */}
            <div className="pt-2 border-t border-white/10">
              <div className="text-xs text-white/65 mb-2">Сенсорные хитбоксы</div>
              <div className="grid grid-cols-3 gap-1.5 rounded-full border border-white/15 bg-black p-1">
                {(
                  [
                    ['hidden', 'Невидимые'],
                    ['subtle', 'Тонкие'],
                    ['visible', 'Яркие'],
                  ] as Array<[HitboxStyle, string]>
                ).map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    onClick={() => update('hitboxStyle', value)}
                    className={`ui-press rounded-full py-1.5 text-xs font-semibold whitespace-nowrap ${
                      settings.hitboxStyle === value
                        ? 'bg-white text-black'
                        : 'text-white/70 hover:text-white'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {/* Hitbox height */}
            <div>
              <div className="text-xs text-white/65 mb-2">Зона нажатия</div>
              <div className="grid grid-cols-2 gap-1.5 rounded-full border border-white/15 bg-black p-1">
                {(
                  [
                    ['full', 'Весь экран'],
                    ['bottom', 'Нижняя часть'],
                  ] as Array<[HitboxLayout, string]>
                ).map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    onClick={() => update('hitboxLayout', value)}
                    className={`ui-press rounded-full py-1.5 text-xs font-semibold whitespace-nowrap ${
                      settings.hitboxLayout === value
                        ? 'bg-white text-black'
                        : 'text-white/70 hover:text-white'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {/* Stage background toggle & dimming */}
            <div className="pt-1.5 border-t border-white/10 space-y-1.5">
              <div className="flex items-center gap-3">
                <div className="flex-1">
                  <ToggleRow
                    label="Фон сцены"
                    checked={settings.showStageBackground}
                    onToggle={() => update('showStageBackground', !settings.showStageBackground)}
                  />
                </div>
                {settings.showStageBackground && (
                  <div className="w-36 shrink-0">
                    <div className="flex justify-between text-[10px] mb-0.5">
                      <span className="text-white/55">Затемн.</span>
                      <span className="font-mono tabular-nums text-white">
                        {Math.round(settings.stageDimOpacity * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min="0"
                      max="0.9"
                      step="0.05"
                      aria-label="Затемнение фона"
                      value={settings.stageDimOpacity}
                      onChange={(e) => onChange({ ...settings, stageDimOpacity: Number(e.target.value) })}
                      className="mono-range w-full"
                    />
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>

        <div className="mt-3 pt-2.5 border-t border-white/10 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => {
              onUiClick?.(false);
              onResetScores();
            }}
            className="ui-press min-h-[40px] rounded-full border border-white/15 px-4 py-2 text-xs font-semibold text-white/60 hover:border-white/40 hover:text-white whitespace-nowrap"
          >
            Сбросить рекорды
          </button>
          <button
            type="button"
            onClick={() => {
              onUiClick?.(true);
              onClose();
            }}
            className="ui-press min-h-[40px] rounded-full bg-white px-7 py-2 text-sm font-bold text-black hover:bg-white/90 whitespace-nowrap"
          >
            Готово
          </button>
        </div>
      </div>
    </div>
  );
}

function ToggleRow({
  label,
  checked,
  onToggle,
}: {
  label: string;
  checked: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={onToggle}
      className="ui-press-soft w-full flex items-center justify-between gap-2 py-1 text-left"
    >
      <span className="text-xs sm:text-[13px] text-white/85 whitespace-nowrap">{label}</span>
      <span
        className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors ${
          checked ? 'bg-white border-white' : 'bg-black border-white/30'
        }`}
      >
        <span
          className={`inline-block h-4 w-4 rounded-full transition-transform duration-150 ${
            checked ? 'translate-x-[22px] bg-black' : 'translate-x-[2px] bg-white/70'
          }`}
        />
      </span>
    </button>
  );
}
