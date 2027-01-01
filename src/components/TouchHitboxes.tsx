import React, { useRef } from 'react';
import type { HitboxLayout, HitboxStyle, LaneIndex } from '../game/types';

interface TouchHitboxesProps {
  styleMode: HitboxStyle;
  layout: HitboxLayout;
  onLanePress: (lane: LaneIndex) => void;
  onLaneRelease: (lane: LaneIndex) => void;
}

const LANE_LABELS = ['Зона 1', 'Зона 2', 'Зона 3', 'Зона 4'] as const;

/**
 * Multi-touch pointer hitbox overlay (4 responsive horizontal lanes).
 * When styleMode === 'hidden', hitboxes are 100% invisible (zero borders, icons, or tap flash).
 */
export function TouchHitboxes({
  styleMode,
  layout,
  onLanePress,
  onLaneRelease,
}: TouchHitboxesProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const laneRefs = useRef<Array<HTMLDivElement | null>>([null, null, null, null]);
  const activePointers = useRef<Map<number, LaneIndex>>(new Map());
  const laneTouchCount = useRef<number[]>([0, 0, 0, 0]);

  const getLaneFromX = (clientX: number): LaneIndex => {
    const el = containerRef.current;
    if (!el) return 0;
    const rect = el.getBoundingClientRect();
    const rel = Math.max(0, Math.min(0.9999, (clientX - rect.left) / Math.max(1, rect.width)));
    return Math.floor(rel * 4) as LaneIndex;
  };

  const setVisualActive = (lane: LaneIndex, active: boolean) => {
    const node = laneRefs.current[lane];
    if (!node || styleMode === 'hidden') return;
    node.dataset.active = active ? 'true' : 'false';
  };

  const pressLane = (lane: LaneIndex) => {
    laneTouchCount.current[lane] += 1;
    if (laneTouchCount.current[lane] === 1) {
      setVisualActive(lane, true);
      onLanePress(lane);
    }
  };

  const releaseLane = (lane: LaneIndex) => {
    laneTouchCount.current[lane] = Math.max(0, laneTouchCount.current[lane] - 1);
    if (laneTouchCount.current[lane] === 0) {
      setVisualActive(lane, false);
      onLaneRelease(lane);
    }
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic pointer capture rejection
    }
    const lane = getLaneFromX(e.clientX);
    activePointers.current.set(e.pointerId, lane);
    pressLane(lane);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!activePointers.current.has(e.pointerId)) return;
    const prevLane = activePointers.current.get(e.pointerId)!;
    const nextLane = getLaneFromX(e.clientX);
    if (nextLane !== prevLane) {
      activePointers.current.set(e.pointerId, nextLane);
      releaseLane(prevLane);
      pressLane(nextLane);
    }
  };

  const handlePointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!activePointers.current.has(e.pointerId)) return;
    const lane = activePointers.current.get(e.pointerId)!;
    activePointers.current.delete(e.pointerId);
    releaseLane(lane);
  };

  const isHidden = styleMode === 'hidden';
  const borderClass = isHidden
    ? 'border-transparent'
    : styleMode === 'visible'
    ? 'border-white/25'
    : 'border-white/10';
  const markerClass = isHidden
    ? 'opacity-0'
    : styleMode === 'visible'
    ? 'opacity-65'
    : 'opacity-22';
  const activeBgClass = isHidden ? '' : 'data-[active=true]:bg-white/[0.06]';

  const heightClass = layout === 'bottom' ? 'h-[48vh] bottom-0 top-auto' : 'inset-0';

  return (
    <div
      ref={containerRef}
      data-testid="touch-hitboxes"
      data-hitbox-style={styleMode}
      aria-label="Сенсорные хитбоксы"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerEnd}
      onPointerCancel={handlePointerEnd}
      className={`fixed left-0 right-0 z-10 grid grid-cols-4 touch-none select-none ${heightClass}`}
    >
      {([0, 1, 2, 3] as LaneIndex[]).map((lane) => (
        <div
          key={lane}
          ref={(el) => {
            laneRefs.current[lane] = el;
          }}
          data-active="false"
          aria-label={LANE_LABELS[lane]}
          className={`relative flex items-end justify-center pb-14 border-r last:border-r-0 ${borderClass} bg-transparent ${activeBgClass}`}
        >
          {!isHidden && (
            <div className={`h-9 w-9 rounded-full border-2 border-white/60 ${markerClass}`} />
          )}
        </div>
      ))}
    </div>
  );
}
