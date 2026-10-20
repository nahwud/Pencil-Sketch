import {
  CameraKeyframe,
  EnvironmentSettings,
  GroupLayer,
  Guide3D,
  Point3D,
  ReferenceResource,
  Stroke3D,
  Vec3,
} from '../types/studio';

export const INITIAL_ENVIRONMENT: EnvironmentSettings = {
  showGrid: true,
  showAxes: true,
  bgColor: '#0B0D13',
  bgImage: null,
  fogEnabled: true,
  fogDensity: 0.22,
  lightAzimuth: 42,
  lightAltitude: 54,
  lightColor: '#FFF4E0',
  lightIntensity: 1.35,
  groundShadow: true,
  toonShading: false,
  bloomIntensity: 0.65,
  dofEnabled: false,
  dofAperture: 0.35,
  filmGrain: 0.08,
  pixelation: 1,
};

export const INITIAL_GROUPS: GroupLayer[] = [
  {
    id: 'grp_hull',
    name: '01. Aero Canopy & Fairing',
    visible: true,
    isolated: false,
    locked: false,
    colorTag: '#FF6B2B',
  },
  {
    id: 'grp_frame',
    name: '02. Structural Chassis Ribs',
    visible: true,
    isolated: false,
    locked: false,
    colorTag: '#38BDF8',
  },
  {
    id: 'grp_accents',
    name: '03. Luminous Thruster Coils',
    visible: true,
    isolated: false,
    locked: false,
    colorTag: '#F59E0B',
  },
];

function createArcPoints(
  fn: (t: number) => { pos: Vec3; normal: Vec3; pressure: number },
  steps = 28
): Point3D[] {
  const pts: Point3D[] = [];
  for (let i = 0; i < steps; i++) {
    const t = i / (steps - 1);
    const { pos, normal, pressure } = fn(t);
    pts.push({
      x: pos.x,
      y: pos.y,
      z: pos.z,
      pressure,
      nx: normal.x,
      ny: normal.y,
      nz: normal.z,
    });
  }
  return pts;
}

export function createInitialGuide(): Guide3D {
  // A sculpted aerodynamic dome/canopy 3D Guide created via Bend Guide (arch baseline swept along longitudinal curve)
  const baseline: Vec3[] = [];
  const steps = 25;
  for (let i = 0; i < steps; i++) {
    const u = (i / (steps - 1)) * 2 - 1; // -1 to 1
    const x = u * 2.4;
    const y = Math.cos(u * Math.PI * 0.48) * 1.35;
    baseline.push({ x, y, z: -2.6 });
  }

  const sweep: Vec3[] = [];
  for (let j = 0; j < 20; j++) {
    const v = j / 19; // 0 to 1
    const z = -2.6 + v * 5.2;
    const y = Math.sin(v * Math.PI) * 0.85 + 0.4;
    sweep.push({ x: 0, y, z });
  }

  return {
    id: 'guide_canopy_main',
    name: 'Aero Canopy Sweep Guide',
    type: 'bend',
    opacity: 0.45,
    state: 'drawable',
    baselinePoints: baseline,
    extrudeDir: { x: 0, y: 0, z: 1 },
    extrudeDepth: 5.0,
    sweepPoints: sweep,
    tension: 0.55,
    segments: 24,
    position: [0, 0, 0],
    rotation: [0, 0, 0],
    scale: [1, 1, 1],
  };
}

export function createInitialStrokes(): Stroke3D[] {
  const strokes: Stroke3D[] = [];

  // 1. Mirrored Spine Crest Arch (X-mirrored pointed tube)
  strokes.push({
    id: 'stk_canopy_spine',
    name: 'Canopy Dorsal Rib',
    groupId: 'grp_hull',
    brushType: 'pointed',
    size: 46,
    opacity: 1.0,
    color: '#FF6B2B',
    materialShader: 'shaded',
    pattern: { type: 'none', intensity: 0.4, angle: 0, contrast: 1.2 },
    mirrorAxes: { x: true, y: false, z: false },
    points: createArcPoints((t) => {
      const z = -2.5 + t * 5.0;
      const arch = Math.sin(t * Math.PI);
      const x = 0.25 + arch * 0.55;
      const y = 1.45 + arch * 0.95;
      return {
        pos: { x, y, z },
        normal: { x: 0.3, y: 0.95, z: 0 },
        pressure: 0.35 + 0.65 * arch,
      };
    }, 32),
  });

  // 2. Lateral Sweeping Chisel Fairing (X-mirrored flat chisel ribbon with line pattern)
  strokes.push({
    id: 'stk_lateral_wing',
    name: 'Lateral Chisel Fairing',
    groupId: 'grp_hull',
    brushType: 'chisel',
    size: 72,
    opacity: 0.96,
    color: '#F8FAFC',
    materialShader: 'shaded',
    pattern: { type: 'line', intensity: 0.45, angle: 35, contrast: 1.4 },
    mirrorAxes: { x: true, y: false, z: false },
    points: createArcPoints((t) => {
      const z = -2.4 + t * 4.8;
      const flare = Math.sin(t * Math.PI * 0.85);
      const x = 0.95 + flare * 1.15;
      const y = 0.85 + Math.cos((t - 0.4) * 2.2) * 0.55;
      return {
        pos: { x, y, z },
        normal: { x: 0.6, y: 0.8, z: 0 },
        pressure: 0.5 + 0.45 * flare,
      };
    }, 32),
  });

  // 3. Structural Transverse Ribs (3 ribs along Z)
  [-1.4, 0.0, 1.4].forEach((zPos, idx) => {
    const heightScale = idx === 1 ? 1.25 : 0.95;
    strokes.push({
      id: `stk_rib_${idx}`,
      name: `Transverse Rib 0${idx + 1}`,
      groupId: 'grp_frame',
      brushType: 'pointed',
      size: 36,
      opacity: 1.0,
      color: '#38BDF8',
      materialShader: 'shaded',
      pattern: { type: 'cross', intensity: 0.35, angle: 45, contrast: 1.2 },
      mirrorAxes: { x: false, y: false, z: false },
      points: createArcPoints((t) => {
        const u = t * 2 - 1; // -1 to 1
        const x = u * 2.15 * heightScale;
        const y = Math.cos(u * Math.PI * 0.48) * 1.55 * heightScale + 0.55;
        return {
          pos: { x, y, z: zPos },
          normal: { x: u * 0.4, y: 0.9, z: 0 },
          pressure: 0.5 + 0.4 * (1 - Math.abs(u)),
        };
      }, 28),
    });
  });

  // 4. Luminous Thruster Ring & Energy Coils (Glow shader + Dot pattern)
  strokes.push({
    id: 'stk_thruster_halo',
    name: 'Plasma Intake Ring',
    groupId: 'grp_accents',
    brushType: 'pointed',
    size: 52,
    opacity: 1.0,
    color: '#F59E0B',
    materialShader: 'glow',
    pattern: { type: 'dot', intensity: 0.55, angle: 0, contrast: 1.6 },
    mirrorAxes: { x: true, y: false, z: true },
    points: createArcPoints((t) => {
      const a = t * Math.PI;
      const r = 0.72;
      const x = 0.85 + Math.cos(a) * r * 0.5;
      const y = 0.95 + Math.sin(a) * r;
      const z = 1.65 + Math.cos(a) * 0.35;
      return {
        pos: { x, y, z },
        normal: { x: 0, y: 0.7, z: 0.7 },
        pressure: 0.75,
      };
    }, 26),
  });

  return strokes;
}

export const INITIAL_RESOURCES: ReferenceResource[] = [
  {
    id: 'res_guide_canopy',
    name: 'Aero Canopy Sweep Guide',
    kind: 'saved_guide',
    state: 'drawable',
    guideData: createInitialGuide(),
    position: [0, 0, 0],
    scale: 1,
  },
  {
    id: 'res_guide_sphere',
    name: 'Orbital Core Sphere Guide',
    kind: 'saved_guide',
    state: 'visible',
    guideData: {
      id: 'guide_sphere_preset',
      name: 'Orbital Core Sphere Guide',
      type: 'sphere',
      opacity: 0.4,
      state: 'drawable',
      baselinePoints: [],
      extrudeDir: { x: 0, y: 0, z: 1 },
      extrudeDepth: 4,
      tension: 0.5,
      segments: 24,
      position: [0, 1.2, 0],
      rotation: [0, 0, 0],
      scale: [1, 1, 1],
    },
    position: [0, 1.2, 0],
    scale: 1,
  },
];

export const INITIAL_CAMERA_KEYFRAMES: CameraKeyframe[] = [
  {
    id: 'cam_kf_1',
    name: 'Three-Quarter Studio',
    position: [5.4, 3.8, 6.2],
    target: [0, 1.1, 0],
    fovMm: 35,
    ortho: false,
  },
  {
    id: 'cam_kf_2',
    name: 'Profile Elevation',
    position: [7.8, 1.6, 0.2],
    target: [0, 1.1, 0],
    fovMm: 50,
    ortho: false,
  },
  {
    id: 'cam_kf_3',
    name: 'Top Plan Blueprint',
    position: [0.1, 8.8, 0.1],
    target: [0, 0.8, 0],
    fovMm: 70,
    ortho: false,
  },
];
