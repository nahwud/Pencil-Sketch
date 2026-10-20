/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BottomDock } from './components/BottomDock';
import { FloatingClipboard } from './components/FloatingClipboard';
import { Joystick2D } from './components/Joystick2D';
import { StageDrawer } from './components/StageDrawer';
import { StageTab, TopBar } from './components/TopBar';
import { Viewport3D, Viewport3DHandle } from './components/Viewport3D';
import {
  exportStrokesToObj,
  generateMirroredPointSets,
} from './math/curveEngine';
import {
  INITIAL_CAMERA_KEYFRAMES,
  INITIAL_ENVIRONMENT,
  INITIAL_GROUPS,
  INITIAL_RESOURCES,
  createInitialGuide,
  createInitialStrokes,
} from './three/presetScene';
import {
  BrushTipType,
  CameraKeyframe,
  EnvironmentSettings,
  GroupLayer,
  Guide3D,
  GuideCreationMode,
  GuideType,
  LiquifyMode,
  MaterialShaderType,
  MirrorAxes,
  PatternSettings,
  PerfectViewName,
  ReferenceResource,
  ResourceState,
  ShapeAssistType,
  Stroke3D,
  ToolMode,
} from './types/studio';

export default function App() {
  const viewportRef = useRef<Viewport3DHandle | null>(null);

  // Core 3D Strokes & Undo/Redo Stack
  const [strokes, setStrokes] = useState<Stroke3D[]>(() =>
    createInitialStrokes()
  );
  const [history, setHistory] = useState<Stroke3D[][]>(() => [
    createInitialStrokes(),
  ]);
  const [historyIndex, setHistoryIndex] = useState<number>(0);

  // Active 3D Guide
  const [activeGuide, setActiveGuide] = useState<Guide3D | null>(() =>
    createInitialGuide()
  );

  // Groups (3D Layers)
  const [groups, setGroups] = useState<GroupLayer[]>(INITIAL_GROUPS);
  const [activeGroupId, setActiveGroupId] = useState<string>(
    INITIAL_GROUPS[0].id
  );

  // Stage Resources
  const [resources, setResources] =
    useState<ReferenceResource[]>(INITIAL_RESOURCES);

  // Environment & Post-Processing
  const [env, setEnv] = useState<EnvironmentSettings>(INITIAL_ENVIRONMENT);

  // Camera & Keyframe Sequence
  const [isOrtho, setIsOrtho] = useState<boolean>(false);
  const [fovMm, setFovMm] = useState<number>(35);
  const [keyframes, setKeyframes] = useState<CameraKeyframe[]>(
    INITIAL_CAMERA_KEYFRAMES
  );
  const [flythroughPlaying, setFlythroughPlaying] = useState<boolean>(false);
  const [flythroughSpeed, setFlythroughSpeed] = useState<0.5 | 1 | 2>(1);
  const [flythroughMode, setFlythroughMode] = useState<
    'once' | 'loop' | 'swing'
  >('loop');
  const [isRecordingTurntable, setIsRecordingTurntable] =
    useState<boolean>(false);

  // Active Tool & Sub-modes
  const [toolMode, setToolMode] = useState<ToolMode>('draw');
  const [guideCreationMode, setGuideCreationMode] =
    useState<GuideCreationMode>('draw_guide');

  // Brush & Material Attributes
  const [brushType, setBrushType] = useState<BrushTipType>('pointed');
  const [brushSize, setBrushSize] = useState<number>(42);
  const [brushOpacity, setBrushOpacity] = useState<number>(1.0);
  const [strokeStability, setStrokeStability] = useState<number>(0.45);
  const [brushColor, setBrushColor] = useState<string>('#FF6B2B');
  const [materialShader, setMaterialShader] =
    useState<MaterialShaderType>('shaded');
  const [pattern, setPattern] = useState<PatternSettings>({
    type: 'none',
    intensity: 0.5,
    angle: 35,
    contrast: 1.2,
  });
  const [shapeAssist, setShapeAssist] = useState<ShapeAssistType>('off');
  const [mirrorAxes, setMirrorAxes] = useState<MirrorAxes>({
    x: true,
    y: false,
    z: false,
  });

  // 2D & 3D Joystick State
  const [lockedSnap, setLockedSnap] = useState<boolean>(false);
  const [show3DGizmo, setShow3DGizmo] = useState<boolean>(true);

  // 3D Liquify State
  const [liquifyMode, setLiquifyMode] = useState<LiquifyMode>('push');
  const [liquifyRadius, setLiquifyRadius] = useState<number>(1.6);
  const [liquifyStrength, setLiquifyStrength] = useState<number>(0.65);
  const [liquifyCompareHold, setLiquifyCompareHold] = useState<boolean>(false);

  // UI Panels & Status Toast
  const [activeStageTab, setActiveStageTab] = useState<StageTab | null>(null);
  const [showClipboard, setShowClipboard] = useState<boolean>(false);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  const triggerNotice = useCallback((msg: string) => {
    setStatusNotice(msg);
  }, []);

  useEffect(() => {
    if (!statusNotice) return;
    const t = window.setTimeout(() => setStatusNotice(null), 2600);
    return () => clearTimeout(t);
  }, [statusNotice]);

  // Update strokes with optional Undo/Redo history recording
  const handleChangeStrokes = useCallback(
    (next: Stroke3D[], recordHistory = true) => {
      setStrokes(next);
      if (recordHistory) {
        setHistory((prev) => {
          const sliced = prev.slice(0, historyIndex + 1);
          return [...sliced, next];
        });
        setHistoryIndex((idx) => idx + 1);
      }
    },
    [historyIndex]
  );

  const handleUndo = useCallback(() => {
    if (historyIndex <= 0) return;
    const nextIdx = historyIndex - 1;
    setHistoryIndex(nextIdx);
    setStrokes(history[nextIdx]);
    triggerNotice('Undid stroke action');
  }, [history, historyIndex, triggerNotice]);

  const handleRedo = useCallback(() => {
    if (historyIndex >= history.length - 1) return;
    const nextIdx = historyIndex + 1;
    setHistoryIndex(nextIdx);
    setStrokes(history[nextIdx]);
    triggerNotice('Redid stroke action');
  }, [history, historyIndex, triggerNotice]);

  // Keyboard shortcuts (Ctrl+Z, Ctrl+Y, B = Draw, G = Guide, E = Erase, L = Liquify, V = Select)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        document.activeElement &&
        ['INPUT', 'TEXTAREA', 'SELECT'].includes(
          document.activeElement.tagName
        )
      ) {
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      } else if (e.key.toLowerCase() === 'b') {
        setToolMode('draw');
      } else if (e.key.toLowerCase() === 'g') {
        setToolMode('guide');
      } else if (e.key.toLowerCase() === 'e') {
        setToolMode((m) => (m === 'erase' ? 'vacuum' : 'erase'));
      } else if (e.key.toLowerCase() === 'v') {
        setToolMode('select');
      } else if (e.key.toLowerCase() === 'l') {
        setToolMode('liquify');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleRedo, handleUndo]);

  const selectedStrokeCount = useMemo(
    () => strokes.filter((s) => s.selected).length,
    [strokes]
  );

  const strokeCountByGroup = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const s of strokes) {
      counts[s.groupId] = (counts[s.groupId] || 0) + 1;
    }
    return counts;
  }, [strokes]);

  // Group Layer Management
  const handleCreateGroup = () => {
    const palette = ['#38BDF8', '#10B981', '#A855F7', '#F43F5E', '#F59E0B'];
    const newGrp: GroupLayer = {
      id: `grp_${Date.now()}`,
      name: `0${groups.length + 1}. Sketch Layer`,
      visible: true,
      isolated: false,
      locked: false,
      colorTag: palette[groups.length % palette.length],
    };
    setGroups((prev) => [...prev, newGrp]);
    setActiveGroupId(newGrp.id);
    triggerNotice(`Created group "${newGrp.name}"`);
  };

  const handleRenameGroup = (id: string, name: string) => {
    setGroups((prev) =>
      prev.map((g) => (g.id === id ? { ...g, name } : g))
    );
  };

  const handleReorderGroup = (id: string, dir: -1 | 1) => {
    setGroups((prev) => {
      const idx = prev.findIndex((g) => g.id === id);
      if (idx < 0) return prev;
      const targetIdx = idx + dir;
      if (targetIdx < 0 || targetIdx >= prev.length) return prev;
      const copy = [...prev];
      const [item] = copy.splice(idx, 1);
      copy.splice(targetIdx, 0, item);
      return copy;
    });
  };

  const handleDuplicateGroup = (id: string) => {
    const orig = groups.find((g) => g.id === id);
    if (!orig) return;
    const newGroupId = `grp_${Date.now()}`;
    const dupGroup: GroupLayer = {
      ...orig,
      id: newGroupId,
      name: `${orig.name} Copy`,
      isolated: false,
    };
    const clonedStrokes = strokes
      .filter((s) => s.groupId === id)
      .map((s) => ({
        ...s,
        id: `${s.id}_dup_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
        groupId: newGroupId,
        points: s.points.map((pt) => ({ ...pt, y: pt.y + 0.15 })),
      }));
    setGroups((prev) => [...prev, dupGroup]);
    handleChangeStrokes([...strokes, ...clonedStrokes], true);
    setActiveGroupId(newGroupId);
    triggerNotice(`Duplicated "${orig.name}"`);
  };

  const handleMergeGroupDown = (id: string) => {
    const idx = groups.findIndex((g) => g.id === id);
    if (idx < 0 || idx >= groups.length - 1) return;
    const targetGrp = groups[idx + 1];
    const nextStrokes = strokes.map((s) =>
      s.groupId === id ? { ...s, groupId: targetGrp.id } : s
    );
    handleChangeStrokes(nextStrokes, true);
    setGroups((prev) => prev.filter((g) => g.id !== id));
    setActiveGroupId(targetGrp.id);
    triggerNotice(`Merged into "${targetGrp.name}"`);
  };

  const handleDeleteGroup = (id: string) => {
    if (groups.length <= 1) return;
    const remainingGroups = groups.filter((g) => g.id !== id);
    setGroups(remainingGroups);
    handleChangeStrokes(
      strokes.filter((s) => s.groupId !== id),
      true
    );
    if (activeGroupId === id) {
      setActiveGroupId(remainingGroups[0].id);
    }
  };

  const handleToggleGroupVisible = (id: string) => {
    setGroups((prev) =>
      prev.map((g) => (g.id === id ? { ...g, visible: !g.visible } : g))
    );
  };

  const handleToggleGroupIsolate = (id: string) => {
    setGroups((prev) =>
      prev.map((g) =>
        g.id === id ? { ...g, isolated: !g.isolated, visible: true } : g
      )
    );
  };

  // Selection Duplicate & Symmetrical Duplicate
  const handleDuplicateSelected = () => {
    const target = strokes.filter((s) => s.selected);
    const list = target.length > 0 ? target : strokes.slice(-1);
    if (list.length === 0) return;

    const clones: Stroke3D[] = list.map((s) => ({
      ...s,
      id: `stk_dup_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: `${s.name} Copy`,
      selected: true,
      points: s.points.map((pt) => ({
        ...pt,
        x: pt.x + 0.35,
        y: pt.y + 0.2,
      })),
    }));
    const clearedOrig = strokes.map((s) => ({ ...s, selected: false }));
    handleChangeStrokes([...clearedOrig, ...clones], true);
    triggerNotice(`Duplicated ${clones.length} curve(s)`);
  };

  const handleSymmetricDuplicateSelected = (axes: MirrorAxes) => {
    const target = strokes.filter((s) => s.selected);
    const list = target.length > 0 ? target : strokes.slice(-1);
    if (list.length === 0) return;

    const mirroredClones: Stroke3D[] = [];
    for (const s of list) {
      const sets = generateMirroredPointSets(s.points, axes);
      // Skip index 0 (original) and add reflected sets
      for (let i = 1; i < sets.length; i++) {
        mirroredClones.push({
          ...s,
          id: `stk_sym_${Date.now()}_${i}_${Math.random()
            .toString(36)
            .slice(2, 5)}`,
          name: `${s.name} Sym`,
          selected: true,
          points: sets[i],
        });
      }
    }
    handleChangeStrokes([...strokes, ...mirroredClones], true);
    triggerNotice('Created Symmetrical Duplicate');
  };

  const handleDeleteSelected = () => {
    const hasSel = strokes.some((s) => s.selected);
    if (!hasSel) return;
    handleChangeStrokes(
      strokes.filter((s) => !s.selected),
      true
    );
    triggerNotice('Deleted selected curves');
  };

  // 3D Guide Operations (Loft, Primitive, Opacity, Tension, Segments)
  const handleSpawnPrimitiveGuide = (type: GuideType) => {
    const nextGuide: Guide3D = {
      id: `guide_prim_${type}_${Date.now()}`,
      name: `${type.toUpperCase()} Primitive Guide`,
      type,
      opacity: activeGuide?.opacity ?? 0.48,
      state: 'drawable',
      baselinePoints: [],
      extrudeDir: { x: 0, y: 0, z: 1 },
      extrudeDepth: 4.5,
      tension: 0.5,
      segments: type === 'cube' || type === 'pyramid' ? 4 : 24,
      position: [0, 1.4, 0],
      rotation: [0, 0, 0],
      scale: [1, 1, 1],
    };
    setActiveGuide(nextGuide);
    triggerNotice(
      `Spawned ${type.toUpperCase()} Guide — drag Segments slider to morph geometry`
    );
  };

  const handleBuildLoftFromSelection = () => {
    const sel = strokes.filter((s) => s.selected && s.points.length >= 2);
    const profilesSource =
      sel.length >= 2
        ? sel
        : strokes.filter((s) => s.points.length >= 2).slice(0, 3);
    if (profilesSource.length < 2) {
      triggerNotice('Draw or select at least 2 curves to Loft a 3D Guide');
      return;
    }
    const loftProfiles = profilesSource.map((s) =>
      s.points.map((p) => ({ x: p.x, y: p.y, z: p.z }))
    );
    const tension = activeGuide?.tension ?? 0.55;
    setActiveGuide({
      id: `guide_loft_${Date.now()}`,
      name: `Lofted Surface (${profilesSource.length} Curves)`,
      type: 'loft',
      opacity: activeGuide?.opacity ?? 0.5,
      state: 'drawable',
      baselinePoints: loftProfiles[0],
      extrudeDir: { x: 0, y: 0, z: 1 },
      extrudeDepth: 4.0,
      loftProfiles,
      tension,
      segments: 28,
      position: [0, 0, 0],
      rotation: [0, 0, 0],
      scale: [1, 1, 1],
    });
    triggerNotice(
      `Lofted 3D Guide surface across ${profilesSource.length} curves`
    );
  };

  // Liquify Undo All & Apply
  const handleLiquifyUndoAll = () => {
    const restored = strokes.map((s) =>
      s.originalPoints
        ? { ...s, points: s.originalPoints, originalPoints: undefined }
        : s
    );
    handleChangeStrokes(restored, false);
    triggerNotice('Reverted 3D Liquify deformations');
  };

  const handleLiquifyApply = () => {
    const committed = strokes.map((s) => ({
      ...s,
      originalPoints: undefined,
    }));
    handleChangeStrokes(committed, true);
    setToolMode('draw');
    triggerNotice('Applied 3D Liquify deformation');
  };

  // Resources Management
  const handleSaveCurrentGuideToResources = () => {
    if (!activeGuide) return;
    const saved: ReferenceResource = {
      id: `res_guide_${Date.now()}`,
      name: activeGuide.name,
      kind: 'saved_guide',
      state: 'drawable',
      guideData: { ...activeGuide },
      position: [...activeGuide.position],
      scale: 1,
    };
    setResources((prev) => [saved, ...prev]);
    triggerNotice(`Saved "${activeGuide.name}" to Stage Resources`);
  };

  const handleCycleResourceState = (id: string) => {
    const order: ResourceState[] = ['drawable', 'visible', 'hidden'];
    setResources((prev) =>
      prev.map((r) => {
        if (r.id !== id) return r;
        const nextState = order[(order.indexOf(r.state) + 1) % order.length];
        return { ...r, state: nextState };
      })
    );
  };

  const handleImportImageResource = (dataUrl: string, name: string) => {
    const newRes: ReferenceResource = {
      id: `res_img_${Date.now()}`,
      name,
      kind: 'image_plane',
      state: 'drawable',
      imageDataUrl: dataUrl,
      position: [0, 1.8, -1.5],
      scale: 1,
    };
    setResources((prev) => [newRes, ...prev]);
    triggerNotice(`Added 2D Reference Plane "${name}"`);
  };

  const handleImportObjResource = (objText: string, name: string) => {
    const newRes: ReferenceResource = {
      id: `res_obj_${Date.now()}`,
      name,
      kind: 'obj_model',
      state: 'drawable',
      objText,
      position: [0, 1.2, 0],
      scale: 1,
    };
    setResources((prev) => [newRes, ...prev]);
    triggerNotice(`Imported 3D .OBJ Reference "${name}"`);
  };

  // Export .OBJ with vertex colors
  const handleExportOBJ = () => {
    const objContent = exportStrokesToObj(strokes);
    const blob = new Blob([objContent], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `aetherpen-curves-${Date.now()}.obj`;
    a.click();
    URL.revokeObjectURL(url);
    triggerNotice('Exported Wavefront .OBJ with per-vertex RGB colors');
  };

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-[#0B0D13] select-none">
      {/* 1. Strict 3-Zone Top Bar */}
      <TopBar
        activeStageTab={activeStageTab}
        onSelectStageTab={(tab) =>
          setActiveStageTab((curr) => (curr === tab ? null : tab))
        }
        showClipboard={showClipboard}
        onToggleClipboard={() => setShowClipboard((v) => !v)}
        onQuickExportModal={() => setActiveStageTab('camera_export')}
      />

      {/* 2. Full-Viewport 3D WebGL2 Sketching & Guide Projection Canvas */}
      <main className="w-full h-full">
        <Viewport3D
          ref={viewportRef}
          strokes={strokes}
          onChangeStrokes={handleChangeStrokes}
          groups={groups}
          activeGroupId={activeGroupId}
          activeGuide={activeGuide}
          onChangeActiveGuide={setActiveGuide}
          resources={resources}
          env={env}
          toolMode={toolMode}
          guideCreationMode={guideCreationMode}
          brushType={brushType}
          brushSize={brushSize}
          brushOpacity={brushOpacity}
          strokeStability={strokeStability}
          brushColor={brushColor}
          materialShader={materialShader}
          pattern={pattern}
          shapeAssist={shapeAssist}
          mirrorAxes={mirrorAxes}
          liquifyMode={liquifyMode}
          liquifyRadius={liquifyRadius}
          liquifyStrength={liquifyStrength}
          liquifyCompareHold={liquifyCompareHold}
          isOrtho={isOrtho}
          fovMm={fovMm}
          show3DGizmo={show3DGizmo}
          flythroughPlaying={flythroughPlaying}
          flythroughSpeed={flythroughSpeed}
          flythroughMode={flythroughMode}
          keyframes={keyframes}
          onStopFlythrough={() => setFlythroughPlaying(false)}
          onSampleColor={(hex) => {
            setBrushColor(hex);
            setToolMode('draw');
          }}
          onInjectStrokeAttributes={(stk) => {
            setBrushType(stk.brushType);
            setBrushSize(stk.size);
            setBrushOpacity(stk.opacity);
            setBrushColor(stk.color);
            setMaterialShader(stk.materialShader);
            setPattern({ ...stk.pattern });
            setMirrorAxes({ ...stk.mirrorAxes });
            setToolMode('draw');
          }}
          onStatusNotice={triggerNotice}
        />
      </main>

      {/* 3. Subtle Status Feedback Banner */}
      {statusNotice && (
        <div
          role="status"
          className="fixed top-16 left-1/2 -translate-x-1/2 z-40 px-4 py-1.5 rounded-lg bg-[#121622] border border-amber-400/50 text-xs font-medium text-amber-200 shadow-lg pointer-events-none"
        >
          {statusNotice}
        </div>
      )}

      {/* 4. Floating 2D Reference Clipboard */}
      <FloatingClipboard
        visible={showClipboard}
        onClose={() => setShowClipboard(false)}
        onPickColor={(hex) => {
          setBrushColor(hex);
          triggerNotice(`Picked ${hex} from Reference Pad`);
        }}
        onSpawnImageGuidePlane={handleImportImageResource}
      />

      {/* 5. Floating 2D Screen-Space Joystick (shown when in Select mode or curves are selected) */}
      {(toolMode === 'select' || selectedStrokeCount > 0) && (
        <div className="fixed bottom-36 left-1/2 -translate-x-1/2 z-30">
          <Joystick2D
            selectedCount={
              selectedStrokeCount > 0 ? selectedStrokeCount : strokes.length
            }
            lockedSnap={lockedSnap}
            onToggleLock={() => setLockedSnap((l) => !l)}
            onScreenTranslate={(dx, dy) =>
              viewportRef.current?.applyScreenTranslate(dx, dy)
            }
            onScreenScale={(sx, sy) =>
              viewportRef.current?.applyScreenScale(sx, sy)
            }
            onScreenRotate={(ang) =>
              viewportRef.current?.applyScreenRotate(ang)
            }
            onDuplicate={handleDuplicateSelected}
            onSymmetricDuplicate={handleSymmetricDuplicateSelected}
            onDeleteSelected={handleDeleteSelected}
            show3DGizmo={show3DGizmo}
            onToggle3DGizmo={() => setShow3DGizmo((g) => !g)}
          />
        </div>
      )}

      {/* 6. Stage Inspector Drawer (Groups, Resources, Environment/FX, Camera & Export) */}
      <StageDrawer
        activeTab={activeStageTab}
        onSelectTab={setActiveStageTab}
        groups={groups}
        activeGroupId={activeGroupId}
        onSelectGroup={setActiveGroupId}
        onCreateGroup={handleCreateGroup}
        onRenameGroup={handleRenameGroup}
        onReorderGroup={handleReorderGroup}
        onDuplicateGroup={handleDuplicateGroup}
        onMergeGroupDown={handleMergeGroupDown}
        onDeleteGroup={handleDeleteGroup}
        onToggleGroupVisible={handleToggleGroupVisible}
        onToggleGroupIsolate={handleToggleGroupIsolate}
        strokeCountByGroup={strokeCountByGroup}
        resources={resources}
        activeGuide={activeGuide}
        onSaveCurrentGuideToResources={handleSaveCurrentGuideToResources}
        onCycleResourceState={handleCycleResourceState}
        onActivateSavedGuide={(g) => {
          setActiveGuide({ ...g, opacity: Math.max(0.4, g.opacity) });
          triggerNotice(`Mounted 3D Guide "${g.name}"`);
        }}
        onImportImageResource={handleImportImageResource}
        onImportObjResource={handleImportObjResource}
        onDeleteResource={(id) =>
          setResources((prev) => prev.filter((r) => r.id !== id))
        }
        env={env}
        onChangeEnv={(patch) => setEnv((prev) => ({ ...prev, ...patch }))}
        keyframes={keyframes}
        onAddCameraKeyframe={() => {
          if (!viewportRef.current) return;
          const kf = viewportRef.current.getCurrentCameraKeyframe(
            `Camera Shot ${keyframes.length + 1}`
          );
          setKeyframes((prev) => [...prev, kf]);
          triggerNotice(`Saved keyframe "${kf.name}"`);
        }}
        onJumpToKeyframe={(kf) => {
          setFovMm(kf.fovMm);
          setIsOrtho(kf.ortho);
          viewportRef.current?.jumpToCameraKeyframe(kf);
        }}
        onDeleteKeyframe={(id) =>
          setKeyframes((prev) => prev.filter((k) => k.id !== id))
        }
        flythroughPlaying={flythroughPlaying}
        flythroughSpeed={flythroughSpeed}
        flythroughMode={flythroughMode}
        onChangeFlythroughSpeed={setFlythroughSpeed}
        onChangeFlythroughMode={setFlythroughMode}
        onToggleFlythrough={() => setFlythroughPlaying((p) => !p)}
        onExportPNG={(transparent) =>
          viewportRef.current?.exportPNG(transparent)
        }
        onExportTurntableWebM={() => {
          setIsRecordingTurntable(true);
          viewportRef.current?.recordTurntableWebM(() =>
            setIsRecordingTurntable(false)
          );
        }}
        isRecordingTurntable={isRecordingTurntable}
        onExportOBJ={handleExportOBJ}
        onExportGLTF={() => viewportRef.current?.exportGLTF()}
      />

      {/* 7. Unified Collapsible Bottom Control Dock */}
      <BottomDock
        toolMode={toolMode}
        onSelectToolMode={setToolMode}
        brushType={brushType}
        onChangeBrushType={setBrushType}
        brushSize={brushSize}
        onChangeBrushSize={setBrushSize}
        brushOpacity={brushOpacity}
        onChangeBrushOpacity={setBrushOpacity}
        strokeStability={strokeStability}
        onChangeStrokeStability={setStrokeStability}
        brushColor={brushColor}
        onChangeBrushColor={setBrushColor}
        materialShader={materialShader}
        onChangeMaterialShader={setMaterialShader}
        pattern={pattern}
        onChangePattern={setPattern}
        shapeAssist={shapeAssist}
        onChangeShapeAssist={setShapeAssist}
        mirrorAxes={mirrorAxes}
        onChangeMirrorAxes={setMirrorAxes}
        guideCreationMode={guideCreationMode}
        onChangeGuideCreationMode={setGuideCreationMode}
        activeGuide={activeGuide}
        onChangeGuideOpacity={(opacity) =>
          setActiveGuide((prev) => (prev ? { ...prev, opacity } : null))
        }
        onChangeGuideSegments={(segments) =>
          setActiveGuide((prev) => (prev ? { ...prev, segments } : null))
        }
        onChangeGuideTension={(tension) =>
          setActiveGuide((prev) => (prev ? { ...prev, tension } : null))
        }
        onSpawnPrimitiveGuide={handleSpawnPrimitiveGuide}
        onBuildLoftFromSelection={handleBuildLoftFromSelection}
        onCloseGuide={() => {
          setActiveGuide(null);
          triggerNotice('Closed active 3D Guide — strokes remain suspended in 3D space');
        }}
        selectedStrokeCount={selectedStrokeCount}
        liquifyMode={liquifyMode}
        onChangeLiquifyMode={setLiquifyMode}
        liquifyRadius={liquifyRadius}
        onChangeLiquifyRadius={setLiquifyRadius}
        liquifyStrength={liquifyStrength}
        onChangeLiquifyStrength={setLiquifyStrength}
        onLiquifyCompareHold={setLiquifyCompareHold}
        onLiquifyUndoAll={handleLiquifyUndoAll}
        onLiquifyApply={handleLiquifyApply}
        isOrtho={isOrtho}
        onToggleOrtho={() => setIsOrtho((o) => !o)}
        fovMm={fovMm}
        onChangeFovMm={setFovMm}
        onSnapPerfectView={(v?: PerfectViewName) =>
          viewportRef.current?.snapToPerfectView(v)
        }
        canUndo={historyIndex > 0}
        canRedo={historyIndex < history.length - 1}
        onUndo={handleUndo}
        onRedo={handleRedo}
      />
    </div>
  );
}
