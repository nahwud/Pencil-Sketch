import React, { useRef, useState } from 'react';
import { Pipette, Upload, X } from 'lucide-react';

interface FloatingClipboardProps {
  visible: boolean;
  onClose: () => void;
  onPickColor: (hex: string) => void;
  onSpawnImageGuidePlane: (dataUrl: string, name: string) => void;
}

const REFERENCE_PALETTE_SWATCHES = [
  { name: 'Safety Orange', hex: '#FF6B2B' },
  { name: 'Aero Cyan', hex: '#38BDF8' },
  { name: 'Solar Amber', hex: '#F59E0B' },
  { name: 'Titanium White', hex: '#F8FAFC' },
  { name: 'Neon Mint', hex: '#10B981' },
  { name: 'Crimson Tail', hex: '#F43F5E' },
];

export const FloatingClipboard: React.FC<FloatingClipboardProps> = ({
  visible,
  onClose,
  onPickColor,
  onSpawnImageGuidePlane,
}) => {
  const [pos, setPos] = useState({ x: 24, y: 72 });
  const [customImg, setCustomImg] = useState<string | null>(null);
  const dragRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(
    null
  );
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  if (!visible) return null;

  const handleHeaderDown = (e: React.PointerEvent) => {
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    dragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origX: pos.x,
      origY: pos.y,
    };
  };

  const handleHeaderMove = (e: React.PointerEvent) => {
    if (!dragRef.current) return;
    setPos({
      x: Math.max(12, Math.min(window.innerWidth - 280, dragRef.current.origX + (e.clientX - dragRef.current.startX))),
      y: Math.max(56, Math.min(window.innerHeight - 240, dragRef.current.origY + (e.clientY - dragRef.current.startY))),
    });
  };

  const handleHeaderUp = () => {
    dragRef.current = null;
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setCustomImg(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const sendBlueprintTo3DStage = () => {
    // Generate a crisp procedural orthographic blueprint data URL if no custom image is loaded
    if (customImg) {
      onSpawnImageGuidePlane(customImg, 'Imported Reference Sheet');
      return;
    }
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 512;
    const ctx = c.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#0F172A';
      ctx.fillRect(0, 0, 512, 512);
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.28)';
      ctx.lineWidth = 1;
      for (let i = 0; i <= 512; i += 32) {
        ctx.beginPath();
        ctx.moveTo(i, 0);
        ctx.lineTo(i, 512);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(0, i);
        ctx.lineTo(512, i);
        ctx.stroke();
      }
      ctx.strokeStyle = '#FF6B2B';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(256, 256, 150, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = '#38BDF8';
      ctx.beginPath();
      ctx.moveTo(64, 256);
      ctx.bezierCurveTo(180, 110, 332, 110, 448, 256);
      ctx.bezierCurveTo(332, 340, 180, 340, 64, 256);
      ctx.stroke();
    }
    onSpawnImageGuidePlane(c.toDataURL('image/png'), 'Aero Orthographic Blueprint');
  };

  return (
    <aside
      style={{ transform: `translate3d(${pos.x}px, ${pos.y}px, 0)` }}
      className="fixed top-0 left-0 z-20 w-72 bg-[#121622] border border-slate-700/90 rounded-xl shadow-2xl overflow-hidden"
      aria-label="Floating 2D Reference Clipboard"
    >
      <div
        onPointerDown={handleHeaderDown}
        onPointerMove={handleHeaderMove}
        onPointerUp={handleHeaderUp}
        className="flex items-center justify-between px-3.5 py-2.5 bg-slate-900/90 border-b border-slate-800 cursor-move"
      >
        <span className="text-xs font-semibold text-slate-200">
          2D Reference Clipboard
        </span>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="p-1 rounded hover:bg-slate-800 text-slate-300"
            title="Upload 2D Reference Image"
            aria-label="Upload 2D Reference Image"
          >
            <Upload className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-white"
            aria-label="Close Reference Clipboard"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          onChange={handleFileUpload}
          className="hidden"
        />
      </div>

      {/* Blueprint Preview Surface */}
      <div className="p-3 space-y-3">
        <div className="relative h-36 rounded-lg bg-[#0A0E1A] border border-slate-800 overflow-hidden flex items-center justify-center">
          {customImg ? (
            <img
              src={customImg}
              alt="Loaded 2D Reference"
              referrerPolicy="no-referrer"
              className="w-full h-full object-contain"
            />
          ) : (
            <svg
              viewBox="0 0 240 130"
              className="w-full h-full"
              aria-label="Aero Concept Orthographic Reference"
            >
              <defs>
                <pattern
                  id="refGrid"
                  width="20"
                  height="20"
                  patternUnits="userSpaceOnUse"
                >
                  <path
                    d="M 20 0 L 0 0 0 20"
                    fill="none"
                    stroke="rgba(56,189,248,0.14)"
                    strokeWidth="0.75"
                  />
                </pattern>
              </defs>
              <rect width="240" height="130" fill="url(#refGrid)" />
              <path
                d="M 25 85 C 65 30, 175 30, 215 85 C 175 100, 65 100, 25 85 Z"
                fill="rgba(56,189,248,0.08)"
                stroke="#38BDF8"
                strokeWidth="1.75"
              />
              <path
                d="M 55 82 C 90 46, 150 46, 185 82"
                fill="none"
                stroke="#FF6B2B"
                strokeWidth="2"
              />
              <circle
                cx="75"
                cy="86"
                r="14"
                fill="none"
                stroke="#F59E0B"
                strokeWidth="1.5"
              />
              <circle
                cx="165"
                cy="86"
                r="14"
                fill="none"
                stroke="#F59E0B"
                strokeWidth="1.5"
              />
              <text
                x="12"
                y="18"
                fill="#94A3B8"
                fontSize="8"
                fontFamily="monospace"
              >
                ORTHO PROFILE · SCALE 1:10
              </text>
            </svg>
          )}
        </div>

        {/* Eyedropper Quick Swatch Sampler */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-[11px] text-slate-400">
            <span className="flex items-center gap-1">
              <Pipette className="w-3 h-3 text-amber-400" />
              Sample Reference Color
            </span>
            <span>Tap Swatch</span>
          </div>
          <div className="grid grid-cols-6 gap-1.5">
            {REFERENCE_PALETTE_SWATCHES.map((s) => (
              <button
                key={s.hex}
                type="button"
                onClick={() => onPickColor(s.hex)}
                style={{ backgroundColor: s.hex }}
                title={`Sample ${s.name} (${s.hex})`}
                aria-label={`Sample ${s.name}`}
                className="h-6 rounded border border-white/20 hover:scale-105 transition-transform"
              />
            ))}
          </div>
        </div>

        <button
          type="button"
          onClick={sendBlueprintTo3DStage}
          className="w-full py-1.5 px-3 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-sky-300 border border-slate-700 transition-colors whitespace-nowrap"
        >
          Project as 3D Reference Plane
        </button>
      </div>
    </aside>
  );
};
