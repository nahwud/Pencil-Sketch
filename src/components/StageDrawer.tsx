import React, { useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Camera,
  Copy,
  Download,
  Eye,
  EyeOff,
  Film,
  Focus,
  GitMerge,
  Layers,
  Play,
  Plus,
  Sparkles,
  Square,
  Sun,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  CameraKeyframe,
  EnvironmentSettings,
  GroupLayer,
  Guide3D,
  ReferenceResource,
  ResourceState,
} from '../types/studio';
import { StageTab } from './TopBar';

interface StageDrawerProps {
  activeTab: StageTab | null;
  onSelectTab: (tab: StageTab | null) => void;
  // Groups
  groups: GroupLayer[];
  activeGroupId: string;
  onSelectGroup: (id: string) => void;
  onCreateGroup: () => void;
  onRenameGroup: (id: string, name: string) => void;
  onReorderGroup: (id: string, dir: -1 | 1) => void;
  onDuplicateGroup: (id: string) => void;
  onMergeGroupDown: (id: string) => void;
  onDeleteGroup: (id: string) => void;
  onToggleGroupVisible: (id: string) => void;
  onToggleGroupIsolate: (id: string) => void;
  strokeCountByGroup: Record<string, number>;
  // Resources
  resources: ReferenceResource[];
  activeGuide: Guide3D | null;
  onSaveCurrentGuideToResources: () => void;
  onCycleResourceState: (id: string) => void;
  onActivateSavedGuide: (guide: Guide3D) => void;
  onImportImageResource: (dataUrl: string, name: string) => void;
  onImportObjResource: (objText: string, name: string) => void;
  onDeleteResource: (id: string) => void;
  // Environment
  env: EnvironmentSettings;
  onChangeEnv: (patch: Partial<EnvironmentSettings>) => void;
  // Camera Sequence & Export
  keyframes: CameraKeyframe[];
  onAddCameraKeyframe: () => void;
  onJumpToKeyframe: (kf: CameraKeyframe) => void;
  onDeleteKeyframe: (id: string) => void;
  flythroughPlaying: boolean;
  flythroughSpeed: 0.5 | 1 | 2;
  flythroughMode: 'once' | 'loop' | 'swing';
  onChangeFlythroughSpeed: (s: 0.5 | 1 | 2) => void;
  onChangeFlythroughMode: (m: 'once' | 'loop' | 'swing') => void;
  onToggleFlythrough: () => void;
  // Exports
  onExportPNG: (transparent: boolean) => void;
  onExportTurntableWebM: () => void;
  isRecordingTurntable: boolean;
  onExportOBJ: () => void;
  onExportGLTF: () => void;
}

const STATE_LABELS: Record<ResourceState, { text: string; classes: string }> = {
  drawable: {
    text: 'Drawable',
    classes: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40',
  },
  visible: {
    text: 'Visible Only',
    classes: 'bg-sky-500/20 text-sky-300 border-sky-500/40',
  },
  hidden: {
    text: 'Hidden',
    classes: 'bg-slate-800 text-slate-400 border-slate-700',
  },
};

export const StageDrawer: React.FC<StageDrawerProps> = ({
  activeTab,
  onSelectTab,
  groups,
  activeGroupId,
  onSelectGroup,
  onCreateGroup,
  onRenameGroup,
  onReorderGroup,
  onDuplicateGroup,
  onMergeGroupDown,
  onDeleteGroup,
  onToggleGroupVisible,
  onToggleGroupIsolate,
  strokeCountByGroup,
  resources,
  activeGuide,
  onSaveCurrentGuideToResources,
  onCycleResourceState,
  onActivateSavedGuide,
  onImportImageResource,
  onImportObjResource,
  onDeleteResource,
  env,
  onChangeEnv,
  keyframes,
  onAddCameraKeyframe,
  onJumpToKeyframe,
  onDeleteKeyframe,
  flythroughPlaying,
  flythroughSpeed,
  flythroughMode,
  onChangeFlythroughSpeed,
  onChangeFlythroughMode,
  onToggleFlythrough,
  onExportPNG,
  onExportTurntableWebM,
  isRecordingTurntable,
  onExportOBJ,
  onExportGLTF,
}) => {
  const [editingGroupId, setEditingGroupId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState('');
  const [pngTransparent, setPngTransparent] = useState(false);
  const imgInputRef = useRef<HTMLInputElement | null>(null);
  const objInputRef = useRef<HTMLInputElement | null>(null);

  if (!activeTab) return null;

  const startRenaming = (g: GroupLayer) => {
    setEditingGroupId(g.id);
    setEditingName(g.name);
  };

  const commitRename = (id: string) => {
    if (editingName.trim()) {
      onRenameGroup(id, editingName.trim());
    }
    setEditingGroupId(null);
  };

  const handleImageFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onImportImageResource(reader.result, file.name);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleObjFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onImportObjResource(reader.result, file.name);
      }
    };
    reader.readAsText(file);
  };

  const loadSampleObjMesh = () => {
    // Procedural faceted crystal octahedron .OBJ model for immediate drawing/projection
    const sampleObj = [
      '# Sample Faceted Crystal Core .OBJ',
      'v 0.0 2.4 0.0',
      'v 1.6 0.8 0.0',
      'v 0.0 0.8 1.6',
      'v -1.6 0.8 0.0',
      'v 0.0 0.8 -1.6',
      'v 0.0 -0.8 0.0',
      'f 1 2 3',
      'f 1 3 4',
      'f 1 4 5',
      'f 1 5 2',
      'f 6 3 2',
      'f 6 4 3',
      'f 6 5 4',
      'f 6 2 5',
    ].join('\n');
    onImportObjResource(sampleObj, 'Faceted Crystal Reference.obj');
  };

  return (
    <aside
      className="fixed top-14 right-4 z-30 w-96 max-w-[94vw] max-h-[calc(100vh-180px)] flex flex-col bg-[#111520] border border-slate-700/90 rounded-2xl shadow-2xl overflow-hidden"
      aria-label="Stage Inspector Panel"
    >
      {/* Header Tabs */}
      <div className="flex items-center justify-between px-3 py-2.5 bg-slate-900/90 border-b border-slate-800">
        <div className="flex items-center gap-1 bg-slate-950/80 p-1 rounded-lg">
          <button
            type="button"
            onClick={() => onSelectTab('groups')}
            className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'groups'
                ? 'bg-amber-400 text-slate-950 font-semibold'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            Groups
          </button>
          <button
            type="button"
            onClick={() => onSelectTab('resources')}
            className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'resources'
                ? 'bg-amber-400 text-slate-950 font-semibold'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            Resources
          </button>
          <button
            type="button"
            onClick={() => onSelectTab('environment')}
            className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'environment'
                ? 'bg-amber-400 text-slate-950 font-semibold'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            Stage & FX
          </button>
          <button
            type="button"
            onClick={() => onSelectTab('camera_export')}
            className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'camera_export'
                ? 'bg-amber-400 text-slate-950 font-semibold'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            Cam & Export
          </button>
        </div>

        <button
          type="button"
          onClick={() => onSelectTab(null)}
          aria-label="Close Stage Drawer"
          className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Scrollable Body */}
      <div className="p-4 overflow-y-auto space-y-4 text-xs">
        {/* TAB 1: GROUPS (3D LAYERS) */}
        {activeTab === 'groups' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-sm font-semibold text-slate-100">
                  3D Curve Groups
                </h2>
                <p className="text-[11px] text-slate-400">
                  Organize, merge, or isolate 3D sketch layers
                </p>
              </div>
              <button
                type="button"
                onClick={onCreateGroup}
                className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-semibold transition-colors whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>New Group</span>
              </button>
            </div>

            <div className="space-y-2">
              {groups.map((grp, idx) => {
                const isActive = grp.id === activeGroupId;
                const count = strokeCountByGroup[grp.id] || 0;
                return (
                  <div
                    key={grp.id}
                    onClick={() => onSelectGroup(grp.id)}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      onToggleGroupIsolate(grp.id);
                    }}
                    className={`p-2.5 rounded-xl border transition-colors cursor-pointer ${
                      isActive
                        ? 'bg-slate-800/90 border-amber-400/60'
                        : 'bg-slate-900/60 border-slate-800 hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          style={{ backgroundColor: grp.colorTag }}
                          className="w-2.5 h-2.5 rounded-sm shrink-0"
                        />
                        {editingGroupId === grp.id ? (
                          <input
                            type="text"
                            value={editingName}
                            onChange={(e) => setEditingName(e.target.value)}
                            onBlur={() => commitRename(grp.id)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') commitRename(grp.id);
                            }}
                            autoFocus
                            className="px-1.5 py-0.5 rounded bg-slate-950 border border-amber-400 text-xs text-white w-40"
                          />
                        ) : (
                          <span
                            onDoubleClick={(e) => {
                              e.stopPropagation();
                              startRenaming(grp);
                            }}
                            className="font-medium text-slate-100 truncate"
                            title="Double-click to rename"
                          >
                            {grp.name}
                          </span>
                        )}
                      </div>
                      <span className="font-mono-tabular text-[11px] text-slate-400 shrink-0">
                        {count} curves
                      </span>
                    </div>

                    {/* Layer Action Bar */}
                    <div
                      className="flex items-center justify-between mt-2 pt-2 border-t border-slate-800/80"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onToggleGroupVisible(grp.id)}
                          className={`p-1 rounded ${
                            grp.visible
                              ? 'text-slate-200 hover:bg-slate-700'
                              : 'text-slate-500 bg-slate-950'
                          }`}
                          title={grp.visible ? 'Hide Group' : 'Show Group'}
                          aria-label={`Toggle Visibility ${grp.name}`}
                        >
                          {grp.visible ? (
                            <Eye className="w-3.5 h-3.5" />
                          ) : (
                            <EyeOff className="w-3.5 h-3.5" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => onToggleGroupIsolate(grp.id)}
                          className={`px-2 py-0.5 rounded text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                            grp.isolated
                              ? 'bg-amber-400 text-slate-950 font-semibold'
                              : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                          }`}
                          title="Isolate Group (Long-press or click)"
                        >
                          {grp.isolated ? 'Isolated' : 'Isolate'}
                        </button>
                        <button
                          type="button"
                          onClick={() => startRenaming(grp)}
                          className="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-[11px] text-slate-300"
                        >
                          Rename
                        </button>
                      </div>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => onReorderGroup(grp.id, -1)}
                          className="p-1 rounded hover:bg-slate-700 text-slate-300 disabled:opacity-30"
                          title="Move Up"
                          aria-label={`Move ${grp.name} Up`}
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === groups.length - 1}
                          onClick={() => onReorderGroup(grp.id, 1)}
                          className="p-1 rounded hover:bg-slate-700 text-slate-300 disabled:opacity-30"
                          title="Move Down"
                          aria-label={`Move ${grp.name} Down`}
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDuplicateGroup(grp.id)}
                          className="p-1 rounded hover:bg-slate-700 text-slate-300"
                          title="Duplicate Group"
                          aria-label={`Duplicate ${grp.name}`}
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === groups.length - 1}
                          onClick={() => onMergeGroupDown(grp.id)}
                          className="p-1 rounded hover:bg-slate-700 text-slate-300 disabled:opacity-30"
                          title="Merge Down"
                          aria-label={`Merge ${grp.name} Down`}
                        >
                          <GitMerge className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={groups.length <= 1}
                          onClick={() => onDeleteGroup(grp.id)}
                          className="p-1 rounded hover:bg-rose-950 text-rose-400 disabled:opacity-30"
                          title="Delete Group"
                          aria-label={`Delete ${grp.name}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* TAB 2: RESOURCES (SAVED GUIDES, 2D PLANES, .OBJ MODELS) */}
        {activeTab === 'resources' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-sm font-semibold text-slate-100">
                  3D Guides & Reference Assets
                </h2>
                <p className="text-[11px] text-slate-400">
                  Cycle state: Drawable · Visible Only · Hidden
                </p>
              </div>
              {activeGuide && (
                <button
                  type="button"
                  onClick={onSaveCurrentGuideToResources}
                  className="px-2.5 py-1.5 rounded-lg bg-sky-500/20 border border-sky-500/40 text-sky-300 hover:bg-sky-500/30 font-medium whitespace-nowrap shrink-0"
                >
                  + Save Active Guide
                </button>
              )}
            </div>

            {/* Import Action Row */}
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => imgInputRef.current?.click()}
                className="flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-medium whitespace-nowrap"
              >
                <Upload className="w-3.5 h-3.5 text-sky-400" />
                <span>2D Plane</span>
              </button>
              <button
                type="button"
                onClick={() => objInputRef.current?.click()}
                className="flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-medium whitespace-nowrap"
              >
                <Upload className="w-3.5 h-3.5 text-amber-400" />
                <span>Import .OBJ</span>
              </button>
              <button
                type="button"
                onClick={loadSampleObjMesh}
                className="flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-amber-300 font-medium whitespace-nowrap"
              >
                <Layers className="w-3.5 h-3.5" />
                <span>Crystal .OBJ</span>
              </button>
              <input
                ref={imgInputRef}
                type="file"
                accept="image/*"
                onChange={handleImageFile}
                className="hidden"
              />
              <input
                ref={objInputRef}
                type="file"
                accept=".obj,text/plain"
                onChange={handleObjFile}
                className="hidden"
              />
            </div>

            {/* Resource List */}
            <div className="space-y-2">
              {resources.map((res) => {
                const badge = STATE_LABELS[res.state];
                return (
                  <div
                    key={res.id}
                    className="p-2.5 rounded-xl bg-slate-900/70 border border-slate-800 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="font-medium text-slate-200 truncate">
                        {res.name}
                      </div>
                      <div className="text-[11px] text-slate-400">
                        {res.kind === 'saved_guide'
                          ? '3D Construction Guide'
                          : res.kind === 'image_plane'
                          ? '2D Reference Plane'
                          : '3D .OBJ Reference Mesh'}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {res.kind === 'saved_guide' && res.guideData && (
                        <button
                          type="button"
                          onClick={() => onActivateSavedGuide(res.guideData!)}
                          className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-sky-300 text-[11px] font-medium whitespace-nowrap"
                        >
                          Mount Guide
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onCycleResourceState(res.id)}
                        className={`px-2 py-1 rounded border text-[11px] font-medium transition-colors whitespace-nowrap ${badge.classes}`}
                      >
                        {badge.text}
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteResource(res.id)}
                        aria-label={`Delete ${res.name}`}
                        className="p-1 rounded hover:bg-rose-950 text-rose-400"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* TAB 3: ENVIRONMENT & POST-PROCESSING */}
        {activeTab === 'environment' && (
          <div className="space-y-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-100">
                Stage Environment & Shaders
              </h2>
              <p className="text-[11px] text-slate-400">
                1000mm calibration grid, directional sun rig, and post-FX
              </p>
            </div>

            {/* Grid & Axes Toggles */}
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => onChangeEnv({ showGrid: !env.showGrid })}
                className={`py-2 px-3 rounded-lg border text-left font-medium transition-colors ${
                  env.showGrid
                    ? 'bg-sky-500/15 border-sky-500/40 text-sky-300'
                    : 'bg-slate-900 border-slate-800 text-slate-400'
                }`}
              >
                1000mm Floor Grid: {env.showGrid ? 'ON' : 'OFF'}
              </button>
              <button
                type="button"
                onClick={() => onChangeEnv({ showAxes: !env.showAxes })}
                className={`py-2 px-3 rounded-lg border text-left font-medium transition-colors ${
                  env.showAxes
                    ? 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                    : 'bg-slate-900 border-slate-800 text-slate-400'
                }`}
              >
                XYZ World Axes: {env.showAxes ? 'ON' : 'OFF'}
              </button>
              <button
                type="button"
                onClick={() => onChangeEnv({ groundShadow: !env.groundShadow })}
                className={`py-2 px-3 rounded-lg border text-left font-medium transition-colors ${
                  env.groundShadow
                    ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                    : 'bg-slate-900 border-slate-800 text-slate-400'
                }`}
              >
                Ground Shadows: {env.groundShadow ? 'ON' : 'OFF'}
              </button>
              <button
                type="button"
                onClick={() => onChangeEnv({ toonShading: !env.toonShading })}
                className={`py-2 px-3 rounded-lg border text-left font-medium transition-colors ${
                  env.toonShading
                    ? 'bg-purple-500/15 border-purple-500/40 text-purple-300'
                    : 'bg-slate-900 border-slate-800 text-slate-400'
                }`}
              >
                Toon Cel Shader: {env.toonShading ? 'ON' : 'OFF'}
              </button>
            </div>

            {/* Background Color */}
            <div className="flex items-center justify-between p-2.5 rounded-xl bg-slate-900/70 border border-slate-800">
              <span className="text-slate-300 font-medium">
                Stage Background Color
              </span>
              <div className="flex items-center gap-2">
                {['#0B0D13', '#161B26', '#1E1B2E', '#E2E8F0'].map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => onChangeEnv({ bgColor: c })}
                    style={{ backgroundColor: c }}
                    aria-label={`Background ${c}`}
                    className={`w-5 h-5 rounded-full border ${
                      env.bgColor === c ? 'border-amber-400 scale-110' : 'border-white/20'
                    }`}
                  />
                ))}
                <input
                  type="color"
                  aria-label="Custom Stage Background Color"
                  value={env.bgColor}
                  onChange={(e) => onChangeEnv({ bgColor: e.target.value })}
                  className="w-6 h-6 rounded bg-transparent cursor-pointer"
                />
              </div>
            </div>

            {/* Directional Light Rig */}
            <div className="p-3 rounded-xl bg-slate-900/70 border border-slate-800 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-slate-200 flex items-center gap-1.5">
                  <Sun className="w-3.5 h-3.5 text-amber-400" />
                  Directional Sun Rig
                </span>
                <input
                  type="color"
                  aria-label="Directional Light Color"
                  value={env.lightColor}
                  onChange={(e) => onChangeEnv({ lightColor: e.target.value })}
                  className="w-5 h-5 rounded cursor-pointer"
                />
              </div>
              <label className="block space-y-1">
                <div className="flex justify-between text-[11px] text-slate-400">
                  <span>Azimuth Angle</span>
                  <span className="font-mono-tabular">{env.lightAzimuth}°</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={360}
                  value={env.lightAzimuth}
                  onChange={(e) =>
                    onChangeEnv({ lightAzimuth: Number(e.target.value) })
                  }
                  className="w-full accent-amber-400"
                />
              </label>
              <label className="block space-y-1">
                <div className="flex justify-between text-[11px] text-slate-400">
                  <span>Altitude Elevation</span>
                  <span className="font-mono-tabular">{env.lightAltitude}°</span>
                </div>
                <input
                  type="range"
                  min={5}
                  max={90}
                  value={env.lightAltitude}
                  onChange={(e) =>
                    onChangeEnv({ lightAltitude: Number(e.target.value) })
                  }
                  className="w-full accent-amber-400"
                />
              </label>
              <label className="block space-y-1">
                <div className="flex justify-between text-[11px] text-slate-400">
                  <span>Light Intensity</span>
                  <span className="font-mono-tabular">
                    {env.lightIntensity.toFixed(2)}
                  </span>
                </div>
                <input
                  type="range"
                  min={0.1}
                  max={3}
                  step={0.05}
                  value={env.lightIntensity}
                  onChange={(e) =>
                    onChangeEnv({ lightIntensity: Number(e.target.value) })
                  }
                  className="w-full accent-amber-400"
                />
              </label>
            </div>

            {/* Post-Processing & Atmospheric FX */}
            <div className="p-3 rounded-xl bg-slate-900/70 border border-slate-800 space-y-2.5">
              <div className="font-semibold text-slate-200 flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-sky-400" />
                Post-Processing & Atmosphere
              </div>

              <div className="flex items-center justify-between">
                <span className="text-slate-300">Distance Fog</span>
                <input
                  type="checkbox"
                  checked={env.fogEnabled}
                  onChange={(e) =>
                    onChangeEnv({ fogEnabled: e.target.checked })
                  }
                  className="accent-amber-400"
                />
              </div>
              {env.fogEnabled && (
                <label className="block space-y-1">
                  <div className="flex justify-between text-[11px] text-slate-400">
                    <span>Fog Density</span>
                    <span className="font-mono-tabular">
                      {Math.round(env.fogDensity * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.02}
                    max={0.8}
                    step={0.02}
                    value={env.fogDensity}
                    onChange={(e) =>
                      onChangeEnv({ fogDensity: Number(e.target.value) })
                    }
                    className="w-full accent-sky-400"
                  />
                </label>
              )}

              <label className="block space-y-1">
                <div className="flex justify-between text-[11px] text-slate-400">
                  <span>Glow Area (Bloom Intensity)</span>
                  <span className="font-mono-tabular">
                    {Math.round(env.bloomIntensity * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={2}
                  step={0.05}
                  value={env.bloomIntensity}
                  onChange={(e) =>
                    onChangeEnv({ bloomIntensity: Number(e.target.value) })
                  }
                  className="w-full accent-amber-400"
                />
              </label>

              <div className="flex items-center justify-between pt-1">
                <span className="text-slate-300 flex items-center gap-1">
                  <Focus className="w-3.5 h-3.5 text-amber-400" />
                  Depth of Field (Orbit Point Focal Plane)
                </span>
                <input
                  type="checkbox"
                  checked={env.dofEnabled}
                  onChange={(e) =>
                    onChangeEnv({ dofEnabled: e.target.checked })
                  }
                  className="accent-amber-400"
                />
              </div>
              {env.dofEnabled && (
                <label className="block space-y-1">
                  <div className="flex justify-between text-[11px] text-slate-400">
                    <span>DOF Aperture Blur</span>
                    <span className="font-mono-tabular">
                      {Math.round(env.dofAperture * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.05}
                    max={1}
                    step={0.05}
                    value={env.dofAperture}
                    onChange={(e) =>
                      onChangeEnv({ dofAperture: Number(e.target.value) })
                    }
                    className="w-full accent-amber-400"
                  />
                </label>
              )}

              <label className="block space-y-1">
                <div className="flex justify-between text-[11px] text-slate-400">
                  <span>Film Grain</span>
                  <span className="font-mono-tabular">
                    {Math.round(env.filmGrain * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={0.5}
                  step={0.02}
                  value={env.filmGrain}
                  onChange={(e) =>
                    onChangeEnv({ filmGrain: Number(e.target.value) })
                  }
                  className="w-full accent-amber-400"
                />
              </label>

              <label className="block space-y-1">
                <div className="flex justify-between text-[11px] text-slate-400">
                  <span>Pixelation Pass</span>
                  <span className="font-mono-tabular">{env.pixelation}px</span>
                </div>
                <input
                  type="range"
                  min={1}
                  max={10}
                  step={1}
                  value={env.pixelation}
                  onChange={(e) =>
                    onChangeEnv({ pixelation: Number(e.target.value) })
                  }
                  className="w-full accent-amber-400"
                />
              </label>
            </div>
          </div>
        )}

        {/* TAB 4: CAMERA SEQUENCE & EXPORT */}
        {activeTab === 'camera_export' && (
          <div className="space-y-4">
            {/* Camera Keyframe Sequencer */}
            <div className="p-3 rounded-xl bg-slate-900/70 border border-slate-800 space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-semibold text-slate-100 flex items-center gap-1.5">
                    <Camera className="w-4 h-4 text-amber-400" />
                    Camera Keyframe Sequence
                  </h2>
                  <p className="text-[11px] text-slate-400">
                    Interpolated camera fly-through animation
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onAddCameraKeyframe}
                  className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-semibold whitespace-nowrap shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add View</span>
                </button>
              </div>

              <div className="space-y-1.5 max-h-36 overflow-y-auto">
                {keyframes.map((kf, idx) => (
                  <div
                    key={kf.id}
                    className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-slate-950/70 border border-slate-800"
                  >
                    <button
                      type="button"
                      onClick={() => onJumpToKeyframe(kf)}
                      className="text-left font-medium text-slate-200 hover:text-amber-300 truncate"
                    >
                      0{idx + 1}. {kf.name} ({kf.fovMm}mm)
                    </button>
                    <button
                      type="button"
                      disabled={keyframes.length <= 1}
                      onClick={() => onDeleteKeyframe(kf.id)}
                      aria-label={`Delete Keyframe ${kf.name}`}
                      className="p-1 text-slate-500 hover:text-rose-400 disabled:opacity-30"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>

              {/* Playback Controls */}
              <div className="flex items-center justify-between gap-2 pt-1">
                <div className="flex items-center gap-1 bg-slate-950 p-1 rounded-lg">
                  {([0.5, 1, 2] as const).map((spd) => (
                    <button
                      key={spd}
                      type="button"
                      onClick={() => onChangeFlythroughSpeed(spd)}
                      className={`px-2 py-0.5 rounded text-[11px] font-mono-tabular ${
                        flythroughSpeed === spd
                          ? 'bg-slate-800 text-amber-300 font-semibold'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      {spd}x
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-1 bg-slate-950 p-1 rounded-lg">
                  {(['once', 'loop', 'swing'] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => onChangeFlythroughMode(m)}
                      className={`px-2 py-0.5 rounded text-[11px] capitalize ${
                        flythroughMode === m
                          ? 'bg-slate-800 text-sky-300 font-semibold'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      {m}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={onToggleFlythrough}
                  className={`flex items-center gap-1 px-3 py-1.5 rounded-lg font-semibold whitespace-nowrap shrink-0 ${
                    flythroughPlaying
                      ? 'bg-rose-500 text-white'
                      : 'bg-sky-400 text-slate-950 hover:bg-sky-300'
                  }`}
                >
                  {flythroughPlaying ? (
                    <>
                      <Square className="w-3.5 h-3.5" />
                      <span>Stop</span>
                    </>
                  ) : (
                    <>
                      <Play className="w-3.5 h-3.5" />
                      <span>Play</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {/* Export Studio Suite */}
            <div className="p-3 rounded-xl bg-slate-900/70 border border-slate-800 space-y-3">
              <h2 className="text-sm font-semibold text-slate-100 flex items-center gap-1.5">
                <Download className="w-4 h-4 text-sky-400" />
                Export 2D Media & 3D Geometry
              </h2>

              <div className="flex items-center justify-between text-slate-300">
                <span>Transparent PNG Background</span>
                <input
                  type="checkbox"
                  checked={pngTransparent}
                  onChange={(e) => setPngTransparent(e.target.checked)}
                  className="accent-amber-400"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => onExportPNG(pngTransparent)}
                  className="flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-100 font-medium whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5 text-amber-400" />
                  <span>Export PNG</span>
                </button>

                <button
                  type="button"
                  onClick={onExportTurntableWebM}
                  disabled={isRecordingTurntable}
                  className="flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-100 font-medium whitespace-nowrap disabled:opacity-50"
                >
                  <Film className="w-3.5 h-3.5 text-sky-400" />
                  <span>
                    {isRecordingTurntable ? 'Recording 360°...' : '360° WebM'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={onExportOBJ}
                  className="flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg bg-amber-400/20 border border-amber-400/40 hover:bg-amber-400/30 text-amber-300 font-semibold whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Export .OBJ (RGB)</span>
                </button>

                <button
                  type="button"
                  onClick={onExportGLTF}
                  className="flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg bg-sky-400/20 border border-sky-400/40 hover:bg-sky-400/30 text-sky-300 font-semibold whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Export .GLTF</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </aside>
  );
};
