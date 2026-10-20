export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface Point3D extends Vec3 {
  pressure: number;
  nx: number;
  ny: number;
  nz: number;
}

export type BrushTipType = 'pointed' | 'chisel';

export type MaterialShaderType = 'shadeless' | 'shaded' | 'glow' | 'cutout';

export type ProceduralPatternType =
  | 'none'
  | 'dot'
  | 'line'
  | 'cross'
  | 'terrazzo'
  | 'stippled';

export interface PatternSettings {
  type: ProceduralPatternType;
  intensity: number; // 0 to 1
  angle: number; // 0 to 360 degrees
  contrast: number; // 0.1 to 3.0
}

export type ShapeAssistType = 'off' | 'auto' | 'line' | 'arc' | 'curve' | 'circle';

export interface MirrorAxes {
  x: boolean;
  y: boolean;
  z: boolean;
}

export interface Stroke3D {
  id: string;
  name: string;
  groupId: string;
  points: Point3D[];
  brushType: BrushTipType;
  size: number; // 1mm to 300mm
  opacity: number; // 0 to 1
  color: string; // Hex color
  materialShader: MaterialShaderType;
  pattern: PatternSettings;
  mirrorAxes: MirrorAxes;
  selected?: boolean;
  originalPoints?: Point3D[]; // Stored during 3D Liquify for Compare / Undo All
}

export type GuideType =
  | 'extrude'
  | 'bend'
  | 'loft'
  | 'cube'
  | 'pyramid'
  | 'sphere'
  | 'tube';

export type ResourceState = 'drawable' | 'visible' | 'hidden';

export interface Guide3D {
  id: string;
  name: string;
  type: GuideType;
  opacity: number; // 0 to 1
  state: ResourceState;
  baselinePoints: Vec3[];
  extrudeDir: Vec3;
  extrudeDepth: number;
  sweepPoints?: Vec3[];
  loftProfiles?: Vec3[][];
  tension: number; // 0 (sharp) to 1 (smooth)
  segments: number; // 3 to 64 (morphs pyramid->cone, cube->cylinder)
  position: [number, number, number];
  rotation: [number, number, number];
  scale: [number, number, number];
}

export interface GroupLayer {
  id: string;
  name: string;
  visible: boolean;
  isolated: boolean;
  locked: boolean;
  colorTag: string;
}

export interface ReferenceResource {
  id: string;
  name: string;
  kind: 'saved_guide' | 'image_plane' | 'obj_model';
  state: ResourceState;
  guideData?: Guide3D;
  imageDataUrl?: string;
  objText?: string;
  position: [number, number, number];
  scale: number;
}

export interface EnvironmentSettings {
  showGrid: boolean;
  showAxes: boolean;
  bgColor: string;
  bgImage: string | null;
  fogEnabled: boolean;
  fogDensity: number;
  lightAzimuth: number; // 0 to 360 deg
  lightAltitude: number; // 5 to 90 deg
  lightColor: string;
  lightIntensity: number;
  groundShadow: boolean;
  toonShading: boolean;
  bloomIntensity: number; // 0 to 2
  dofEnabled: boolean;
  dofAperture: number; // 0 to 1
  filmGrain: number; // 0 to 1
  pixelation: number; // 1 (off) to 12 (chunky pixels)
}

export interface CameraKeyframe {
  id: string;
  name: string;
  position: [number, number, number];
  target: [number, number, number];
  fovMm: number; // 10mm to 500mm focal length
  ortho: boolean;
}

export type ToolMode =
  | 'draw'
  | 'guide'
  | 'erase'
  | 'vacuum'
  | 'select'
  | 'liquify'
  | 'eyedropper'
  | 'injector';

export type GuideCreationMode =
  | 'draw_guide'
  | 'bend_guide'
  | 'loft_guide'
  | 'primitive_guide';

export type LiquifyMode = 'push' | 'pinch' | 'comb';

export type PerfectViewName = 'Front' | 'Back' | 'Left' | 'Right' | 'Top' | 'Bottom';
