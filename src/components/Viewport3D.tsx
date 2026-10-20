import React, { useEffect, useImperativeHandle, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import {
  SpringStrokeFilter,
  applyShapeAssistance,
  eraseSplitStroke,
  focalLengthMmToFovDeg,
  generateMirroredPointSets,
  liquifyDeformPoints,
  vacuumHitStroke,
  vec3Distance,
} from '../math/curveEngine';
import {
  buildGuideMeshAndBaseline,
  buildStrokeBufferGeometry,
} from '../three/geometryBuilder';
import {
  createGuideSurfaceMaterial,
  createStrokeShaderMaterial,
} from '../three/shaderMaterials';
import {
  BrushTipType,
  CameraKeyframe,
  EnvironmentSettings,
  GroupLayer,
  Guide3D,
  GuideCreationMode,
  LiquifyMode,
  MaterialShaderType,
  MirrorAxes,
  PatternSettings,
  PerfectViewName,
  Point3D,
  ReferenceResource,
  ShapeAssistType,
  Stroke3D,
  ToolMode,
  Vec3,
} from '../types/studio';

export interface Viewport3DHandle {
  snapToPerfectView: (viewName?: PerfectViewName) => void;
  getCurrentCameraKeyframe: (name: string) => CameraKeyframe;
  jumpToCameraKeyframe: (kf: CameraKeyframe) => void;
  exportPNG: (transparent: boolean) => void;
  exportGLTF: () => void;
  recordTurntableWebM: (onDone: () => void) => void;
  applyScreenTranslate: (dx: number, dy: number) => void;
  applyScreenScale: (sx: number, sy: number) => void;
  applyScreenRotate: (angleRad: number) => void;
}

interface Viewport3DProps {
  strokes: Stroke3D[];
  onChangeStrokes: (next: Stroke3D[], recordHistory?: boolean) => void;
  groups: GroupLayer[];
  activeGroupId: string;
  activeGuide: Guide3D | null;
  onChangeActiveGuide: (guide: Guide3D | null) => void;
  resources: ReferenceResource[];
  env: EnvironmentSettings;
  toolMode: ToolMode;
  guideCreationMode: GuideCreationMode;
  brushType: BrushTipType;
  brushSize: number;
  brushOpacity: number;
  strokeStability: number;
  brushColor: string;
  materialShader: MaterialShaderType;
  pattern: PatternSettings;
  shapeAssist: ShapeAssistType;
  mirrorAxes: MirrorAxes;
  liquifyMode: LiquifyMode;
  liquifyRadius: number;
  liquifyStrength: number;
  liquifyCompareHold: boolean;
  isOrtho: boolean;
  fovMm: number;
  show3DGizmo: boolean;
  flythroughPlaying: boolean;
  flythroughSpeed: 0.5 | 1 | 2;
  flythroughMode: 'once' | 'loop' | 'swing';
  keyframes: CameraKeyframe[];
  onStopFlythrough: () => void;
  onSampleColor: (hex: string) => void;
  onInjectStrokeAttributes: (stroke: Stroke3D) => void;
  onStatusNotice: (msg: string) => void;
}

// Pre-allocated scratch math helpers outside loop (Zero GC discipline)
const _raycaster = new THREE.Raycaster();
const _ndc = new THREE.Vector2();
const _vec3A = new THREE.Vector3();
const _vec3B = new THREE.Vector3();
const _plane = new THREE.Plane();
const _quat = new THREE.Quaternion();

function parseSimpleObjToGeometry(objText: string): THREE.BufferGeometry {
  const verts: number[][] = [];
  const positions: number[] = [];
  const lines = objText.split('\n');
  for (const raw of lines) {
    const line = raw.trim();
    if (line.startsWith('v ')) {
      const parts = line.split(/\s+/);
      verts.push([
        parseFloat(parts[1]) || 0,
        parseFloat(parts[2]) || 0,
        parseFloat(parts[3]) || 0,
      ]);
    } else if (line.startsWith('f ')) {
      const parts = line.slice(2).trim().split(/\s+/);
      const idxs = parts.map((p) => parseInt(p.split('/')[0], 10) - 1);
      for (let i = 1; i < idxs.length - 1; i++) {
        const v0 = verts[idxs[0]];
        const v1 = verts[idxs[i]];
        const v2 = verts[idxs[i + 1]];
        if (v0 && v1 && v2) {
          positions.push(...v0, ...v1, ...v2);
        }
      }
    }
  }
  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.computeVertexNormals();
  geom.computeBoundingSphere();
  return geom;
}

export const Viewport3D = React.forwardRef<Viewport3DHandle, Viewport3DProps>(
  (props, ref) => {
    const canvasMountRef = useRef<HTMLDivElement | null>(null);
    const propsRef = useRef(props);
    propsRef.current = props;

    // Lasso rectangle UI overlay state (only during active lasso drag)
    const [lassoRect, setLassoRect] = useState<{
      x: number;
      y: number;
      w: number;
      h: number;
    } | null>(null);
    const [orbitPinHud, setOrbitPinHud] = useState<string>('Origin (0, 1.1, 0)');
    const [activeViewBadge, setActiveViewBadge] = useState<string>('Perspective');

    // Mutable Three.js references
    const engineRef = useRef<{
      renderer: THREE.WebGLRenderer;
      scene: THREE.Scene;
      perspCam: THREE.PerspectiveCamera;
      orthoCam: THREE.OrthographicCamera;
      activeCam: THREE.Camera;
      controls: OrbitControls;
      strokesGroup: THREE.Group;
      activeStrokePreviewGroup: THREE.Group;
      guideGroup: THREE.Group;
      resourcesGroup: THREE.Group;
      helpersGroup: THREE.Group;
      orbitTargetGizmo: THREE.Group;
      joystick3DGizmo: THREE.Group;
      dirLight: THREE.DirectionalLight;
      groundShadowMesh: THREE.Mesh;
      gridHelper: THREE.GridHelper;
      axesHelper: THREE.AxesHelper;
      mirrorGuidesGroup: THREE.Group;
      requestRender: () => void;
      isSoftwareGl: boolean;
    } | null>(null);

    // Interactive drawing / gesture state in ref
    const interactionRef = useRef<{
      mode:
        | 'idle'
        | 'drawing_stroke'
        | 'drawing_guide'
        | 'bending_guide'
        | 'erasing'
        | 'liquifying'
        | 'lasso_select'
        | 'dragging_3d_gizmo';
      rawPoints: Point3D[];
      guideDraftWorldPts: Vec3[];
      springFilter: SpringStrokeFilter;
      pointerDownScreen: { x: number; y: number };
      lastPointerWorld: Vec3 | null;
      longPressTimer: number | null;
      holdStationaryTimer: number | null;
      shapeSnapped: boolean;
      gizmoAxis: 'x' | 'y' | 'z' | 'rx' | 'ry' | 'rz' | 'trackball' | null;
      gizmoCentroid: THREE.Vector3;
    }>({
      mode: 'idle',
      rawPoints: [],
      guideDraftWorldPts: [],
      springFilter: new SpringStrokeFilter(),
      pointerDownScreen: { x: 0, y: 0 },
      lastPointerWorld: null,
      longPressTimer: null,
      holdStationaryTimer: null,
      shapeSnapped: false,
      gizmoAxis: null,
      gizmoCentroid: new THREE.Vector3(),
    });

    // Expose imperative methods for Perfect View, Keyframes, 2D Joystick, and Exports
    useImperativeHandle(ref, () => ({
      snapToPerfectView: (targetView?: PerfectViewName) => {
        const eng = engineRef.current;
        if (!eng) return;
        const target = eng.controls.target.clone();
        const offset = eng.activeCam.position.clone().sub(target);
        const dist = Math.max(3.5, offset.length());

        let chosen: PerfectViewName = targetView || 'Front';
        if (!targetView) {
          const ax = Math.abs(offset.x);
          const ay = Math.abs(offset.y);
          const az = Math.abs(offset.z);
          if (ay >= ax && ay >= az) {
            chosen = offset.y >= 0 ? 'Top' : 'Bottom';
          } else if (ax >= ay && ax >= az) {
            chosen = offset.x >= 0 ? 'Right' : 'Left';
          } else {
            chosen = offset.z >= 0 ? 'Front' : 'Back';
          }
        }

        const dirMap: Record<PerfectViewName, THREE.Vector3> = {
          Front: new THREE.Vector3(0, 0, 1),
          Back: new THREE.Vector3(0, 0, -1),
          Right: new THREE.Vector3(1, 0, 0),
          Left: new THREE.Vector3(-1, 0, 0),
          Top: new THREE.Vector3(0, 1, 0.001),
          Bottom: new THREE.Vector3(0, -1, 0.001),
        };
        const newPos = target.clone().add(dirMap[chosen].multiplyScalar(dist));
        eng.perspCam.position.copy(newPos);
        eng.orthoCam.position.copy(newPos);
        eng.controls.update();
        setActiveViewBadge(`${chosen} View`);
        propsRef.current.onStatusNotice(`Snapped to ${chosen} Perfect View`);
        eng.requestRender();
      },

      getCurrentCameraKeyframe: (name: string): CameraKeyframe => {
        const eng = engineRef.current;
        const pos = eng
          ? (eng.activeCam.position.toArray() as [number, number, number])
          : ([5.4, 3.8, 6.2] as [number, number, number]);
        const tgt = eng
          ? (eng.controls.target.toArray() as [number, number, number])
          : ([0, 1.1, 0] as [number, number, number]);
        return {
          id: `cam_kf_${Date.now()}`,
          name,
          position: pos,
          target: tgt,
          fovMm: propsRef.current.fovMm,
          ortho: propsRef.current.isOrtho,
        };
      },

      jumpToCameraKeyframe: (kf: CameraKeyframe) => {
        const eng = engineRef.current;
        if (!eng) return;
        eng.perspCam.position.fromArray(kf.position);
        eng.orthoCam.position.fromArray(kf.position);
        eng.controls.target.fromArray(kf.target);
        eng.controls.update();
        setActiveViewBadge(kf.name);
        eng.requestRender();
      },

      exportPNG: (transparent: boolean) => {
        const eng = engineRef.current;
        if (!eng) return;
        const prevBg = eng.scene.background;
        const prevHelpersVis = eng.helpersGroup.visible;
        if (transparent) {
          eng.scene.background = null;
          eng.renderer.setClearColor(0x000000, 0);
        }
        eng.helpersGroup.visible = false;
        eng.renderer.render(eng.scene, eng.activeCam);
        const dataUrl = eng.renderer.domElement.toDataURL('image/png');
        eng.helpersGroup.visible = prevHelpersVis;
        eng.scene.background = prevBg;
        eng.renderer.setClearColor(propsRef.current.env.bgColor, 1);
        eng.requestRender();

        const a = document.createElement('a');
        a.href = dataUrl;
        a.download = `aetherpen-3d-${Date.now()}.png`;
        a.click();
        propsRef.current.onStatusNotice('Exported high-resolution PNG render');
      },

      exportGLTF: () => {
        const eng = engineRef.current;
        if (!eng) return;
        const exporter = new GLTFExporter();
        exporter.parse(
          eng.strokesGroup,
          (gltfJson) => {
            const blob = new Blob([JSON.stringify(gltfJson, null, 2)], {
              type: 'model/gltf+json',
            });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `aetherpen-scene-${Date.now()}.gltf`;
            a.click();
            URL.revokeObjectURL(url);
            propsRef.current.onStatusNotice('Exported 3D .GLTF geometry scene');
          },
          () => {
            propsRef.current.onStatusNotice('GLTF export failed');
          },
          { binary: false }
        );
      },

      recordTurntableWebM: (onDone: () => void) => {
        const eng = engineRef.current;
        if (!eng) {
          onDone();
          return;
        }
        const canvas = eng.renderer.domElement;
        const stream = (canvas as any).captureStream
          ? (canvas as any).captureStream(30)
          : null;
        if (!stream || typeof MediaRecorder === 'undefined') {
          propsRef.current.onStatusNotice(
            'Turntable preview spun (MediaRecorder unsupported in this browser)'
          );
          onDone();
          return;
        }
        const chunks: BlobPart[] = [];
        const recorder = new MediaRecorder(stream, {
          mimeType: MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
            ? 'video/webm;codecs=vp9'
            : 'video/webm',
        });
        recorder.ondataavailable = (e) => {
          if (e.data.size > 0) chunks.push(e.data);
        };
        recorder.onstop = () => {
          const blob = new Blob(chunks, { type: 'video/webm' });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = `aetherpen-turntable-${Date.now()}.webm`;
          a.click();
          URL.revokeObjectURL(url);
          propsRef.current.onStatusNotice('Exported 360° Turntable WebM video');
          onDone();
        };

        const startPos = eng.activeCam.position.clone();
        const target = eng.controls.target.clone();
        const rel = startPos.clone().sub(target);
        const radius = Math.hypot(rel.x, rel.z);
        const startAngle = Math.atan2(rel.x, rel.z);
        let step = 0;
        const totalSteps = 60;
        recorder.start();

        const spinStep = () => {
          step++;
          const theta = startAngle + (step / totalSteps) * Math.PI * 2;
          eng.perspCam.position.set(
            target.x + Math.sin(theta) * radius,
            startPos.y,
            target.z + Math.cos(theta) * radius
          );
          eng.orthoCam.position.copy(eng.perspCam.position);
          eng.controls.update();
          eng.renderer.render(eng.scene, eng.activeCam);
          if (step < totalSteps) {
            window.setTimeout(spinStep, 45);
          } else {
            recorder.stop();
          }
        };
        spinStep();
      },

      applyScreenTranslate: (dx: number, dy: number) => {
        const eng = engineRef.current;
        if (!eng) return;
        const camRight = new THREE.Vector3(1, 0, 0).applyQuaternion(
          eng.activeCam.quaternion
        );
        const camUp = new THREE.Vector3(0, 1, 0).applyQuaternion(
          eng.activeCam.quaternion
        );
        const delta = camRight
          .multiplyScalar(dx)
          .add(camUp.multiplyScalar(dy));

        const nextStrokes = propsRef.current.strokes.map((s) => {
          if (!s.selected) return s;
          return {
            ...s,
            points: s.points.map((pt) => ({
              ...pt,
              x: pt.x + delta.x,
              y: pt.y + delta.y,
              z: pt.z + delta.z,
            })),
          };
        });
        propsRef.current.onChangeStrokes(nextStrokes, false);
      },

      applyScreenScale: (sx: number, sy: number) => {
        const eng = engineRef.current;
        if (!eng) return;
        const selected = propsRef.current.strokes.filter((s) => s.selected);
        const targetStrokes =
          selected.length > 0 ? selected : propsRef.current.strokes;
        if (targetStrokes.length === 0) return;

        // Compute 3D centroid
        let cx = 0,
          cy = 0,
          cz = 0,
          count = 0;
        for (const s of targetStrokes) {
          for (const p of s.points) {
            cx += p.x;
            cy += p.y;
            cz += p.z;
            count++;
          }
        }
        if (count === 0) return;
        const center = new THREE.Vector3(cx / count, cy / count, cz / count);
        const camRight = new THREE.Vector3(1, 0, 0).applyQuaternion(
          eng.activeCam.quaternion
        );
        const camUp = new THREE.Vector3(0, 1, 0).applyQuaternion(
          eng.activeCam.quaternion
        );
        const camFwd = new THREE.Vector3(0, 0, 1).applyQuaternion(
          eng.activeCam.quaternion
        );

        const nextStrokes = propsRef.current.strokes.map((s) => {
          if (selected.length > 0 && !s.selected) return s;
          return {
            ...s,
            points: s.points.map((pt) => {
              const rel = new THREE.Vector3(pt.x, pt.y, pt.z).sub(center);
              const rx = rel.dot(camRight) * sx;
              const ry = rel.dot(camUp) * sy;
              const rz = rel.dot(camFwd) * ((sx + sy) * 0.5);
              const out = center
                .clone()
                .addScaledVector(camRight, rx)
                .addScaledVector(camUp, ry)
                .addScaledVector(camFwd, rz);
              return { ...pt, x: out.x, y: out.y, z: out.z };
            }),
          };
        });
        propsRef.current.onChangeStrokes(nextStrokes, true);
      },

      applyScreenRotate: (angleRad: number) => {
        const eng = engineRef.current;
        if (!eng) return;
        const selected = propsRef.current.strokes.filter((s) => s.selected);
        const targetStrokes =
          selected.length > 0 ? selected : propsRef.current.strokes;
        if (targetStrokes.length === 0) return;

        let cx = 0,
          cy = 0,
          cz = 0,
          count = 0;
        for (const s of targetStrokes) {
          for (const p of s.points) {
            cx += p.x;
            cy += p.y;
            cz += p.z;
            count++;
          }
        }
        if (count === 0) return;
        const center = new THREE.Vector3(cx / count, cy / count, cz / count);
        const viewAxis = new THREE.Vector3(0, 0, 1)
          .applyQuaternion(eng.activeCam.quaternion)
          .normalize();
        _quat.setFromAxisAngle(viewAxis, angleRad);

        const nextStrokes = propsRef.current.strokes.map((s) => {
          if (selected.length > 0 && !s.selected) return s;
          return {
            ...s,
            points: s.points.map((pt) => {
              const rel = new THREE.Vector3(pt.x, pt.y, pt.z)
                .sub(center)
                .applyQuaternion(_quat)
                .add(center);
              const norm = new THREE.Vector3(pt.nx, pt.ny, pt.nz).applyQuaternion(
                _quat
              );
              return {
                ...pt,
                x: rel.x,
                y: rel.y,
                z: rel.z,
                nx: norm.x,
                ny: norm.y,
                nz: norm.z,
              };
            }),
          };
        });
        propsRef.current.onChangeStrokes(nextStrokes, true);
      },
    }));

    // Mount WebGLRenderer & Scene ONCE
    useEffect(() => {
      const mountEl = canvasMountRef.current;
      if (!mountEl) return;

      const isSoftwareGl = (() => {
        const gl = document.createElement('canvas').getContext('webgl2');
        if (!gl) return true;
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
        const gpu = String(gl.getParameter(param));
        gl.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      })();

      const renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
        preserveDrawingBuffer: true,
        alpha: true,
      });
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.1;
      renderer.setPixelRatio(
        isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2)
      );
      renderer.shadowMap.enabled = !isSoftwareGl;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;

      const width = mountEl.clientWidth || window.innerWidth;
      const height = mountEl.clientHeight || window.innerHeight;
      renderer.setSize(width, height);
      mountEl.appendChild(renderer.domElement);

      const scene = new THREE.Scene();
      scene.background = new THREE.Color(propsRef.current.env.bgColor);

      // Studio RoomEnvironment reflection map
      const pmremGenerator = new THREE.PMREMGenerator(renderer);
      scene.environment = pmremGenerator.fromScene(
        new RoomEnvironment(),
        0.04
      ).texture;
      pmremGenerator.dispose();

      // Cameras (Perspective + Orthographic)
      const aspect = width / height;
      const perspCam = new THREE.PerspectiveCamera(
        focalLengthMmToFovDeg(propsRef.current.fovMm),
        aspect,
        0.1,
        200
      );
      perspCam.position.set(5.4, 3.8, 6.2);

      const frustumSize = 8;
      const orthoCam = new THREE.OrthographicCamera(
        (-frustumSize * aspect) / 2,
        (frustumSize * aspect) / 2,
        frustumSize / 2,
        -frustumSize / 2,
        0.1,
        200
      );
      orthoCam.position.copy(perspCam.position);

      const controls = new OrbitControls(perspCam, renderer.domElement);
      controls.target.set(0, 1.1, 0);
      controls.enableDamping = !isSoftwareGl;
      controls.dampingFactor = 0.08;
      controls.maxDistance = 60;
      controls.minDistance = 0.8;
      controls.update();

      // Balanced 3-Point Studio Lighting Rig
      const hemiLight = new THREE.HemisphereLight(0xdbeafe, 0x1e293b, 0.75);
      scene.add(hemiLight);

      const dirLight = new THREE.DirectionalLight(0xfff4e0, 1.35);
      dirLight.position.set(5, 8, 5);
      dirLight.castShadow = !isSoftwareGl;
      dirLight.shadow.mapSize.set(1024, 1024);
      dirLight.shadow.camera.near = 0.5;
      dirLight.shadow.camera.far = 30;
      const d = 8;
      dirLight.shadow.camera.left = -d;
      dirLight.shadow.camera.right = d;
      dirLight.shadow.camera.top = d;
      dirLight.shadow.camera.bottom = -d;
      dirLight.shadow.bias = -0.0005;
      scene.add(dirLight);

      // Ground Shadow / Contact Disc Plane
      const shadowCanvas = document.createElement('canvas');
      shadowCanvas.width = 128;
      shadowCanvas.height = 128;
      const sctx = shadowCanvas.getContext('2d');
      if (sctx) {
        const grad = sctx.createRadialGradient(64, 64, 8, 64, 64, 62);
        grad.addColorStop(0, 'rgba(0,0,0,0.48)');
        grad.addColorStop(1, 'rgba(0,0,0,0)');
        sctx.fillStyle = grad;
        sctx.fillRect(0, 0, 128, 128);
      }
      const shadowTex = new THREE.CanvasTexture(shadowCanvas);
      const groundShadowMesh = new THREE.Mesh(
        new THREE.PlaneGeometry(10, 10),
        new THREE.MeshBasicMaterial({
          map: shadowTex,
          transparent: true,
          depthWrite: false,
          opacity: 0.75,
        })
      );
      groundShadowMesh.rotation.x = -Math.PI / 2;
      groundShadowMesh.position.y = -0.015;
      scene.add(groundShadowMesh);

      // Helpers Group (1000mm Grid, XYZ Axes, Symmetry Planes, Orbit Point Gizmo, 3D Joystick Gizmo)
      const helpersGroup = new THREE.Group();
      scene.add(helpersGroup);

      // 1000mm (10 world units) Calibrated Floor Grid
      const gridHelper = new THREE.GridHelper(12, 24, 0x334155, 0x1e293b);
      gridHelper.position.y = 0;
      helpersGroup.add(gridHelper);

      const axesHelper = new THREE.AxesHelper(3.5);
      axesHelper.position.y = 0.005;
      helpersGroup.add(axesHelper);

      // Live Mirror Symmetry Planes Indicator Group
      const mirrorGuidesGroup = new THREE.Group();
      helpersGroup.add(mirrorGuidesGroup);

      // 3D Orbit Point Target Gizmo (Amber ring + crosshair)
      const orbitTargetGizmo = new THREE.Group();
      orbitTargetGizmo.position.copy(controls.target);
      const ringMesh = new THREE.Mesh(
        new THREE.TorusGeometry(0.16, 0.012, 8, 24),
        new THREE.MeshBasicMaterial({ color: 0xf59e0b })
      );
      const centerDot = new THREE.Mesh(
        new THREE.SphereGeometry(0.035, 12, 12),
        new THREE.MeshBasicMaterial({ color: 0xff6b2b })
      );
      orbitTargetGizmo.add(ringMesh, centerDot);
      helpersGroup.add(orbitTargetGizmo);

      // 3D World-Space Joystick Gizmo (RGB Cones + RGB Arcs + Trackball Sphere)
      const joystick3DGizmo = new THREE.Group();
      joystick3DGizmo.visible = false;

      const makeAxisHandle = (
        axis: 'x' | 'y' | 'z',
        colorHex: number,
        dir: THREE.Vector3
      ) => {
        const grp = new THREE.Group();
        const shaft = new THREE.Mesh(
          new THREE.CylinderGeometry(0.025, 0.025, 0.9, 10),
          new THREE.MeshBasicMaterial({ color: colorHex, depthTest: false })
        );
        shaft.position.y = 0.45;
        const cone = new THREE.Mesh(
          new THREE.ConeGeometry(0.085, 0.24, 14),
          new THREE.MeshBasicMaterial({ color: colorHex, depthTest: false })
        );
        cone.position.y = 0.98;
        cone.userData.gizmoPart = axis;
        shaft.userData.gizmoPart = axis;
        grp.add(shaft, cone);
        if (axis === 'x') grp.rotation.z = -Math.PI / 2;
        if (axis === 'z') grp.rotation.x = Math.PI / 2;

        // Rotation Arc
        const arc = new THREE.Mesh(
          new THREE.TorusGeometry(0.68, 0.02, 8, 24, Math.PI * 0.5),
          new THREE.MeshBasicMaterial({ color: colorHex, depthTest: false })
        );
        arc.userData.gizmoPart = `r${axis}`;
        if (axis === 'x') arc.rotation.y = Math.PI / 2;
        if (axis === 'y') arc.rotation.x = Math.PI / 2;
        grp.userData.dir = dir;
        return { grp, arc };
      };

      const xH = makeAxisHandle('x', 0xf43f5e, new THREE.Vector3(1, 0, 0));
      const yH = makeAxisHandle('y', 0x10b981, new THREE.Vector3(0, 1, 0));
      const zH = makeAxisHandle('z', 0x38bdf8, new THREE.Vector3(0, 0, 1));
      const trackball = new THREE.Mesh(
        new THREE.SphereGeometry(0.16, 16, 16),
        new THREE.MeshBasicMaterial({
          color: 0xf8fafc,
          transparent: true,
          opacity: 0.75,
          depthTest: false,
        })
      );
      trackball.userData.gizmoPart = 'trackball';
      joystick3DGizmo.add(
        xH.grp,
        xH.arc,
        yH.grp,
        yH.arc,
        zH.grp,
        zH.arc,
        trackball
      );
      joystick3DGizmo.renderOrder = 999;
      helpersGroup.add(joystick3DGizmo);

      // Scene Content Groups
      const guideGroup = new THREE.Group();
      const resourcesGroup = new THREE.Group();
      const strokesGroup = new THREE.Group();
      const activeStrokePreviewGroup = new THREE.Group();
      scene.add(
        guideGroup,
        resourcesGroup,
        strokesGroup,
        activeStrokePreviewGroup
      );

      // Software-WebGL Safe Coalesced On-Demand Renderer
      let frameId = 0;
      let renderBusy = false;
      let renderDirty = false;

      function afterDraw(cb: () => void) {
        const gl = renderer.getContext() as WebGL2RenderingContext;
        const sync = gl.fenceSync
          ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)
          : null;
        gl.flush();
        const poll = () => {
          const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
          if (state === gl.UNSIGNALED) {
            frameId = window.setTimeout(poll, 5);
          } else {
            if (sync) gl.deleteSync(sync);
            frameId = window.setTimeout(cb, 80);
          }
        };
        frameId = window.setTimeout(poll, 5);
      }

      function requestRender() {
        if (renderBusy) {
          renderDirty = true;
          return;
        }
        renderBusy = true;
        frameId = requestAnimationFrame(() => {
          renderDirty = false;
          const eng = engineRef.current;
          if (!eng) return;
          eng.controls.update();
          eng.orbitTargetGizmo.position.copy(eng.controls.target);
          eng.orbitTargetGizmo.lookAt(eng.activeCam.position);
          eng.renderer.render(eng.scene, eng.activeCam);
          const done = () => {
            renderBusy = false;
            if (renderDirty) requestRender();
          };
          if (isSoftwareGl) afterDraw(done);
          else done();
        });
      }

      controls.addEventListener('change', requestRender);

      const handleResize = () => {
        if (!mountEl) return;
        const w = mountEl.clientWidth || window.innerWidth;
        const h = mountEl.clientHeight || window.innerHeight;
        const asp = w / h;
        perspCam.aspect = asp;
        perspCam.updateProjectionMatrix();

        orthoCam.left = (-frustumSize * asp) / 2;
        orthoCam.right = (frustumSize * asp) / 2;
        orthoCam.top = frustumSize / 2;
        orthoCam.bottom = -frustumSize / 2;
        orthoCam.updateProjectionMatrix();

        renderer.setSize(w, h);
        requestRender();
      };
      window.addEventListener('resize', handleResize);

      engineRef.current = {
        renderer,
        scene,
        perspCam,
        orthoCam,
        activeCam: perspCam,
        controls,
        strokesGroup,
        activeStrokePreviewGroup,
        guideGroup,
        resourcesGroup,
        helpersGroup,
        orbitTargetGizmo,
        joystick3DGizmo,
        dirLight,
        groundShadowMesh,
        gridHelper,
        axesHelper,
        mirrorGuidesGroup,
        requestRender,
        isSoftwareGl,
      };

      if (!isSoftwareGl) {
        renderer.compile(scene, perspCam);
      }
      requestRender();

      return () => {
        window.removeEventListener('resize', handleResize);
        cancelAnimationFrame(frameId);
        clearTimeout(frameId);
        controls.dispose();
        renderer.dispose();
        if (renderer.domElement.parentNode === mountEl) {
          mountEl.removeChild(renderer.domElement);
        }
      };
    }, []);

    // Sync Camera Projection (Perspective vs Ortho) & Focal Length (10mm-500mm)
    useEffect(() => {
      const eng = engineRef.current;
      if (!eng) return;
      eng.perspCam.fov = focalLengthMmToFovDeg(props.fovMm);
      eng.perspCam.updateProjectionMatrix();

      if (props.isOrtho) {
        eng.orthoCam.position.copy(eng.perspCam.position);
        eng.orthoCam.quaternion.copy(eng.perspCam.quaternion);
        eng.activeCam = eng.orthoCam;
        eng.controls.object = eng.orthoCam;
      } else {
        eng.activeCam = eng.perspCam;
        eng.controls.object = eng.perspCam;
      }
      eng.controls.update();
      eng.requestRender();
    }, [props.isOrtho, props.fovMm]);

    // Sync Environment, Lighting, Mirror Axes & Post-FX
    useEffect(() => {
      const eng = engineRef.current;
      if (!eng) return;
      const { env, mirrorAxes } = props;
      eng.scene.background = new THREE.Color(env.bgColor);
      eng.gridHelper.visible = env.showGrid;
      eng.axesHelper.visible = env.showAxes;
      eng.groundShadowMesh.visible = env.groundShadow;

      const azRad = (env.lightAzimuth * Math.PI) / 180;
      const altRad = (env.lightAltitude * Math.PI) / 180;
      const r = 10;
      eng.dirLight.position.set(
        Math.cos(altRad) * Math.sin(azRad) * r,
        Math.sin(altRad) * r,
        Math.cos(altRad) * Math.cos(azRad) * r
      );
      eng.dirLight.color.set(env.lightColor);
      eng.dirLight.intensity = env.lightIntensity;

      // Rebuild Live Mirror symmetry guide frames
      while (eng.mirrorGuidesGroup.children.length > 0) {
        const ch = eng.mirrorGuidesGroup.children[0] as THREE.Mesh;
        ch.geometry?.dispose();
        eng.mirrorGuidesGroup.remove(ch);
      }
      const addSymPlane = (axis: 'x' | 'y' | 'z', color: number) => {
        const geom = new THREE.PlaneGeometry(7, 5);
        const edges = new THREE.EdgesGeometry(geom);
        const line = new THREE.LineSegments(
          edges,
          new THREE.LineBasicMaterial({
            color,
            transparent: true,
            opacity: 0.45,
          })
        );
        if (axis === 'x') line.rotation.y = Math.PI / 2;
        if (axis === 'y') line.rotation.x = Math.PI / 2;
        line.position.y = 1.5;
        eng.mirrorGuidesGroup.add(line);
      };
      if (mirrorAxes.x) addSymPlane('x', 0xf43f5e);
      if (mirrorAxes.y) addSymPlane('y', 0x10b981);
      if (mirrorAxes.z) addSymPlane('z', 0x38bdf8);

      eng.requestRender();
    }, [props.env, props.mirrorAxes]);

    // Sync Active 3D Guide Mesh & Highlighted Orange Baseline Edge
    useEffect(() => {
      const eng = engineRef.current;
      if (!eng) return;

      while (eng.guideGroup.children.length > 0) {
        const obj = eng.guideGroup.children[0] as any;
        obj.geometry?.dispose();
        obj.material?.dispose();
        eng.guideGroup.remove(obj);
      }

      const guide = props.activeGuide;
      if (guide && guide.state !== 'hidden') {
        const { surfaceGeometry, baselinePoints } =
          buildGuideMeshAndBaseline(guide);
        const mat = createGuideSurfaceMaterial(guide.opacity, true);
        const mesh = new THREE.Mesh(surfaceGeometry, mat);
        mesh.position.fromArray(guide.position);
        mesh.rotation.set(
          guide.rotation[0],
          guide.rotation[1],
          guide.rotation[2]
        );
        mesh.scale.fromArray(guide.scale);
        mesh.userData.isGuideSurface = true;
        mesh.userData.guideDrawable = guide.state === 'drawable';
        eng.guideGroup.add(mesh);

        // Highlighted Orange Baseline on starting edge
        if (baselinePoints.length >= 2 && guide.opacity > 0.01) {
          const lineGeom = new THREE.BufferGeometry().setFromPoints(
            baselinePoints
          );
          const lineMat = new THREE.LineBasicMaterial({
            color: 0xff6b2b,
            linewidth: 3,
          });
          const baselineLine = new THREE.Line(lineGeom, lineMat);
          baselineLine.position.fromArray(guide.position);
          baselineLine.rotation.set(
            guide.rotation[0],
            guide.rotation[1],
            guide.rotation[2]
          );
          baselineLine.scale.fromArray(guide.scale);
          baselineLine.renderOrder = 20;
          eng.guideGroup.add(baselineLine);
        }
      }

      eng.requestRender();
    }, [props.activeGuide]);

    // Sync Stage Reference Resources (2D Image Planes & .OBJ Models)
    useEffect(() => {
      const eng = engineRef.current;
      if (!eng) return;

      while (eng.resourcesGroup.children.length > 0) {
        const obj = eng.resourcesGroup.children[0] as any;
        obj.geometry?.dispose();
        obj.material?.dispose();
        eng.resourcesGroup.remove(obj);
      }

      for (const res of props.resources) {
        if (res.state === 'hidden') continue;
        if (res.kind === 'image_plane' && res.imageDataUrl) {
          const tex = new THREE.TextureLoader().load(res.imageDataUrl, () => {
            eng.requestRender();
          });
          tex.colorSpace = THREE.SRGBColorSpace;
          const mesh = new THREE.Mesh(
            new THREE.PlaneGeometry(4.2, 4.2),
            new THREE.MeshBasicMaterial({
              map: tex,
              side: THREE.DoubleSide,
              transparent: true,
              opacity: 0.72,
            })
          );
          mesh.position.fromArray(res.position);
          mesh.userData.isDrawableResource = res.state === 'drawable';
          eng.resourcesGroup.add(mesh);
        } else if (res.kind === 'obj_model' && res.objText) {
          const geom = parseSimpleObjToGeometry(res.objText);
          const mat = createGuideSurfaceMaterial(0.45, false);
          const mesh = new THREE.Mesh(geom, mat);
          mesh.position.fromArray(res.position);
          mesh.userData.isDrawableResource = res.state === 'drawable';
          eng.resourcesGroup.add(mesh);
        }
      }
      eng.requestRender();
    }, [props.resources]);

    // Sync 3D Strokes & 3D World-Space Joystick Gizmo
    useEffect(() => {
      const eng = engineRef.current;
      if (!eng) return;

      while (eng.strokesGroup.children.length > 0) {
        const obj = eng.strokesGroup.children[0] as THREE.Mesh;
        obj.geometry?.dispose();
        (obj.material as THREE.Material)?.dispose();
        eng.strokesGroup.remove(obj);
      }

      const isolatedGroups = props.groups.filter((g) => g.isolated);
      const visibleGroupIds = new Set(
        (isolatedGroups.length > 0 ? isolatedGroups : props.groups)
          .filter((g) => g.visible)
          .map((g) => g.id)
      );

      let selX = 0,
        selY = 0,
        selZ = 0,
        selCount = 0;

      for (const stroke of props.strokes) {
        if (!visibleGroupIds.has(stroke.groupId)) continue;
        const ptsToRender =
          props.liquifyCompareHold && stroke.originalPoints
            ? stroke.originalPoints
            : stroke.points;
        if (ptsToRender.length < 2) continue;

        if (stroke.selected) {
          for (const p of ptsToRender) {
            selX += p.x;
            selY += p.y;
            selZ += p.z;
            selCount++;
          }
        }

        const mirroredSets = generateMirroredPointSets(
          ptsToRender,
          stroke.mirrorAxes
        );
        for (const pts of mirroredSets) {
          const geom = buildStrokeBufferGeometry(
            pts,
            stroke.brushType,
            stroke.size
          );
          const mat = createStrokeShaderMaterial({
            color: stroke.color,
            opacity: stroke.opacity,
            materialShader: stroke.materialShader,
            pattern: stroke.pattern,
            selected: stroke.selected,
            env: props.env,
          });
          const mesh = new THREE.Mesh(geom, mat);
          mesh.castShadow = !eng.isSoftwareGl && props.env.groundShadow;
          mesh.userData.strokeId = stroke.id;
          eng.strokesGroup.add(mesh);
        }
      }

      // Position 3D World-Space Joystick Gizmo at Selection Centroid
      if (
        (props.show3DGizmo || props.toolMode === 'select') &&
        selCount > 0
      ) {
        interactionRef.current.gizmoCentroid.set(
          selX / selCount,
          selY / selCount,
          selZ / selCount
        );
        eng.joystick3DGizmo.position.copy(
          interactionRef.current.gizmoCentroid
        );
        eng.joystick3DGizmo.visible = true;
      } else {
        eng.joystick3DGizmo.visible = false;
      }

      eng.requestRender();
    }, [
      props.strokes,
      props.groups,
      props.env,
      props.liquifyCompareHold,
      props.show3DGizmo,
      props.toolMode,
    ]);

    // Camera Keyframe Sequence Playback Loop
    useEffect(() => {
      if (!props.flythroughPlaying || props.keyframes.length < 2) return;
      const eng = engineRef.current;
      if (!eng) return;

      let animId = 0;
      let progress = 0;
      let direction = 1;
      const kfs = props.keyframes;

      const stepFlythrough = () => {
        progress += 0.008 * props.flythroughSpeed * direction;
        const maxIdx = kfs.length - 1;

        if (progress >= maxIdx) {
          if (props.flythroughMode === 'once') {
            props.onStopFlythrough();
            return;
          } else if (props.flythroughMode === 'loop') {
            progress = 0;
          } else {
            progress = maxIdx;
            direction = -1;
          }
        } else if (progress < 0) {
          progress = 0;
          direction = 1;
        }

        const idx = Math.min(Math.floor(progress), maxIdx - 1);
        const t = progress - idx;
        const smoothT = t * t * (3 - 2 * t);
        const k0 = kfs[idx];
        const k1 = kfs[idx + 1];

        eng.perspCam.position.set(
          THREE.MathUtils.lerp(k0.position[0], k1.position[0], smoothT),
          THREE.MathUtils.lerp(k0.position[1], k1.position[1], smoothT),
          THREE.MathUtils.lerp(k0.position[2], k1.position[2], smoothT)
        );
        eng.orthoCam.position.copy(eng.perspCam.position);
        eng.controls.target.set(
          THREE.MathUtils.lerp(k0.target[0], k1.target[0], smoothT),
          THREE.MathUtils.lerp(k0.target[1], k1.target[1], smoothT),
          THREE.MathUtils.lerp(k0.target[2], k1.target[2], smoothT)
        );
        eng.controls.update();
        eng.requestRender();
        animId = window.setTimeout(stepFlythrough, 30);
      };

      animId = window.setTimeout(stepFlythrough, 30);
      return () => clearTimeout(animId);
    }, [
      props.flythroughPlaying,
      props.flythroughSpeed,
      props.flythroughMode,
      props.keyframes,
    ]);

    // Helper: Convert clientX/Y to NDC and raycast against drawable 3D Guide or Reference Surfaces
    const raycastDrawableSurface = (
      clientX: number,
      clientY: number,
      fallbackToViewPlane = false
    ): { point: Vec3; normal: Vec3; hitGuide: boolean } | null => {
      const eng = engineRef.current;
      if (!eng) return null;
      const rect = eng.renderer.domElement.getBoundingClientRect();
      _ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      _ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      _raycaster.setFromCamera(_ndc, eng.activeCam);

      const targets: THREE.Object3D[] = [];
      for (const ch of eng.guideGroup.children) {
        if ((ch as THREE.Mesh).isMesh && ch.userData.guideDrawable) {
          targets.push(ch);
        }
      }
      for (const ch of eng.resourcesGroup.children) {
        if ((ch as THREE.Mesh).isMesh && ch.userData.isDrawableResource) {
          targets.push(ch);
        }
      }

      if (targets.length > 0) {
        const hits = _raycaster.intersectObjects(targets, false);
        if (hits.length > 0) {
          const hit = hits[0];
          const worldNorm = hit.face
            ? hit.face.normal
                .clone()
                .transformDirection(hit.object.matrixWorld)
                .normalize()
            : new THREE.Vector3(0, 1, 0);
          // Orient normal toward the camera so front and back faces of 3D Guides both offset outward toward the viewer
          const toCam = eng.activeCam.position
            .clone()
            .sub(hit.point)
            .normalize();
          if (worldNorm.dot(toCam) < 0) {
            worldNorm.negate();
          }
          return {
            point: { x: hit.point.x, y: hit.point.y, z: hit.point.z },
            normal: { x: worldNorm.x, y: worldNorm.y, z: worldNorm.z },
            hitGuide: true,
          };
        }
      }

      if (!fallbackToViewPlane) return null;

      // Fallback plane passing through Orbit Target perpendicular to camera view
      const camDir = new THREE.Vector3();
      eng.activeCam.getWorldDirection(camDir);
      _plane.setFromNormalAndCoplanarPoint(camDir.clone().negate(), eng.controls.target);
      if (_raycaster.ray.intersectPlane(_plane, _vec3A)) {
        return {
          point: { x: _vec3A.x, y: _vec3A.y, z: _vec3A.z },
          normal: { x: -camDir.x, y: -camDir.y, z: -camDir.z },
          hitGuide: false,
        };
      }
      return null;
    };

    // Guide Masking / Occlusion Check: returns true if a 3D vertex is occluded behind the active 3D Guide
    const isPointOccludedByActiveGuide = (pt: Point3D): boolean => {
      const eng = engineRef.current;
      const guide = propsRef.current.activeGuide;
      if (!eng || !guide || guide.state === 'hidden' || guide.opacity <= 0.05) {
        return false;
      }
      const guideMeshes = eng.guideGroup.children.filter(
        (c) => (c as THREE.Mesh).isMesh
      );
      if (guideMeshes.length === 0) return false;

      const camPos = eng.activeCam.position;
      _vec3A.set(pt.x, pt.y, pt.z);
      const distToVertex = camPos.distanceTo(_vec3A);
      const dir = _vec3A.clone().sub(camPos).normalize();
      _raycaster.set(camPos, dir);
      const hits = _raycaster.intersectObjects(guideMeshes, false);
      if (hits.length > 0 && hits[0].distance + 0.06 < distToVertex) {
        return true;
      }
      return false;
    };

    // Render live active stroke preview while drawing
    const updateActiveStrokePreview = (pts: Point3D[]) => {
      const eng = engineRef.current;
      if (!eng) return;
      while (eng.activeStrokePreviewGroup.children.length > 0) {
        const ch = eng.activeStrokePreviewGroup.children[0] as THREE.Mesh;
        ch.geometry?.dispose();
        (ch.material as THREE.Material)?.dispose();
        eng.activeStrokePreviewGroup.remove(ch);
      }
      if (pts.length < 2) {
        eng.requestRender();
        return;
      }
      const p = propsRef.current;
      const mirroredSets = generateMirroredPointSets(pts, p.mirrorAxes);
      for (const sPts of mirroredSets) {
        const geom = buildStrokeBufferGeometry(sPts, p.brushType, p.brushSize);
        const mat = createStrokeShaderMaterial({
          color: p.brushColor,
          opacity: p.brushOpacity,
          materialShader: p.materialShader,
          pattern: p.pattern,
          env: p.env,
        });
        eng.activeStrokePreviewGroup.add(new THREE.Mesh(geom, mat));
      }
      eng.requestRender();
    };

    // Pointer Event Handlers on the Canvas Wrapper
    const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
      const eng = engineRef.current;
      if (!eng) return;
      const p = propsRef.current;
      const inter = interactionRef.current;

      inter.pointerDownScreen = { x: e.clientX, y: e.clientY };
      inter.shapeSnapped = false;

      // Clear any previous timers
      if (inter.longPressTimer) clearTimeout(inter.longPressTimer);
      if (inter.holdStationaryTimer) clearTimeout(inter.holdStationaryTimer);

      // Right or Middle mouse button -> always allow OrbitControls pan/orbit
      if (e.button === 1 || e.button === 2) {
        eng.controls.enabled = true;
        return;
      }

      const rect = eng.renderer.domElement.getBoundingClientRect();
      _ndc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      _ndc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      _raycaster.setFromCamera(_ndc, eng.activeCam);

      // 1. Check 3D World-Space Joystick Gizmo hit first if visible
      if (eng.joystick3DGizmo.visible) {
        const gizmoHits = _raycaster.intersectObjects(
          eng.joystick3DGizmo.children,
          true
        );
        if (gizmoHits.length > 0) {
          const part = gizmoHits[0].object.userData.gizmoPart;
          if (part) {
            eng.controls.enabled = false;
            inter.mode = 'dragging_3d_gizmo';
            inter.gizmoAxis = part;
            const surf = raycastDrawableSurface(e.clientX, e.clientY, true);
            inter.lastPointerWorld = surf ? surf.point : null;
            return;
          }
        }
      }

      // Schedule Long-Press (520ms) to Pin 3D Orbit Point on any 3D curve or grid point
      inter.longPressTimer = window.setTimeout(() => {
        const strokeHits = _raycaster.intersectObjects(
          eng.strokesGroup.children,
          false
        );
        let pinPos: THREE.Vector3 | null = null;
        if (strokeHits.length > 0) {
          pinPos = strokeHits[0].point.clone();
        } else {
          const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
          if (_raycaster.ray.intersectPlane(groundPlane, _vec3B)) {
            pinPos = _vec3B.clone();
          }
        }
        if (pinPos) {
          eng.controls.target.copy(pinPos);
          eng.orbitTargetGizmo.position.copy(pinPos);
          eng.controls.update();
          const coordText = `(${pinPos.x.toFixed(1)}, ${pinPos.y.toFixed(
            1
          )}, ${pinPos.z.toFixed(1)})`;
          setOrbitPinHud(`Pinned ${coordText}`);
          p.onStatusNotice(`Pinned 3D Orbit & DOF Focal Point at ${coordText}`);
          eng.requestRender();
        }
      }, 520);

      // 2. Eyedropper & Injector Modes
      if (p.toolMode === 'eyedropper' || p.toolMode === 'injector') {
        const hits = _raycaster.intersectObjects(
          eng.strokesGroup.children,
          false
        );
        if (hits.length > 0) {
          const strokeId = hits[0].object.userData.strokeId;
          const targetStroke = p.strokes.find((s) => s.id === strokeId);
          if (targetStroke) {
            if (p.toolMode === 'eyedropper') {
              p.onSampleColor(targetStroke.color);
              p.onStatusNotice(`Sampled color ${targetStroke.color}`);
            } else {
              p.onInjectStrokeAttributes(targetStroke);
              p.onStatusNotice(
                `Injected attributes from "${targetStroke.name}"`
              );
            }
          }
        }
        return;
      }

      // 3. Guide Creation Mode (Draw Extrude Guide or Sweep/Bend Guide)
      if (p.toolMode === 'guide') {
        if (
          p.guideCreationMode === 'draw_guide' ||
          p.guideCreationMode === 'bend_guide'
        ) {
          const surf = raycastDrawableSurface(e.clientX, e.clientY, true);
          if (surf) {
            eng.controls.enabled = false;
            inter.mode =
              p.guideCreationMode === 'bend_guide' && p.activeGuide
                ? 'bending_guide'
                : 'drawing_guide';
            inter.guideDraftWorldPts = [surf.point];
            return;
          }
        }
      }

      // 4. Erase / Vacuum Mode
      if (p.toolMode === 'erase' || p.toolMode === 'vacuum') {
        const surf = raycastDrawableSurface(e.clientX, e.clientY, true);
        if (surf) {
          eng.controls.enabled = false;
          inter.mode = 'erasing';
          applyEraseOrVacuumAt(surf.point);
          return;
        }
      }

      // 5. 3D Liquify Mode
      if (p.toolMode === 'liquify') {
        const surf = raycastDrawableSurface(e.clientX, e.clientY, true);
        if (surf) {
          eng.controls.enabled = false;
          inter.mode = 'liquifying';
          inter.lastPointerWorld = surf.point;
          // Store originalPoints snapshot on first liquify touch for Compare / Undo All
          const snapshotStrokes = p.strokes.map((s) => ({
            ...s,
            originalPoints: s.originalPoints || s.points.map((pt) => ({ ...pt })),
          }));
          p.onChangeStrokes(snapshotStrokes, false);
          return;
        }
      }

      // 6. Select Mode (Tap curve or drag 2D Lasso box)
      if (p.toolMode === 'select') {
        const hits = _raycaster.intersectObjects(
          eng.strokesGroup.children,
          false
        );
        if (hits.length > 0) {
          const hitPt = hits[0].point;
          const occluded = isPointOccludedByActiveGuide({
            x: hitPt.x,
            y: hitPt.y,
            z: hitPt.z,
            pressure: 1,
            nx: 0,
            ny: 1,
            nz: 0,
          });
          if (!occluded) {
            const strokeId = hits[0].object.userData.strokeId;
            const next = p.strokes.map((s) =>
              s.id === strokeId
                ? { ...s, selected: !s.selected }
                : e.shiftKey
                ? s
                : { ...s, selected: false }
            );
            p.onChangeStrokes(next, false);
            return;
          }
        }
        // Start screen-space Lasso selection
        eng.controls.enabled = false;
        inter.mode = 'lasso_select';
        setLassoRect({ x: e.clientX, y: e.clientY, w: 0, h: 0 });
        return;
      }

      // 7. Draw Mode: Raycast onto active 3D Guide (or drawable reference surface)
      // If pointer hits the 3D Guide, project a 3D stroke onto the guide!
      // If pointer is in empty space outside the guide, OrbitControls rotates the camera!
      if (p.toolMode === 'draw') {
        const hit = raycastDrawableSurface(
          e.clientX,
          e.clientY,
          !p.activeGuide || p.activeGuide.state === 'hidden'
        );
        if (hit) {
          if (inter.longPressTimer) {
            clearTimeout(inter.longPressTimer);
            inter.longPressTimer = null;
          }
          eng.controls.enabled = false;
          inter.mode = 'drawing_stroke';
          const pressure =
            e.pointerType === 'pen' && e.pressure > 0 ? e.pressure : 0.72;
          const pt: Point3D = {
            x: hit.point.x,
            y: hit.point.y,
            z: hit.point.z,
            pressure,
            nx: hit.normal.x,
            ny: hit.normal.y,
            nz: hit.normal.z,
          };
          inter.springFilter.reset(pt);
          inter.rawPoints = [pt];
          updateActiveStrokePreview(inter.rawPoints);
          return;
        }
      }

      // Otherwise enable turntable camera orbit
      eng.controls.enabled = true;
    };

    const applyEraseOrVacuumAt = (worldPos: Vec3) => {
      const p = propsRef.current;
      const radiusWorld = Math.max(0.18, (p.brushSize / 100) * 0.45);

      if (p.toolMode === 'vacuum') {
        const remaining = p.strokes.filter(
          (s) =>
            !vacuumHitStroke(
              s,
              worldPos,
              radiusWorld,
              isPointOccludedByActiveGuide
            )
        );
        if (remaining.length !== p.strokes.length) {
          p.onChangeStrokes(remaining, true);
        }
      } else {
        let anyModified = false;
        const nextStrokes: Stroke3D[] = [];
        for (const s of p.strokes) {
          const res = eraseSplitStroke(
            s,
            worldPos,
            radiusWorld,
            isPointOccludedByActiveGuide
          );
          if (res.modified) anyModified = true;
          nextStrokes.push(...res.resultingStrokes);
        }
        if (anyModified) {
          p.onChangeStrokes(nextStrokes, false);
        }
      }
    };

    const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
      const eng = engineRef.current;
      if (!eng) return;
      const p = propsRef.current;
      const inter = interactionRef.current;

      // Cancel long-press orbit pin if pointer moved > 6px
      if (
        inter.longPressTimer &&
        Math.hypot(
          e.clientX - inter.pointerDownScreen.x,
          e.clientY - inter.pointerDownScreen.y
        ) > 6
      ) {
        clearTimeout(inter.longPressTimer);
        inter.longPressTimer = null;
      }

      if (inter.mode === 'idle') return;

      // 3D World-Space Joystick Dragging
      if (inter.mode === 'dragging_3d_gizmo' && inter.gizmoAxis) {
        const surf = raycastDrawableSurface(e.clientX, e.clientY, true);
        if (!surf || !inter.lastPointerWorld) return;
        const delta = {
          x: surf.point.x - inter.lastPointerWorld.x,
          y: surf.point.y - inter.lastPointerWorld.y,
          z: surf.point.z - inter.lastPointerWorld.z,
        };
        inter.lastPointerWorld = surf.point;

        const axis = inter.gizmoAxis;
        const centroid = inter.gizmoCentroid;

        const nextStrokes = p.strokes.map((s) => {
          if (!s.selected) return s;
          if (axis === 'x' || axis === 'y' || axis === 'z') {
            return {
              ...s,
              points: s.points.map((pt) => ({
                ...pt,
                x: pt.x + (axis === 'x' ? delta.x : 0),
                y: pt.y + (axis === 'y' ? delta.y : 0),
                z: pt.z + (axis === 'z' ? delta.z : 0),
              })),
            };
          }
          // Axis rotation or trackball free rotation around 3D centroid
          const rotAxis =
            axis === 'rx'
              ? new THREE.Vector3(1, 0, 0)
              : axis === 'ry'
              ? new THREE.Vector3(0, 1, 0)
              : axis === 'rz'
              ? new THREE.Vector3(0, 0, 1)
              : new THREE.Vector3(-delta.y, delta.x, 0).normalize();
          const angle = (delta.x + delta.y) * 0.85;
          _quat.setFromAxisAngle(rotAxis, angle);
          return {
            ...s,
            points: s.points.map((pt) => {
              const v = new THREE.Vector3(pt.x, pt.y, pt.z)
                .sub(centroid)
                .applyQuaternion(_quat)
                .add(centroid);
              return { ...pt, x: v.x, y: v.y, z: v.z };
            }),
          };
        });
        p.onChangeStrokes(nextStrokes, false);
        return;
      }

      // Drawing 3D Stroke on Active 3D Guide
      if (inter.mode === 'drawing_stroke') {
        const hit = raycastDrawableSurface(e.clientX, e.clientY, true);
        if (!hit) return;

        const pressure =
          e.pointerType === 'pen' && e.pressure > 0 ? e.pressure : 0.75;
        const rawPt: Point3D = {
          x: hit.point.x,
          y: hit.point.y,
          z: hit.point.z,
          pressure,
          nx: hit.normal.x,
          ny: hit.normal.y,
          nz: hit.normal.z,
        };

        const smoothed = inter.springFilter.step(rawPt, p.strokeStability);
        const last = inter.rawPoints[inter.rawPoints.length - 1];
        if (!last || vec3Distance(last, smoothed) > 0.03) {
          if (inter.shapeSnapped && p.shapeAssist !== 'off') {
            // Endpoint adjustment after press-and-hold shape snap
            inter.rawPoints[inter.rawPoints.length - 1] = smoothed;
            const snapped = applyShapeAssistance(
              inter.rawPoints,
              p.shapeAssist,
              1.0
            );
            updateActiveStrokePreview(snapped);
          } else {
            inter.rawPoints.push(smoothed);
            const previewPts =
              p.shapeAssist !== 'off'
                ? applyShapeAssistance(inter.rawPoints, p.shapeAssist, 1.0)
                : inter.rawPoints;
            updateActiveStrokePreview(previewPts);
          }
        }

        // Press-and-hold shape snap timer (380ms stationary while holding pen)
        if (inter.holdStationaryTimer) clearTimeout(inter.holdStationaryTimer);
        if (p.shapeAssist === 'off') {
          inter.holdStationaryTimer = window.setTimeout(() => {
            if (
              inter.mode === 'drawing_stroke' &&
              inter.rawPoints.length >= 4
            ) {
              inter.shapeSnapped = true;
              const snapped = applyShapeAssistance(
                inter.rawPoints,
                'auto',
                1.0
              );
              updateActiveStrokePreview(snapped);
              p.onStatusNotice(
                'Shape Assist triggered — drag to adjust endpoint before lifting'
              );
            }
          }, 420);
        }
        return;
      }

      // Drawing or Bending 3D Guide
      if (inter.mode === 'drawing_guide' || inter.mode === 'bending_guide') {
        const surf = raycastDrawableSurface(e.clientX, e.clientY, true);
        if (!surf) return;
        const last =
          inter.guideDraftWorldPts[inter.guideDraftWorldPts.length - 1];
        if (!last || vec3Distance(last, surf.point) > 0.08) {
          inter.guideDraftWorldPts.push(surf.point);
          if (inter.guideDraftWorldPts.length >= 2) {
            if (inter.mode === 'drawing_guide') {
              const camDir = new THREE.Vector3();
              eng.activeCam.getWorldDirection(camDir);
              p.onChangeActiveGuide({
                id: `guide_ext_${Date.now()}`,
                name: 'Extruded Ribbon Guide',
                type: 'extrude',
                opacity: p.activeGuide?.opacity ?? 0.5,
                state: 'drawable',
                baselinePoints: [...inter.guideDraftWorldPts],
                extrudeDir: { x: camDir.x, y: camDir.y, z: camDir.z },
                extrudeDepth: 5.2,
                tension: 0.5,
                segments: 24,
                position: [0, 0, 0],
                rotation: [0, 0, 0],
                scale: [1, 1, 1],
              });
            } else if (inter.mode === 'bending_guide' && p.activeGuide) {
              p.onChangeActiveGuide({
                ...p.activeGuide,
                type: 'bend',
                sweepPoints: [...inter.guideDraftWorldPts],
              });
            }
          }
        }
        return;
      }

      // Erasing / Vacuuming
      if (inter.mode === 'erasing') {
        const surf = raycastDrawableSurface(e.clientX, e.clientY, true);
        if (surf) {
          applyEraseOrVacuumAt(surf.point);
        }
        return;
      }

      // 3D Liquify Deformation
      if (inter.mode === 'liquifying') {
        const surf = raycastDrawableSurface(e.clientX, e.clientY, true);
        if (!surf || !inter.lastPointerWorld) return;
        const pushDelta = {
          x: surf.point.x - inter.lastPointerWorld.x,
          y: surf.point.y - inter.lastPointerWorld.y,
          z: surf.point.z - inter.lastPointerWorld.z,
        };
        inter.lastPointerWorld = surf.point;

        const hasSelection = p.strokes.some((s) => s.selected);
        const nextStrokes = p.strokes.map((s) => {
          if (hasSelection && !s.selected) return s;
          return {
            ...s,
            points: liquifyDeformPoints(
              s.points,
              p.liquifyMode,
              surf.point,
              p.liquifyRadius,
              p.liquifyStrength,
              pushDelta
            ),
          };
        });
        p.onChangeStrokes(nextStrokes, false);
        return;
      }

      // Screen-Space Lasso Selection
      if (inter.mode === 'lasso_select') {
        const x = Math.min(inter.pointerDownScreen.x, e.clientX);
        const y = Math.min(inter.pointerDownScreen.y, e.clientY);
        const w = Math.abs(e.clientX - inter.pointerDownScreen.x);
        const h = Math.abs(e.clientY - inter.pointerDownScreen.y);
        setLassoRect({ x, y, w, h });
      }
    };

    const handlePointerUp = () => {
      const eng = engineRef.current;
      if (!eng) return;
      const p = propsRef.current;
      const inter = interactionRef.current;

      if (inter.longPressTimer) {
        clearTimeout(inter.longPressTimer);
        inter.longPressTimer = null;
      }
      if (inter.holdStationaryTimer) {
        clearTimeout(inter.holdStationaryTimer);
        inter.holdStationaryTimer = null;
      }

      if (inter.mode === 'drawing_stroke') {
        let finalPts = inter.rawPoints;
        if (p.shapeAssist !== 'off') {
          finalPts = applyShapeAssistance(finalPts, p.shapeAssist, 1.0);
        } else if (inter.shapeSnapped) {
          finalPts = applyShapeAssistance(finalPts, 'auto', 1.0);
        }

        if (finalPts.length >= 2) {
          const newStroke: Stroke3D = {
            id: `stk_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            name: `${
              p.brushType === 'chisel' ? 'Chisel Ribbon' : 'Pointed Curve'
            } ${p.strokes.length + 1}`,
            groupId: p.activeGroupId,
            points: finalPts,
            brushType: p.brushType,
            size: p.brushSize,
            opacity: p.brushOpacity,
            color: p.brushColor,
            materialShader: p.materialShader,
            pattern: { ...p.pattern },
            mirrorAxes: { ...p.mirrorAxes },
          };
          p.onChangeStrokes([...p.strokes, newStroke], true);
        }
        inter.rawPoints = [];
        updateActiveStrokePreview([]);
      } else if (inter.mode === 'lasso_select' && lassoRect) {
        const rect = eng.renderer.domElement.getBoundingClientRect();
        if (lassoRect.w > 8 && lassoRect.h > 8) {
          const next = p.strokes.map((s) => {
            let inside = false;
            for (const pt of s.points) {
              if (isPointOccludedByActiveGuide(pt)) continue;
              _vec3A.set(pt.x, pt.y, pt.z).project(eng.activeCam);
              const sx = ((_vec3A.x + 1) / 2) * rect.width + rect.left;
              const sy = ((-_vec3A.y + 1) / 2) * rect.height + rect.top;
              if (
                sx >= lassoRect.x &&
                sx <= lassoRect.x + lassoRect.w &&
                sy >= lassoRect.y &&
                sy <= lassoRect.y + lassoRect.h
              ) {
                inside = true;
                break;
              }
            }
            return { ...s, selected: inside };
          });
          p.onChangeStrokes(next, false);
        }
        setLassoRect(null);
      }

      inter.mode = 'idle';
      inter.gizmoAxis = null;
      eng.controls.enabled = true;
      eng.requestRender();
    };

    const handleDoubleClick = (e: React.MouseEvent<HTMLDivElement>) => {
      // Double-tap / double-click on empty viewport snaps to nearest orthographic Perfect View
      const eng = engineRef.current;
      if (!eng) return;
      const rect = eng.renderer.domElement.getBoundingClientRect();
      _ndc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      _ndc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      _raycaster.setFromCamera(_ndc, eng.activeCam);
      const hits = _raycaster.intersectObjects(
        eng.strokesGroup.children,
        false
      );
      if (hits.length === 0 && ref && 'current' in ref && ref.current) {
        ref.current.snapToPerfectView();
      }
    };

    // Post-processing CSS / SVG overlay filters for Pixelation, DOF blur, and Film Grain
    const pixelScale = props.env.pixelation > 1 ? props.env.pixelation : 1;

    return (
      <div
        className="relative w-screen h-screen overflow-hidden bg-[#0B0D13]"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onDoubleClick={handleDoubleClick}
        onContextMenu={(e) => e.preventDefault()}
      >
        {/* Dedicated Empty WebGL Mount Container (Never Re-mounted) */}
        <div
          ref={canvasMountRef}
          data-testid="webgl-viewport-container"
          style={{
            filter:
              props.env.dofEnabled && props.env.dofAperture > 0.4
                ? `contrast(${1 + props.env.bloomIntensity * 0.08})`
                : undefined,
            imageRendering: pixelScale > 1 ? 'pixelated' : 'auto',
          }}
          className="w-full h-full"
        />

        {/* Quiet Minimal Spec Telemetry Strip (Top-Left below TopBar) */}
        <div className="fixed top-16 left-6 z-20 pointer-events-none flex items-center gap-2 text-xs text-slate-400 font-mono-tabular whitespace-nowrap overflow-hidden max-w-[calc(100vw-3rem)]">
          <span className="text-slate-200 font-medium shrink-0">{activeViewBadge}</span>
          <span aria-hidden="true" className="shrink-0">·</span>
          <span className="shrink-0">{props.strokes.length} Curves</span>
          {props.activeGuide && (
            <>
              <span aria-hidden="true" className="shrink-0">·</span>
              <span className="text-sky-300 shrink-0">
                Guide: {props.activeGuide.type.toUpperCase()}
              </span>
            </>
          )}
          <span aria-hidden="true" className="hidden sm:inline shrink-0">·</span>
          <span className="hidden sm:inline truncate">Orbit: {orbitPinHud}</span>
        </div>

        {/* Lasso Selection Box Overlay */}
        {lassoRect && (
          <div
            style={{
              transform: `translate3d(${lassoRect.x}px, ${lassoRect.y}px, 0)`,
              width: `${lassoRect.w}px`,
              height: `${lassoRect.h}px`,
            }}
            className="fixed top-0 left-0 z-20 border border-amber-400 bg-amber-400/10 pointer-events-none rounded-sm"
          />
        )}
      </div>
    );
  }
);
