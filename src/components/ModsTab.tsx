import { FolderUp, Image as ImageIcon, Layers, Trash2, Zap } from 'lucide-react';
import type { ModEntry, StageEntry } from '../game/types';

interface ModsTabProps {
  mods: ModEntry[];
  stages: StageEntry[];
  activeStageId: string | null;
  importing: boolean;
  importError: string | null;
  importStatus: string | null;
  onImportModFiles: (fileList: FileList) => void;
  onSelectStage: (id: string | null) => void;
  onDeleteMod: (modId: string) => void;
  onUiClick?: (strong?: boolean) => void;
}

export function ModsTab({
  mods,
  stages,
  activeStageId,
  importing,
  importError,
  importStatus,
  onImportModFiles,
  onSelectStage,
  onDeleteMod,
  onUiClick,
}: ModsTabProps) {
  const folderInputProps = {
    webkitdirectory: '',
    directory: '',
  } as Record<string, string>;

  return (
    <div className="w-full max-w-5xl mx-auto grid grid-cols-1 md:grid-cols-2 gap-4 md:gap-6 items-start">
      {/* Left: Import Mod Folder + Installed Mods */}
      <div className="space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <label
            onClick={(e) => e.stopPropagation()}
            className={`ui-press min-h-[48px] flex items-center justify-center gap-2 rounded-full bg-white px-4 py-2.5 text-sm font-extrabold text-black cursor-pointer hover:bg-white/90 whitespace-nowrap ${
              importing ? 'opacity-60 pointer-events-none' : ''
            }`}
          >
            <input
              type="file"
              multiple
              {...folderInputProps}
              onChange={(e) => {
                if (e.target.files && e.target.files.length > 0) {
                  onUiClick?.(true);
                  onImportModFiles(e.target.files);
                }
                e.currentTarget.value = '';
              }}
              className="sr-only"
            />
            <FolderUp className="h-4 w-4" />
            {importing ? 'Сканирование...' : 'Выбрать папку мода'}
          </label>

          <label
            onClick={(e) => e.stopPropagation()}
            className={`ui-press min-h-[48px] flex items-center justify-center gap-2 rounded-full border border-white/25 bg-black px-4 py-2.5 text-xs font-semibold text-white cursor-pointer hover:border-white whitespace-nowrap ${
              importing ? 'opacity-60 pointer-events-none' : ''
            }`}
          >
            <input
              type="file"
              multiple
              onChange={(e) => {
                if (e.target.files && e.target.files.length > 0) {
                  onUiClick?.(false);
                  onImportModFiles(e.target.files);
                }
                e.currentTarget.value = '';
              }}
              className="sr-only"
            />
            <Layers className="h-4 w-4" />
            Выбрать файлы мода
          </label>
        </div>

        <p className="text-[11px] text-white/45 leading-relaxed">
          Автоматически подтягивает песни (<span className="font-mono">data/ + songs/</span>), персонажей (<span className="font-mono">characters/ + images/</span>), фоны и облегчает ПК-шейдеры под слабые телефоны.
        </p>

        {importStatus && (
          <div className="rounded-xl border border-white/30 bg-white/10 px-3.5 py-2 text-xs text-white">
            {importStatus}
          </div>
        )}

        {importError && (
          <div
            role="alert"
            className="rounded-xl border border-white/45 bg-white/10 px-3.5 py-2 text-xs text-white"
          >
            {importError}
          </div>
        )}

        <div className="space-y-1.5 max-h-[195px] overflow-y-auto mono-scroll pr-1">
          {mods.map((mod) => (
            <div
              key={mod.id}
              className="flex items-center justify-between gap-3 rounded-xl border border-white/15 bg-[#080808] px-4 py-2.5"
            >
              <div className="min-w-0">
                <div className="text-sm font-bold truncate">{mod.name}</div>
                <div className="text-[11px] font-mono text-white/50 truncate">
                  {mod.songCount} трек. · {mod.characterCount} перс. · {mod.stageCount} фон.
                </div>
                {mod.optimizedShadersCount > 0 && (
                  <div className="mt-0.5 inline-flex items-center gap-1 text-[10px] text-white/70">
                    <Zap className="h-3 w-3" />
                    Облегчено шейдеров: {mod.optimizedShadersCount}
                  </div>
                )}
              </div>
              <button
                type="button"
                aria-label={`Удалить мод ${mod.name}`}
                onClick={() => {
                  onUiClick?.(false);
                  onDeleteMod(mod.id);
                }}
                className="ui-press flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-white/45 hover:bg-white/10 hover:text-white"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}

          {mods.length === 0 && (
            <div className="rounded-xl border border-dashed border-white/15 bg-black px-4 py-5 text-center text-xs text-white/45">
              Установленных модов пока нет.
            </div>
          )}
        </div>
      </div>

      {/* Right: Stage / Background selector from installed mods */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-white/55">
            Фон сцены ({stages.length})
          </span>
        </div>

        <div className="max-h-[270px] overflow-y-auto mono-scroll space-y-1.5 pr-1">
          <button
            type="button"
            onClick={() => {
              onUiClick?.(false);
              onSelectStage(null);
            }}
            className={`ui-press-soft w-full flex items-center justify-between rounded-xl border px-4 py-2.5 text-left transition-colors ${
              activeStageId === null
                ? 'border-white bg-white text-black'
                : 'border-white/15 bg-black/85 text-white hover:border-white/40'
            }`}
          >
            <div>
              <div className="text-sm font-bold">Чистый чёрный фон</div>
              <div
                className={`text-[11px] ${
                  activeStageId === null ? 'text-black/60' : 'text-white/45'
                }`}
              >
                Минимализм и максимум FPS
              </div>
            </div>
          </button>

          {stages.map((st) => {
            const isSelected = st.id === activeStageId;
            return (
              <button
                key={st.id}
                type="button"
                onClick={() => {
                  onUiClick?.(false);
                  onSelectStage(st.id);
                }}
                className={`ui-press-soft w-full flex items-center gap-3 rounded-xl border px-4 py-2.5 text-left transition-colors ${
                  isSelected
                    ? 'border-white bg-white text-black'
                    : 'border-white/15 bg-black/85 text-white hover:border-white/40'
                }`}
              >
                <ImageIcon className="h-4 w-4 shrink-0 opacity-70" />
                <div className="min-w-0">
                  <div className="text-sm font-bold truncate">{st.name}</div>
                  <div
                    className={`text-[11px] truncate ${
                      isSelected ? 'text-black/60' : 'text-white/45'
                    }`}
                  >
                    {st.modName ?? 'Фон сцены'}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
