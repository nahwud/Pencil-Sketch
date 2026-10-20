import React, { useRef, useState } from 'react';
import {
  Copy,
  FlipHorizontal2,
  Lock,
  Maximize2,
  Move,
  RotateCw,
  Trash2,
  Unlock,
} from 'lucide-react';
import { MirrorAxes } from '../types/studio';

interface Joystick2DProps {
  selectedCount: number;
  lockedSnap: boolean;
  onToggleLock: () => void;
  onScreenTranslate: (dx: number, dy: number) => void;
  onScreenScale: (sx: number, sy: number) => void;
  onScreenRotate: (angleRad: number) => void;
  onDuplicate: () => void;
  onSymmetricDuplicate: (axes: MirrorAxes) => void;
  onDeleteSelected: () => void;
  show3DGizmo: boolean;
  onToggle3DGizmo: () => void;
}

export const Joystick2D: React.FC<Joystick2DProps> = ({
  selectedCount,
  lockedSnap,
  onToggleLock,
  onScreenTranslate,
  onScreenScale,
  onScreenRotate,
  onDuplicate,
  onSymmetricDuplicate,
  onDeleteSelected,
  show3DGizmo,
  onToggle3DGizmo,
}) => {
  const [puckOffset, setPuckOffset] = useState<{ x: number; y: number }>({
    x: 0,
    y: 0,
  });
  const dragStartRef = useRef<{ x: number; y: number } | null>(null);

  const handlePuckPointerDown = (e: React.PointerEvent) => {
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    dragStartRef.current = { x: e.clientX, y: e.clientY };
  };

  const handlePuckPointerMove = (e: React.PointerEvent) => {
    if (!dragStartRef.current) return;
    let dx = e.clientX - dragStartRef.current.x;
    let dy = e.clientY - dragStartRef.current.y;

    if (lockedSnap) {
      // 4-way cardinal lock
      if (Math.abs(dx) > Math.abs(dy)) {
        dy = 0;
      } else {
        dx = 0;
      }
    }

    const clampedX = Math.max(-28, Math.min(28, dx));
    const clampedY = Math.max(-28, Math.min(28, dy));
    setPuckOffset({ x: clampedX, y: clampedY });

    onScreenTranslate(dx * 0.015, -dy * 0.015);
    dragStartRef.current = { x: e.clientX, y: e.clientY };
  };

  const handlePuckPointerUp = (e: React.PointerEvent) => {
    dragStartRef.current = null;
    setPuckOffset({ x: 0, y: 0 });
    try {
      (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  };

  const rotStepDeg = lockedSnap ? 15 : 5;
  const rotStepRad = (rotStepDeg * Math.PI) / 180;

  return (
    <div
      className="flex items-center gap-3 px-3.5 py-2 bg-[#121622] border border-slate-700/80 rounded-xl shadow-xl"
      role="region"
      aria-label="2D Screen-Space Joystick & Selection Transform"
    >
      {/* Left: Selection count & Lock toggle */}
      <div className="flex flex-col gap-1 pr-2 border-r border-slate-800">
        <div className="text-[11px] font-mono-tabular text-slate-400">
          {selectedCount} Selected
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onToggleLock}
            title="Lock 4-way movement, uniform scale, and 15° rotation snap"
            className={`flex items-center gap-1 px-2 py-1 rounded text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              lockedSnap
                ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                : 'bg-slate-800/80 text-slate-300 hover:bg-slate-700'
            }`}
          >
            {lockedSnap ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
            <span>{lockedSnap ? 'Snap 15°' : 'Free'}</span>
          </button>
          <button
            type="button"
            onClick={onToggle3DGizmo}
            className={`px-2 py-1 rounded text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              show3DGizmo
                ? 'bg-sky-500/20 text-sky-300 border border-sky-500/40'
                : 'bg-slate-800/80 text-slate-300 hover:bg-slate-700'
            }`}
          >
            3D Gizmo
          </button>
        </div>
      </div>

      {/* Center: Interactive 2D Screen-Space Translation Puck */}
      <div className="flex items-center gap-2">
        <div
          onPointerDown={handlePuckPointerDown}
          onPointerMove={handlePuckPointerMove}
          onPointerUp={handlePuckPointerUp}
          aria-label="2D Screen Translation Joystick"
          role="slider"
          aria-valuenow={Math.round(puckOffset.x)}
          tabIndex={0}
          className="relative w-14 h-14 rounded-full bg-slate-900 border border-slate-700 flex items-center justify-center cursor-grab active:cursor-grabbing select-none"
        >
          {/* Cardinal Crosshairs */}
          <div className="absolute inset-x-2 h-px bg-slate-800 pointer-events-none" />
          <div className="absolute inset-y-2 w-px bg-slate-800 pointer-events-none" />
          {/* Draggable Thumb Puck */}
          <div
            style={{
              transform: `translate(${puckOffset.x}px, ${puckOffset.y}px)`,
            }}
            className="w-6 h-6 rounded-full bg-amber-400 text-slate-950 flex items-center justify-center shadow-md pointer-events-none"
          >
            <Move className="w-3.5 h-3.5" />
          </div>
        </div>

        {/* Scale & Spin Controls */}
        <div className="grid grid-cols-2 gap-1">
          <button
            type="button"
            onClick={() => onScreenScale(1.1, lockedSnap ? 1.1 : 1.0)}
            className="flex items-center justify-center gap-1 px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-xs text-slate-200 whitespace-nowrap shrink-0"
            title="Scale Up"
          >
            <Maximize2 className="w-3 h-3 text-sky-400" />
            <span>Scale +</span>
          </button>
          <button
            type="button"
            onClick={() => onScreenScale(0.9, lockedSnap ? 0.9 : 1.0)}
            className="flex items-center justify-center gap-1 px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-xs text-slate-200 whitespace-nowrap shrink-0"
            title="Scale Down"
          >
            <Maximize2 className="w-3 h-3 text-slate-400" />
            <span>Scale -</span>
          </button>
          <button
            type="button"
            onClick={() => onScreenRotate(-rotStepRad)}
            className="flex items-center justify-center gap-1 px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-xs text-slate-200 whitespace-nowrap shrink-0"
            title={`Rotate Counter-Clockwise (${rotStepDeg}°)`}
          >
            <RotateCw className="w-3 h-3 -scale-x-100 text-amber-400" />
            <span>-{rotStepDeg}°</span>
          </button>
          <button
            type="button"
            onClick={() => onScreenRotate(rotStepRad)}
            className="flex items-center justify-center gap-1 px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-xs text-slate-200 whitespace-nowrap shrink-0"
            title={`Rotate Clockwise (${rotStepDeg}°)`}
          >
            <RotateCw className="w-3 h-3 text-amber-400" />
            <span>+{rotStepDeg}°</span>
          </button>
        </div>
      </div>

      {/* Right: Duplicate, Symmetrical Duplicate & Delete */}
      <div className="flex items-center gap-1.5 pl-2 border-l border-slate-800">
        <button
          type="button"
          onClick={onDuplicate}
          className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 whitespace-nowrap shrink-0"
          title="Duplicate Selection"
        >
          <Copy className="w-3.5 h-3.5 text-slate-300" />
          <span>Duplicate</span>
        </button>
        <button
          type="button"
          onClick={() => onSymmetricDuplicate({ x: true, y: false, z: false })}
          className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-rose-300 whitespace-nowrap shrink-0"
          title="Symmetrical Duplicate across X Axis"
        >
          <FlipHorizontal2 className="w-3.5 h-3.5 text-rose-400" />
          <span>Sym X</span>
        </button>
        <button
          type="button"
          onClick={() => onSymmetricDuplicate({ x: false, y: false, z: true })}
          className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-sky-300 whitespace-nowrap shrink-0"
          title="Symmetrical Duplicate across Z Axis"
        >
          <FlipHorizontal2 className="w-3.5 h-3.5 text-sky-400" />
          <span>Sym Z</span>
        </button>
        <button
          type="button"
          onClick={onDeleteSelected}
          aria-label="Delete Selected Curves"
          className="p-1.5 rounded-lg bg-rose-950/60 hover:bg-rose-900/80 text-rose-300 transition-colors"
          title="Delete Selection"
        >
          <Trash2 className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};
