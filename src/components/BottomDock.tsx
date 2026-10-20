import React, { useState } from 'react';
import {
  Box,
  ChevronDown,
  ChevronUp,
  Compass,
  Compass as GuideIcon,
  Eraser,
  LassoSelect,
  PenTool,
  Pipette,
  Redo2,
  Sparkles,
  Syringe,
  Undo2,
  Waves,
} from 'lucide-react';
import {
  BrushTipType,
  Guide3D,
  GuideCreationMode,
  GuideType,
  LiquifyMode,
  MaterialShaderType,
  MirrorAxes,
  PatternSettings,
  PerfectViewName,
  ProceduralPatternType,
  ShapeAssistType,
  ToolMode,
} from '../types/studio';

interface BottomDockProps {
  toolMode: ToolMode;
  onSelectToolMode: (m: ToolMode) => void;
  // Brush & Stroke attributes
  brushType: BrushTipType;
  onChangeBrushType: (b: BrushTipType) => void;
  brushSize: number;
  onChangeBrushSize: (s: number) => void;
  brushOpacity: number;
  onChangeBrushOpacity: (o: number) => void;
  strokeStability: number;
  onChangeStrokeStability: (s: number) => void;
  brushColor: string;
  onChangeBrushColor: (c: string) => void;
  materialShader: MaterialShaderType;
  onChangeMaterialShader: (m: MaterialShaderType) => void;
  pattern: PatternSettings;
  onChangePattern: (p: PatternSettings) => void;
  shapeAssist: ShapeAssistType;
  onChangeShapeAssist: (s: ShapeAssistType) => void;
  mirrorAxes: MirrorAxes;
  onChangeMirrorAxes: (a: MirrorAxes) => void;
  // Guide controls
  guideCreationMode: GuideCreationMode;
  onChangeGuideCreationMode: (m: GuideCreationMode) => void;
  activeGuide: Guide3D | null;
  onChangeGuideOpacity: (opacity: number) => void;
  onChangeGuideSegments: (segments: number) => void;
  onChangeGuideTension: (tension: number) => void;
  onSpawnPrimitiveGuide: (type: GuideType) => void;
  onBuildLoftFromSelection: () => void;
  onCloseGuide: () => void;
  selectedStrokeCount: number;
  // Liquify controls
  liquifyMode: LiquifyMode;
  onChangeLiquifyMode: (m: LiquifyMode) => void;
  liquifyRadius: number;
  onChangeLiquifyRadius: (r: number) => void;
  liquifyStrength: number;
  onChangeLiquifyStrength: (s: number) => void;
  onLiquifyCompareHold: (holding: boolean) => void;
  onLiquifyUndoAll: () => void;
  onLiquifyApply: () => void;
  // Camera & History
  isOrtho: boolean;
  onToggleOrtho: () => void;
  fovMm: number;
  onChangeFovMm: (mm: number) => void;
  onSnapPerfectView: (view?: PerfectViewName) => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
}

const QUICK_COLORS = [
  '#FF6B2B',
  '#38BDF8',
  '#F59E0B',
  '#F8FAFC',
  '#10B981',
  '#F43F5E',
  '#A855F7',
  '#64748B',
];

export const BottomDock: React.FC<BottomDockProps> = ({
  toolMode,
  onSelectToolMode,
  brushType,
  onChangeBrushType,
  brushSize,
  onChangeBrushSize,
  brushOpacity,
  onChangeBrushOpacity,
  strokeStability,
  onChangeStrokeStability,
  brushColor,
  onChangeBrushColor,
  materialShader,
  onChangeMaterialShader,
  pattern,
  onChangePattern,
  shapeAssist,
  onChangeShapeAssist,
  mirrorAxes,
  onChangeMirrorAxes,
  guideCreationMode,
  onChangeGuideCreationMode,
  activeGuide,
  onChangeGuideOpacity,
  onChangeGuideSegments,
  onChangeGuideTension,
  onSpawnPrimitiveGuide,
  onBuildLoftFromSelection,
  onCloseGuide,
  selectedStrokeCount,
  liquifyMode,
  onChangeLiquifyMode,
  liquifyRadius,
  onChangeLiquifyRadius,
  liquifyStrength,
  onChangeLiquifyStrength,
  onLiquifyCompareHold,
  onLiquifyUndoAll,
  onLiquifyApply,
  isOrtho,
  onToggleOrtho,
  fovMm,
  onChangeFovMm,
  onSnapPerfectView,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
}) => {
  const [collapsed, setCollapsed] = useState(false);
  const [showPatternDrawer, setShowPatternDrawer] = useState(false);

  const handleEraseButtonClick = () => {
    // Tapping Eraser a second time enables Vacuum mode (whole curve delete on contact)
    if (toolMode === 'erase') {
      onSelectToolMode('vacuum');
    } else if (toolMode === 'vacuum') {
      onSelectToolMode('erase');
    } else {
      onSelectToolMode('erase');
    }
  };

  return (
    <div
      className="fixed bottom-3 left-1/2 -translate-x-1/2 z-30 flex flex-col items-center max-w-[min(1160px,96vw)] w-full pointer-events-none"
      role="region"
      aria-label="Studio Bottom Control Dock"
    >
      {/* Collapse / Expand Cinema Toggle Pill */}
      <div className="flex items-center gap-2 mb-1 pointer-events-auto">
        <button
          type="button"
          onClick={() => setCollapsed((c) => !c)}
          className="flex items-center gap-1.5 px-3 py-1 rounded-t-lg bg-[#111520] border border-b-0 border-slate-700/90 text-[11px] font-medium text-slate-300 hover:text-white transition-colors whitespace-nowrap shrink-0"
        >
          {collapsed ? (
            <>
              <ChevronUp className="w-3.5 h-3.5 text-amber-400" />
              <span>Show Controls</span>
            </>
          ) : (
            <>
              <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
              <span>Hide Controls</span>
            </>
          )}
        </button>
      </div>

      {!collapsed && (
        <div className="w-full bg-[#111520] border border-slate-700/90 rounded-2xl shadow-2xl p-2.5 sm:p-3 space-y-2 pointer-events-auto">
          {/* ROW 1: Primary Tool Modes + Guide Opacity + Camera & Undo/Redo */}
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-800/90 overflow-x-auto">
            {/* Primary Tool Selector */}
            <div
              className="flex items-center gap-1 bg-slate-950 p-1 rounded-xl shrink-0"
              role="toolbar"
              aria-label="Primary 3D Tools"
            >
              <button
                type="button"
                onClick={() => onSelectToolMode('draw')}
                className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  toolMode === 'draw'
                    ? 'bg-amber-400 text-slate-950'
                    : 'text-slate-300 hover:text-white hover:bg-slate-800/70'
                }`}
              >
                <PenTool className="w-3.5 h-3.5" />
                <span>Draw 3D</span>
              </button>

              <button
                type="button"
                onClick={() => onSelectToolMode('guide')}
                className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  toolMode === 'guide'
                    ? 'bg-sky-400 text-slate-950'
                    : 'text-slate-300 hover:text-white hover:bg-slate-800/70'
                }`}
              >
                <GuideIcon className="w-3.5 h-3.5" />
                <span>3D Guide</span>
              </button>

              <button
                type="button"
                onClick={handleEraseButtonClick}
                title="Tap once for Split Eraser; tap again for Vacuum (whole curve delete)"
                className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  toolMode === 'erase'
                    ? 'bg-rose-500 text-white'
                    : toolMode === 'vacuum'
                    ? 'bg-purple-500 text-white'
                    : 'text-slate-300 hover:text-white hover:bg-slate-800/70'
                }`}
              >
                <Eraser className="w-3.5 h-3.5" />
                <span>{toolMode === 'vacuum' ? 'Vacuum' : 'Erase'}</span>
              </button>

              <button
                type="button"
                onClick={() => onSelectToolMode('select')}
                className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  toolMode === 'select'
                    ? 'bg-amber-400 text-slate-950'
                    : 'text-slate-300 hover:text-white hover:bg-slate-800/70'
                }`}
              >
                <LassoSelect className="w-3.5 h-3.5" />
                <span>Select</span>
              </button>

              <button
                type="button"
                onClick={() => onSelectToolMode('liquify')}
                className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  toolMode === 'liquify'
                    ? 'bg-emerald-400 text-slate-950'
                    : 'text-slate-300 hover:text-white hover:bg-slate-800/70'
                }`}
              >
                <Waves className="w-3.5 h-3.5" />
                <span>3D Liquify</span>
              </button>

              <button
                type="button"
                onClick={() => onSelectToolMode('eyedropper')}
                title="Eyedropper: sample Hex/HSV color from any stroke"
                className={`flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  toolMode === 'eyedropper'
                    ? 'bg-amber-400 text-slate-950 font-semibold'
                    : 'text-slate-300 hover:text-white hover:bg-slate-800/70'
                }`}
              >
                <Pipette className="w-3.5 h-3.5" />
                <span>Color</span>
              </button>

              <button
                type="button"
                onClick={() => onSelectToolMode('injector')}
                title="Injector: sample all brush, shader, and pattern attributes from an existing curve"
                className={`flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  toolMode === 'injector'
                    ? 'bg-amber-400 text-slate-950 font-semibold'
                    : 'text-slate-300 hover:text-white hover:bg-slate-800/70'
                }`}
              >
                <Syringe className="w-3.5 h-3.5" />
                <span>Injector</span>
              </button>
            </div>

            {/* Always-Accessible Active 3D Guide Opacity Slider */}
            {activeGuide && (
              <div className="flex items-center gap-2 px-2.5 py-1 rounded-xl bg-slate-950/90 border border-slate-800 shrink-0">
                <span className="text-[11px] font-medium text-sky-300 whitespace-nowrap">
                  Guide Opacity
                </span>
                <input
                  type="range"
                  aria-label="3D Guide Opacity"
                  min={0}
                  max={1}
                  step={0.02}
                  value={activeGuide.opacity}
                  onChange={(e) => onChangeGuideOpacity(Number(e.target.value))}
                  className="w-16 accent-sky-400"
                />
                <span className="text-[11px] font-mono-tabular text-slate-300 w-8">
                  {Math.round(activeGuide.opacity * 100)}%
                </span>
              </div>
            )}

            {/* Camera Perfect View Snap, Ortho/Persp, FOV & Undo/Redo */}
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => onSnapPerfectView()}
                title="Snap to nearest orthographic Perfect View (or Double-Tap background)"
                className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 whitespace-nowrap shrink-0"
              >
                <Compass className="w-3.5 h-3.5 text-sky-400" />
                <span>Perfect View</span>
              </button>

              <button
                type="button"
                onClick={onToggleOrtho}
                className="px-2 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-mono-tabular text-slate-200 whitespace-nowrap shrink-0"
                title="Toggle Perspective / Orthographic Projection"
              >
                {isOrtho ? 'ORTHO' : `${fovMm}mm`}
              </button>

              <input
                type="range"
                aria-label="Camera Focal Length (10mm to 500mm)"
                min={10}
                max={500}
                value={fovMm}
                onChange={(e) => onChangeFovMm(Number(e.target.value))}
                className="w-14 accent-amber-400 hidden lg:block"
                title={`Focal Length: ${fovMm}mm`}
              />

              <div className="flex items-center gap-1 pl-1 border-l border-slate-800">
                <button
                  type="button"
                  disabled={!canUndo}
                  onClick={onUndo}
                  aria-label="Undo"
                  className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 disabled:opacity-30"
                >
                  <Undo2 className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  disabled={!canRedo}
                  onClick={onRedo}
                  aria-label="Redo"
                  className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 disabled:opacity-30"
                >
                  <Redo2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>

          {/* ROW 2: Context-Specific Controls for Active Tool */}
          {(toolMode === 'draw' ||
            toolMode === 'erase' ||
            toolMode === 'vacuum' ||
            toolMode === 'eyedropper' ||
            toolMode === 'injector') && (
            <div className="flex items-center justify-between gap-2 text-xs overflow-x-auto pb-0.5">
              {/* Brush Tip: Pointed vs Chisel */}
              <div className="flex items-center gap-1 bg-slate-950 p-1 rounded-lg shrink-0">
                <button
                  type="button"
                  onClick={() => onChangeBrushType('pointed')}
                  className={`px-2 py-1 rounded text-xs font-medium whitespace-nowrap shrink-0 ${
                    brushType === 'pointed'
                      ? 'bg-slate-800 text-amber-300 font-semibold'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Pointed Tube
                </button>
                <button
                  type="button"
                  onClick={() => onChangeBrushType('chisel')}
                  className={`px-2 py-1 rounded text-xs font-medium whitespace-nowrap shrink-0 ${
                    brushType === 'chisel'
                      ? 'bg-slate-800 text-amber-300 font-semibold'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Flat Chisel
                </button>
              </div>

              {/* Size (1mm - 300mm), Opacity & Stability */}
              <div className="flex items-center gap-2.5 shrink-0">
                <label className="flex items-center gap-1">
                  <span className="text-[11px] text-slate-400">Size</span>
                  <input
                    type="range"
                    aria-label="Brush Size (1mm to 300mm)"
                    min={1}
                    max={300}
                    value={brushSize}
                    onChange={(e) => onChangeBrushSize(Number(e.target.value))}
                    className="w-16 accent-amber-400"
                  />
                  <span className="font-mono-tabular text-[11px] text-slate-200 w-9">
                    {brushSize}mm
                  </span>
                </label>

                <label className="flex items-center gap-1">
                  <span className="text-[11px] text-slate-400">Opacity</span>
                  <input
                    type="range"
                    aria-label="Brush Opacity"
                    min={0.05}
                    max={1}
                    step={0.05}
                    value={brushOpacity}
                    onChange={(e) =>
                      onChangeBrushOpacity(Number(e.target.value))
                    }
                    className="w-14 accent-amber-400"
                  />
                  <span className="font-mono-tabular text-[11px] text-slate-200 w-8">
                    {Math.round(brushOpacity * 100)}%
                  </span>
                </label>

                <label className="hidden xl:flex items-center gap-1">
                  <span className="text-[11px] text-slate-400">Stabilize</span>
                  <input
                    type="range"
                    aria-label="Stable Strokes Smoothing"
                    min={0}
                    max={0.95}
                    step={0.05}
                    value={strokeStability}
                    onChange={(e) =>
                      onChangeStrokeStability(Number(e.target.value))
                    }
                    className="w-12 accent-sky-400"
                  />
                </label>
              </div>

              {/* Color Swatches */}
              <div className="flex items-center gap-1 shrink-0">
                {QUICK_COLORS.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    onClick={() => onChangeBrushColor(hex)}
                    style={{ backgroundColor: hex }}
                    aria-label={`Select Color ${hex}`}
                    className={`w-4.5 h-4.5 rounded-full border transition-transform ${
                      brushColor.toLowerCase() === hex.toLowerCase()
                        ? 'border-white scale-115 ring-2 ring-amber-400/50'
                        : 'border-white/20 hover:scale-105'
                    }`}
                  />
                ))}
                <input
                  type="color"
                  aria-label="Custom Brush Color"
                  value={brushColor}
                  onChange={(e) => onChangeBrushColor(e.target.value)}
                  className="w-5 h-5 rounded bg-transparent cursor-pointer"
                />
              </div>

              {/* Material Shader & Pattern Button */}
              <div className="flex items-center gap-1.5 shrink-0">
                <select
                  aria-label="Material Shader"
                  value={materialShader}
                  onChange={(e) =>
                    onChangeMaterialShader(e.target.value as MaterialShaderType)
                  }
                  className="px-2 py-1 rounded-lg bg-slate-900 border border-slate-700 text-xs text-slate-200"
                >
                  <option value="shaded">Shaded</option>
                  <option value="shadeless">Shadeless</option>
                  <option value="glow">Glow (Bloom)</option>
                  <option value="cutout">Cutout Mask</option>
                </select>

                <button
                  type="button"
                  onClick={() => setShowPatternDrawer((v) => !v)}
                  className={`flex items-center gap-1 px-2 py-1 rounded-lg border text-xs font-medium whitespace-nowrap shrink-0 ${
                    pattern.type !== 'none' || showPatternDrawer
                      ? 'bg-amber-400/15 border-amber-400/50 text-amber-300'
                      : 'bg-slate-900 border-slate-700 text-slate-300'
                  }`}
                >
                  <Sparkles className="w-3 h-3" />
                  <span>Pattern: {pattern.type}</span>
                </button>
              </div>

              {/* Shape Assist & Live Mirror X/Y/Z */}
              <div className="flex items-center gap-1.5 shrink-0">
                <select
                  aria-label="Draw Shape Assistance"
                  value={shapeAssist}
                  onChange={(e) =>
                    onChangeShapeAssist(e.target.value as ShapeAssistType)
                  }
                  className="px-2 py-1 rounded-lg bg-slate-900 border border-slate-700 text-xs text-slate-200"
                >
                  <option value="off">Shape: Freehand</option>
                  <option value="auto">Shape: Auto Snap</option>
                  <option value="line">Shape: Straight Line</option>
                  <option value="arc">Shape: Smooth Arc</option>
                  <option value="curve">Shape: Spline Curve</option>
                  <option value="circle">Shape: Circle</option>
                </select>

                <div
                  className="flex items-center gap-1 bg-slate-950 p-1 rounded-lg shrink-0"
                  role="group"
                  aria-label="Live Mirror Axes"
                >
                  <span className="text-[11px] text-slate-400 px-1">Mirror</span>
                  {(['x', 'y', 'z'] as const).map((axis) => {
                    const active = mirrorAxes[axis];
                    const activeColor =
                      axis === 'x'
                        ? 'bg-rose-500 text-white'
                        : axis === 'y'
                        ? 'bg-emerald-500 text-slate-950'
                        : 'bg-sky-500 text-slate-950';
                    return (
                      <button
                        key={axis}
                        type="button"
                        onClick={() =>
                          onChangeMirrorAxes({
                            ...mirrorAxes,
                            [axis]: !active,
                          })
                        }
                        className={`px-1.5 py-0.5 rounded text-[11px] font-bold uppercase transition-colors ${
                          active
                            ? activeColor
                            : 'text-slate-400 hover:bg-slate-800'
                        }`}
                      >
                        {axis}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* Optional Procedural Pattern Tuning Bar */}
          {showPatternDrawer && toolMode === 'draw' && (
            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-800/80 text-xs">
              <div className="flex items-center gap-1 bg-slate-950 p-1 rounded-lg">
                {(
                  [
                    'none',
                    'dot',
                    'line',
                    'cross',
                    'terrazzo',
                    'stippled',
                  ] as ProceduralPatternType[]
                ).map((pt) => (
                  <button
                    key={pt}
                    type="button"
                    onClick={() => onChangePattern({ ...pattern, type: pt })}
                    className={`px-2.5 py-1 rounded capitalize text-xs font-medium whitespace-nowrap ${
                      pattern.type === pt
                        ? 'bg-amber-400 text-slate-950 font-semibold'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    {pt}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-4">
                <label className="flex items-center gap-1.5">
                  <span className="text-[11px] text-slate-400">Intensity</span>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={pattern.intensity}
                    onChange={(e) =>
                      onChangePattern({
                        ...pattern,
                        intensity: Number(e.target.value),
                      })
                    }
                    className="w-20 accent-amber-400"
                  />
                </label>
                <label className="flex items-center gap-1.5">
                  <span className="text-[11px] text-slate-400">Angle</span>
                  <input
                    type="range"
                    min={0}
                    max={360}
                    value={pattern.angle}
                    onChange={(e) =>
                      onChangePattern({
                        ...pattern,
                        angle: Number(e.target.value),
                      })
                    }
                    className="w-20 accent-amber-400"
                  />
                  <span className="font-mono-tabular text-[11px] text-slate-300 w-8">
                    {pattern.angle}°
                  </span>
                </label>
                <label className="flex items-center gap-1.5">
                  <span className="text-[11px] text-slate-400">Contrast</span>
                  <input
                    type="range"
                    min={0.2}
                    max={2.5}
                    step={0.1}
                    value={pattern.contrast}
                    onChange={(e) =>
                      onChangePattern({
                        ...pattern,
                        contrast: Number(e.target.value),
                      })
                    }
                    className="w-20 accent-amber-400"
                  />
                </label>
              </div>
            </div>
          )}

          {/* GUIDE CREATION MODE CONTROLS */}
          {toolMode === 'guide' && (
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-1 bg-slate-950 p-1 rounded-lg">
                <button
                  type="button"
                  onClick={() => onChangeGuideCreationMode('draw_guide')}
                  className={`px-2.5 py-1 rounded font-medium whitespace-nowrap shrink-0 ${
                    guideCreationMode === 'draw_guide'
                      ? 'bg-sky-400 text-slate-950 font-semibold'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  1. Draw Extrude Guide
                </button>
                <button
                  type="button"
                  onClick={() => onChangeGuideCreationMode('bend_guide')}
                  className={`px-2.5 py-1 rounded font-medium whitespace-nowrap shrink-0 ${
                    guideCreationMode === 'bend_guide'
                      ? 'bg-amber-400 text-slate-950 font-semibold'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  2. Sweep / Bend Guide
                </button>
                <button
                  type="button"
                  onClick={() => onChangeGuideCreationMode('loft_guide')}
                  className={`px-2.5 py-1 rounded font-medium whitespace-nowrap shrink-0 ${
                    guideCreationMode === 'loft_guide'
                      ? 'bg-emerald-400 text-slate-950 font-semibold'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  3. Loft Curves
                </button>
                <button
                  type="button"
                  onClick={() => onChangeGuideCreationMode('primitive_guide')}
                  className={`px-2.5 py-1 rounded font-medium whitespace-nowrap shrink-0 ${
                    guideCreationMode === 'primitive_guide'
                      ? 'bg-purple-400 text-slate-950 font-semibold'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  4. Primitive Guides
                </button>
              </div>

              {guideCreationMode === 'draw_guide' && (
                <span className="text-[11px] text-slate-300">
                  Draw any 2D stroke on screen to extrude a translucent 3D Guide
                  perpendicular to your view (with orange origin baseline).
                </span>
              )}

              {guideCreationMode === 'bend_guide' && (
                <span className="text-[11px] text-amber-300">
                  Draw a secondary path starting from the orange baseline to
                  sweep/bend the active 3D Guide along your curve.
                </span>
              )}

              {guideCreationMode === 'loft_guide' && (
                <div className="flex items-center gap-3">
                  <label className="flex items-center gap-1.5">
                    <span className="text-[11px] text-slate-300">
                      Loft Tension
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={activeGuide?.tension ?? 0.5}
                      onChange={(e) =>
                        onChangeGuideTension(Number(e.target.value))
                      }
                      className="w-24 accent-emerald-400"
                    />
                    <span className="font-mono-tabular text-[11px] text-slate-300">
                      {Math.round((activeGuide?.tension ?? 0.5) * 100)}%
                    </span>
                  </label>
                  <button
                    type="button"
                    onClick={onBuildLoftFromSelection}
                    className="px-3 py-1 rounded-lg bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-semibold whitespace-nowrap shrink-0"
                  >
                    Loft {selectedStrokeCount >= 2 ? `${selectedStrokeCount} Selected` : 'Scene Ribs'}
                  </button>
                </div>
              )}

              {guideCreationMode === 'primitive_guide' && (
                <div className="flex items-center gap-2">
                  {(['cube', 'pyramid', 'sphere', 'tube'] as GuideType[]).map(
                    (prim) => (
                      <button
                        key={prim}
                        type="button"
                        onClick={() => onSpawnPrimitiveGuide(prim)}
                        className={`flex items-center gap-1 px-2.5 py-1 rounded-lg border capitalize whitespace-nowrap shrink-0 ${
                          activeGuide?.type === prim
                            ? 'bg-purple-500/20 border-purple-400 text-purple-200 font-semibold'
                            : 'bg-slate-900 border-slate-700 text-slate-300 hover:bg-slate-800'
                        }`}
                      >
                        <Box className="w-3 h-3" />
                        <span>{prim}</span>
                      </button>
                    )
                  )}
                  <label className="flex items-center gap-1.5 pl-2 border-l border-slate-800">
                    <span className="text-[11px] text-slate-400">Segments</span>
                    <input
                      type="range"
                      aria-label="Primitive Guide Segments"
                      min={3}
                      max={48}
                      value={activeGuide?.segments ?? 16}
                      onChange={(e) =>
                        onChangeGuideSegments(Number(e.target.value))
                      }
                      className="w-24 accent-purple-400"
                    />
                    <span className="font-mono-tabular text-[11px] text-slate-200 w-6">
                      {activeGuide?.segments ?? 16}
                    </span>
                  </label>
                </div>
              )}

              {activeGuide && (
                <button
                  type="button"
                  onClick={onCloseGuide}
                  className="px-2.5 py-1 rounded-lg bg-rose-950/60 hover:bg-rose-900 text-rose-300 font-medium whitespace-nowrap shrink-0"
                >
                  Close Guide
                </button>
              )}
            </div>
          )}

          {/* 3D LIQUIFY MODE CONTROLS */}
          {toolMode === 'liquify' && (
            <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-1 bg-slate-950 p-1 rounded-lg">
                {(['push', 'pinch', 'comb'] as LiquifyMode[]).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => onChangeLiquifyMode(m)}
                    className={`px-3 py-1 rounded capitalize font-medium whitespace-nowrap shrink-0 ${
                      liquifyMode === m
                        ? 'bg-emerald-400 text-slate-950 font-semibold'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    {m === 'comb' ? 'Comb (Smooth)' : m}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-4">
                <label className="flex items-center gap-1.5">
                  <span className="text-[11px] text-slate-400">Radius</span>
                  <input
                    type="range"
                    min={0.3}
                    max={4.0}
                    step={0.1}
                    value={liquifyRadius}
                    onChange={(e) =>
                      onChangeLiquifyRadius(Number(e.target.value))
                    }
                    className="w-24 accent-emerald-400"
                  />
                  <span className="font-mono-tabular text-[11px] text-slate-200">
                    {Math.round(liquifyRadius * 100)}mm
                  </span>
                </label>

                <label className="flex items-center gap-1.5">
                  <span className="text-[11px] text-slate-400">Strength</span>
                  <input
                    type="range"
                    min={0.1}
                    max={1.0}
                    step={0.05}
                    value={liquifyStrength}
                    onChange={(e) =>
                      onChangeLiquifyStrength(Number(e.target.value))
                    }
                    className="w-24 accent-emerald-400"
                  />
                  <span className="font-mono-tabular text-[11px] text-slate-200">
                    {Math.round(liquifyStrength * 100)}%
                  </span>
                </label>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onPointerDown={() => onLiquifyCompareHold(true)}
                  onPointerUp={() => onLiquifyCompareHold(false)}
                  onPointerLeave={() => onLiquifyCompareHold(false)}
                  className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-medium whitespace-nowrap shrink-0"
                >
                  Hold Compare
                </button>
                <button
                  type="button"
                  onClick={onLiquifyUndoAll}
                  className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-rose-300 font-medium whitespace-nowrap shrink-0"
                >
                  Undo All
                </button>
                <button
                  type="button"
                  onClick={onLiquifyApply}
                  className="px-3 py-1 rounded-lg bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-semibold whitespace-nowrap shrink-0"
                >
                  Apply Liquify
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
