import {
  MirrorAxes,
  Point3D,
  ShapeAssistType,
  Stroke3D,
  Vec3,
} from '../types/studio';

// Basic vector math utilities
export function vec3Add(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z };
}

export function vec3Sub(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

export function vec3Scale(a: Vec3, s: number): Vec3 {
  return { x: a.x * s, y: a.y * s, z: a.z * s };
}

export function vec3Dot(a: Vec3, b: Vec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

export function vec3Cross(a: Vec3, b: Vec3): Vec3 {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

export function vec3Length(a: Vec3): number {
  return Math.sqrt(a.x * a.x + a.y * a.y + a.z * a.z);
}

export function vec3Distance(a: Vec3, b: Vec3): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  const dz = a.z - b.z;
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

export function vec3Normalize(a: Vec3): Vec3 {
  const len = vec3Length(a);
  if (len < 1e-8) return { x: 0, y: 1, z: 0 };
  return { x: a.x / len, y: a.y / len, z: a.z / len };
}

export function vec3Lerp(a: Vec3, b: Vec3, t: number): Vec3 {
  return {
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
    z: a.z + (b.z - a.z) * t,
  };
}

/**
 * Convert camera focal length in millimeters (10mm - 500mm, 35mm full-frame sensor height = 24mm)
 * to vertical Field of View in degrees.
 */
export function focalLengthMmToFovDeg(focalMm: number): number {
  const clamped = Math.max(10, Math.min(500, focalMm));
  const sensorHeightMm = 24;
  const rad = 2 * Math.atan(sensorHeightMm / (2 * clamped));
  return (rad * 180) / Math.PI;
}

/**
 * Stable Strokes Spring-Smoothing Filter
 * Smooths raw pointer/S Pen 3D input points using a damped spring filter.
 */
export class SpringStrokeFilter {
  private pos: Vec3 | null = null;
  private vel: Vec3 = { x: 0, y: 0, z: 0 };

  reset(initial?: Vec3) {
    this.pos = initial ? { ...initial } : null;
    this.vel = { x: 0, y: 0, z: 0 };
  }

  step(target: Point3D, stability: number): Point3D {
    if (!this.pos || stability <= 0.01) {
      this.pos = { x: target.x, y: target.y, z: target.z };
      this.vel = { x: 0, y: 0, z: 0 };
      return { ...target };
    }
    // Map stability [0, 1] to spring stiffness and damping
    const alpha = Math.max(0.08, 1 - stability * 0.85);
    const damping = 0.65;
    this.vel = {
      x: (this.vel.x + (target.x - this.pos.x) * alpha) * damping,
      y: (this.vel.y + (target.y - this.pos.y) * alpha) * damping,
      z: (this.vel.z + (target.z - this.pos.z) * alpha) * damping,
    };
    this.pos = {
      x: this.pos.x + this.vel.x,
      y: this.pos.y + this.vel.y,
      z: this.pos.z + this.vel.z,
    };
    return {
      ...target,
      x: this.pos.x,
      y: this.pos.y,
      z: this.pos.z,
    };
  }
}

/**
 * Catmull-Rom spline interpolation with configurable tension (0 = sharp linear, 0.5 = standard, 1 = extra smooth)
 */
export function evaluateCatmullRom(
  p0: Vec3,
  p1: Vec3,
  p2: Vec3,
  p3: Vec3,
  t: number,
  tension = 0.5
): Vec3 {
  if (tension <= 0.02) {
    return vec3Lerp(p1, p2, t);
  }
  const s = tension;
  const t2 = t * t;
  const t3 = t2 * t;

  const m1x = s * (p2.x - p0.x);
  const m1y = s * (p2.y - p0.y);
  const m1z = s * (p2.z - p0.z);

  const m2x = s * (p3.x - p1.x);
  const m2y = s * (p3.y - p1.y);
  const m2z = s * (p3.z - p1.z);

  const h00 = 2 * t3 - 3 * t2 + 1;
  const h10 = t3 - 2 * t2 + t;
  const h01 = -2 * t3 + 3 * t2;
  const h11 = t3 - t2;

  return {
    x: h00 * p1.x + h10 * m1x + h01 * p2.x + h11 * m2x,
    y: h00 * p1.y + h10 * m1y + h01 * p2.y + h11 * m2y,
    z: h00 * p1.z + h10 * m1z + h01 * p2.z + h11 * m2z,
  };
}

/**
 * Resample a polyline of Vec3 or Point3D into `count` evenly spaced points along arc length.
 */
export function resamplePolyline(
  points: Vec3[],
  count: number,
  tension = 0.5
): Vec3[] {
  if (points.length === 0) return [];
  if (points.length === 1 || count <= 1) return [{ ...points[0] }];

  const result: Vec3[] = [];
  const n = points.length;
  for (let i = 0; i < count; i++) {
    const u = (i / (count - 1)) * (n - 1);
    const idx = Math.min(Math.floor(u), n - 2);
    const localT = u - idx;
    const p0 = points[Math.max(0, idx - 1)];
    const p1 = points[idx];
    const p2 = points[idx + 1];
    const p3 = points[Math.min(n - 1, idx + 2)];
    result.push(evaluateCatmullRom(p0, p1, p2, p3, localT, tension));
  }
  return result;
}

/**
 * Draw Shape Assistance Recognizer & Generator
 * Automatically classifies or snaps a freehand 3D stroke to 'line', 'arc', 'curve', or 'circle'.
 */
export function classifyStrokeShape(points: Point3D[]): Exclude<ShapeAssistType, 'off' | 'auto'> {
  if (points.length < 4) return 'line';
  const start = points[0];
  const end = points[points.length - 1];
  const chordLen = vec3Distance(start, end);

  let pathLen = 0;
  for (let i = 1; i < points.length; i++) {
    pathLen += vec3Distance(points[i - 1], points[i]);
  }
  if (pathLen < 1e-5) return 'line';

  // Closed loop check -> Circle
  if (chordLen / pathLen < 0.23 && points.length >= 6) {
    return 'circle';
  }

  // Straightness ratio check -> Line
  if (chordLen / pathLen > 0.94) {
    return 'line';
  }

  // Max deviation from chord for Arc vs multi-inflection Curve
  const chordDir = vec3Normalize(vec3Sub(end, start));
  let maxDev = 0;
  for (const p of points) {
    const v = vec3Sub(p, start);
    const proj = vec3Scale(chordDir, vec3Dot(v, chordDir));
    const perp = vec3Sub(v, proj);
    maxDev = Math.max(maxDev, vec3Length(perp));
  }

  if (maxDev / chordLen < 0.45) {
    return 'arc';
  }
  return 'curve';
}

export function applyShapeAssistance(
  points: Point3D[],
  mode: ShapeAssistType,
  curvatureScale = 1.0
): Point3D[] {
  if (mode === 'off' || points.length < 2) return points;
  const resolvedMode = mode === 'auto' ? classifyStrokeShape(points) : mode;
  const count = Math.max(16, points.length);
  const start = points[0];
  const end = points[points.length - 1];
  const avgNormal = vec3Normalize(
    points.reduce(
      (acc, p) => ({ x: acc.x + p.nx, y: acc.y + p.ny, z: acc.z + p.nz }),
      { x: 0, y: 0, z: 0 }
    )
  );

  if (resolvedMode === 'line') {
    const out: Point3D[] = [];
    for (let i = 0; i < count; i++) {
      const t = i / (count - 1);
      const pos = vec3Lerp(start, end, t);
      out.push({
        ...pos,
        pressure: start.pressure * (1 - t) + end.pressure * t,
        nx: avgNormal.x,
        ny: avgNormal.y,
        nz: avgNormal.z,
      });
    }
    return out;
  }

  if (resolvedMode === 'circle') {
    // Compute bounding-box center (invariant to start/end point overlap) and average radius
    let minX = Infinity,
      minY = Infinity,
      minZ = Infinity;
    let maxX = -Infinity,
      maxY = -Infinity,
      maxZ = -Infinity;
    for (const p of points) {
      if (p.x < minX) minX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.z < minZ) minZ = p.z;
      if (p.x > maxX) maxX = p.x;
      if (p.y > maxY) maxY = p.y;
      if (p.z > maxZ) maxZ = p.z;
    }
    const center = {
      x: (minX + maxX) * 0.5,
      y: (minY + maxY) * 0.5,
      z: (minZ + maxZ) * 0.5,
    };
    const radius =
      (points.reduce((sum, p) => sum + vec3Distance(p, center), 0) /
        points.length) *
      curvatureScale;
    let axisU = vec3Sub(start, center);
    if (vec3Length(axisU) < 1e-5) axisU = { x: 1, y: 0, z: 0 };
    axisU = vec3Normalize(axisU);
    let planeNormal = avgNormal;
    if (Math.abs(vec3Dot(axisU, planeNormal)) > 0.95) {
      planeNormal = { x: 0, y: 0, z: 1 };
    }
    const axisV = vec3Normalize(vec3Cross(planeNormal, axisU));

    const circleCount = Math.max(32, count);
    const out: Point3D[] = [];
    for (let i = 0; i < circleCount; i++) {
      const theta = (i / (circleCount - 1)) * Math.PI * 2;
      const cos = Math.cos(theta) * radius;
      const sin = Math.sin(theta) * radius;
      out.push({
        x: center.x + axisU.x * cos + axisV.x * sin,
        y: center.y + axisU.y * cos + axisV.y * sin,
        z: center.z + axisU.z * cos + axisV.z * sin,
        pressure: 0.75,
        nx: planeNormal.x,
        ny: planeNormal.y,
        nz: planeNormal.z,
      });
    }
    return out;
  }

  if (resolvedMode === 'arc') {
    const midIdx = Math.floor(points.length / 2);
    const midPt = points[midIdx];
    const chordMid = vec3Lerp(start, end, 0.5);
    const bulge = vec3Scale(vec3Sub(midPt, chordMid), curvatureScale);
    const controlPt = vec3Add(chordMid, vec3Scale(bulge, 2.0));

    const out: Point3D[] = [];
    for (let i = 0; i < count; i++) {
      const t = i / (count - 1);
      const u = 1 - t;
      const pos = {
        x: u * u * start.x + 2 * u * t * controlPt.x + t * t * end.x,
        y: u * u * start.y + 2 * u * t * controlPt.y + t * t * end.y,
        z: u * u * start.z + 2 * u * t * controlPt.z + t * t * end.z,
      };
      out.push({
        ...pos,
        pressure: start.pressure * u + end.pressure * t,
        nx: avgNormal.x,
        ny: avgNormal.y,
        nz: avgNormal.z,
      });
    }
    return out;
  }

  // 'curve': Smooth 4-control-point Catmull-Rom
  const anchors = [
    points[0],
    points[Math.floor(points.length * 0.33)],
    points[Math.floor(points.length * 0.66)],
    points[points.length - 1],
  ];
  const smoothed = resamplePolyline(anchors, count, 0.5 * curvatureScale);
  return smoothed.map((pos, i) => {
    const t = i / (count - 1);
    return {
      ...pos,
      pressure: start.pressure * (1 - t) + end.pressure * t,
      nx: avgNormal.x,
      ny: avgNormal.y,
      nz: avgNormal.z,
    };
  });
}

/**
 * Parallel-Transport Frame (Bishop Frame) Generator along a 3D curve
 * Prevents twisting when sweeping a 3D Guide profile along a secondary bend curve
 * or when generating 3D tube/ribbon brush geometry.
 */
export interface CurveFrame {
  position: Vec3;
  tangent: Vec3;
  normal: Vec3;
  binormal: Vec3;
}

export function computeParallelTransportFrames(
  curvePoints: Vec3[],
  initialUp?: Vec3
): CurveFrame[] {
  const n = curvePoints.length;
  if (n === 0) return [];
  if (n === 1) {
    return [
      {
        position: { ...curvePoints[0] },
        tangent: { x: 0, y: 0, z: 1 },
        normal: { x: 0, y: 1, z: 0 },
        binormal: { x: 1, y: 0, z: 0 },
      },
    ];
  }

  const tangents: Vec3[] = [];
  for (let i = 0; i < n; i++) {
    if (i === 0) {
      tangents.push(vec3Normalize(vec3Sub(curvePoints[1], curvePoints[0])));
    } else if (i === n - 1) {
      tangents.push(vec3Normalize(vec3Sub(curvePoints[n - 1], curvePoints[n - 2])));
    } else {
      tangents.push(vec3Normalize(vec3Sub(curvePoints[i + 1], curvePoints[i - 1])));
    }
  }

  let up = initialUp ? vec3Normalize(initialUp) : { x: 0, y: 1, z: 0 };
  if (Math.abs(vec3Dot(tangents[0], up)) > 0.92) {
    up = { x: 1, y: 0, z: 0 };
  }
  let normal = vec3Normalize(
    vec3Sub(up, vec3Scale(tangents[0], vec3Dot(up, tangents[0])))
  );
  let binormal = vec3Normalize(vec3Cross(tangents[0], normal));

  const frames: CurveFrame[] = [
    {
      position: { ...curvePoints[0] },
      tangent: tangents[0],
      normal,
      binormal,
    },
  ];

  for (let i = 1; i < n; i++) {
    const prevT = tangents[i - 1];
    const currT = tangents[i];
    const axis = vec3Cross(prevT, currT);
    const sinAngle = vec3Length(axis);
    const cosAngle = Math.max(-1, Math.min(1, vec3Dot(prevT, currT)));

    if (sinAngle > 1e-6) {
      const k = vec3Normalize(axis);
      const theta = Math.atan2(sinAngle, cosAngle);
      // Rodrigues rotation of normal around k by theta
      const kCrossN = vec3Cross(k, normal);
      const kDotN = vec3Dot(k, normal);
      normal = vec3Normalize({
        x:
          normal.x * Math.cos(theta) +
          kCrossN.x * Math.sin(theta) +
          k.x * kDotN * (1 - Math.cos(theta)),
        y:
          normal.y * Math.cos(theta) +
          kCrossN.y * Math.sin(theta) +
          k.y * kDotN * (1 - Math.cos(theta)),
        z:
          normal.z * Math.cos(theta) +
          kCrossN.z * Math.sin(theta) +
          k.z * kDotN * (1 - Math.cos(theta)),
      });
    }
    binormal = vec3Normalize(vec3Cross(currT, normal));
    normal = vec3Normalize(vec3Cross(binormal, currT));

    frames.push({
      position: { ...curvePoints[i] },
      tangent: currT,
      normal,
      binormal,
    });
  }

  return frames;
}

/**
 * Bend Guide Sweep Surface Generator
 * Sweeps a baseline 3D curve along a secondary bend path using parallel-transport frames.
 */
export function computeBentGuideGrid(
  baseline: Vec3[],
  sweepPath: Vec3[],
  uSteps = 32,
  vSteps = 28
): Vec3[][] {
  const resampledBase = resamplePolyline(baseline, uSteps, 0.5);
  const resampledSweep = resamplePolyline(sweepPath, vSteps, 0.5);
  const frames = computeParallelTransportFrames(resampledSweep);
  if (frames.length === 0 || resampledBase.length === 0) return [];

  const midIdx = Math.floor(resampledBase.length / 2);
  const origin = resampledBase[midIdx];
  const f0 = frames[0];

  // Express each baseline point in the initial frame's local coordinates
  const localOffsets = resampledBase.map((p) => {
    const rel = vec3Sub(p, origin);
    return {
      dN: vec3Dot(rel, f0.normal),
      dB: vec3Dot(rel, f0.binormal),
      dT: vec3Dot(rel, f0.tangent),
    };
  });

  const grid: Vec3[][] = [];
  for (let v = 0; v < frames.length; v++) {
    const fv = frames[v];
    const row: Vec3[] = [];
    for (let u = 0; u < localOffsets.length; u++) {
      const off = localOffsets[u];
      row.push({
        x:
          fv.position.x +
          fv.normal.x * off.dN +
          fv.binormal.x * off.dB +
          fv.tangent.x * off.dT,
        y:
          fv.position.y +
          fv.normal.y * off.dN +
          fv.binormal.y * off.dB +
          fv.tangent.y * off.dT,
        z:
          fv.position.z +
          fv.normal.z * off.dN +
          fv.binormal.z * off.dB +
          fv.tangent.z * off.dT,
      });
    }
    grid.push(row);
  }
  return grid;
}

/**
 * Loft Guide Surface Generator
 * Generates a Catmull-Rom / B-spline lofted 3D surface grid across 2 or more 3D strokes,
 * controlled by `tension` (0 = sharp polyhedral, 0.5 = standard Catmull-Rom, 1.0 = ultra smooth).
 */
export function computeLoftGuideGrid(
  profiles: Vec3[][],
  tension: number,
  uSteps = 32,
  vSteps = 28
): Vec3[][] {
  if (profiles.length < 2) return [];
  const normalizedProfiles = profiles.map((prof) =>
    resamplePolyline(prof, uSteps, Math.max(0.2, tension))
  );

  const grid: Vec3[][] = [];
  for (let v = 0; v < vSteps; v++) {
    const vParam = v / (vSteps - 1);
    const row: Vec3[] = [];
    for (let u = 0; u < uSteps; u++) {
      const crossRail = normalizedProfiles.map((prof) => prof[u]);
      const n = crossRail.length;
      const scaledV = vParam * (n - 1);
      const idx = Math.min(Math.floor(scaledV), n - 2);
      const localT = scaledV - idx;
      const p0 = crossRail[Math.max(0, idx - 1)];
      const p1 = crossRail[idx];
      const p2 = crossRail[idx + 1];
      const p3 = crossRail[Math.min(n - 1, idx + 2)];
      row.push(evaluateCatmullRom(p0, p1, p2, p3, localT, tension));
    }
    grid.push(row);
  }
  return grid;
}

/**
 * Symmetry Reflection Generator
 * Mirrors a polyline of Point3D across any combination of Global X, Y, Z axes.
 */
export function generateMirroredPointSets(
  points: Point3D[],
  mirror: MirrorAxes
): Point3D[][] {
  let sets: Point3D[][] = [points.map((p) => ({ ...p }))];

  if (mirror.x) {
    const mirrored = sets.map((s) =>
      s.map((p) => ({ ...p, x: -p.x, nx: -p.nx }))
    );
    sets = [...sets, ...mirrored];
  }
  if (mirror.y) {
    const mirrored = sets.map((s) =>
      s.map((p) => ({ ...p, y: -p.y, ny: -p.ny }))
    );
    sets = [...sets, ...mirrored];
  }
  if (mirror.z) {
    const mirrored = sets.map((s) =>
      s.map((p) => ({ ...p, z: -p.z, nz: -p.nz }))
    );
    sets = [...sets, ...mirrored];
  }
  return sets;
}

/**
 * Erase vs. Vacuum Engine
 * - Standard Eraser splits curves by removing centerline vertices within the brush radius
 *   (excluding any vertices masked behind an active 3D Guide).
 * - Vacuum deletes whole curve objects on contact.
 */
export function eraseSplitStroke(
  stroke: Stroke3D,
  eraserWorldPos: Vec3,
  radius: number,
  isVertexProtected?: (pt: Point3D) => boolean
): { modified: boolean; resultingStrokes: Stroke3D[] } {
  const segments: Point3D[][] = [];
  let currentSegment: Point3D[] = [];
  let removedAny = false;

  for (const pt of stroke.points) {
    const protectedByGuide = isVertexProtected ? isVertexProtected(pt) : false;
    const dist = vec3Distance(pt, eraserWorldPos);
    if (!protectedByGuide && dist <= radius) {
      removedAny = true;
      if (currentSegment.length >= 2) {
        segments.push(currentSegment);
      }
      currentSegment = [];
    } else {
      currentSegment.push(pt);
    }
  }

  if (currentSegment.length >= 2) {
    segments.push(currentSegment);
  }

  if (!removedAny) {
    return { modified: false, resultingStrokes: [stroke] };
  }

  const resultingStrokes: Stroke3D[] = segments.map((pts, index) => ({
    ...stroke,
    id: index === 0 ? stroke.id : `${stroke.id}_split_${index}_${Date.now()}`,
    name: index === 0 ? stroke.name : `${stroke.name} (${index + 1})`,
    points: pts,
  }));

  return { modified: true, resultingStrokes };
}

export function vacuumHitStroke(
  stroke: Stroke3D,
  eraserWorldPos: Vec3,
  radius: number,
  isVertexProtected?: (pt: Point3D) => boolean
): boolean {
  for (const pt of stroke.points) {
    if (isVertexProtected && isVertexProtected(pt)) continue;
    if (vec3Distance(pt, eraserWorldPos) <= radius) {
      return true;
    }
  }
  return false;
}

/**
 * 3D Liquify Tool Deformation Operators:
 * - Push: View-plane displacement with smooth radial falloff
 * - Pinch: Radial contract (or expand) toward brush center
 * - Comb: Laplacian tangent smoothing to straighten wavy 3D strokes
 */
export function liquifyDeformPoints(
  points: Point3D[],
  mode: 'push' | 'pinch' | 'comb',
  brushCenter: Vec3,
  radius: number,
  strength: number, // 0 to 1
  pushDelta: Vec3 = { x: 0, y: 0, z: 0 },
  expand = false
): Point3D[] {
  if (points.length === 0 || radius <= 1e-5) return points;
  const n = points.length;
  const out = points.map((p) => ({ ...p }));

  for (let i = 0; i < n; i++) {
    const pt = points[i];
    const dist = vec3Distance(pt, brushCenter);
    if (dist >= radius) continue;

    // Smooth falloff (1 at center, 0 at radius edge)
    const u = 1 - dist / radius;
    const falloff = u * u * (3 - 2 * u) * strength;

    if (mode === 'push') {
      out[i].x += pushDelta.x * falloff;
      out[i].y += pushDelta.y * falloff;
      out[i].z += pushDelta.z * falloff;
    } else if (mode === 'pinch') {
      const dir = vec3Sub(brushCenter, pt);
      const factor = (expand ? -0.35 : 0.35) * falloff;
      out[i].x += dir.x * factor;
      out[i].y += dir.y * factor;
      out[i].z += dir.z * factor;
    } else if (mode === 'comb') {
      // Laplacian smoothing towards neighbor midpoint (preserve start/end anchors)
      if (i > 0 && i < n - 1) {
        const prev = points[i - 1];
        const next = points[i + 1];
        const mid = {
          x: (prev.x + next.x) * 0.5,
          y: (prev.y + next.y) * 0.5,
          z: (prev.z + next.z) * 0.5,
        };
        const blend = Math.min(0.85, falloff * 0.75);
        out[i].x = pt.x + (mid.x - pt.x) * blend;
        out[i].y = pt.y + (mid.y - pt.y) * blend;
        out[i].z = pt.z + (mid.z - pt.z) * blend;
      }
    }
  }
  return out;
}

/**
 * Pure Wavefront .OBJ Exporter with per-vertex RGB colors
 */
export function exportStrokesToObj(strokes: Stroke3D[]): string {
  const lines: string[] = [
    '# AetherPen / Feather 3D Spatial Curve Export',
    `# Strokes: ${strokes.length}`,
    '',
  ];
  let vertexOffset = 1;

  for (const stroke of strokes) {
    if (stroke.points.length < 2) continue;
    lines.push(`o ${stroke.name.replace(/\s+/g, '_')}_${stroke.id}`);
    const hex = stroke.color.replace('#', '');
    const r = (parseInt(hex.slice(0, 2), 16) || 255) / 255;
    const g = (parseInt(hex.slice(2, 4), 16) || 255) / 255;
    const b = (parseInt(hex.slice(4, 6), 16) || 255) / 255;

    const mirroredSets = generateMirroredPointSets(stroke.points, stroke.mirrorAxes);
    for (const pts of mirroredSets) {
      const frames = computeParallelTransportFrames(pts);
      const halfWidth = Math.max(0.01, stroke.size * 0.0025);

      for (let i = 0; i < pts.length; i++) {
        const p = pts[i];
        const f = frames[i];
        const w = halfWidth * (0.35 + 0.65 * p.pressure);
        const left = vec3Add(p, vec3Scale(f.binormal, -w));
        const right = vec3Add(p, vec3Scale(f.binormal, w));
        lines.push(
          `v ${left.x.toFixed(4)} ${left.y.toFixed(4)} ${left.z.toFixed(4)} ${r.toFixed(3)} ${g.toFixed(3)} ${b.toFixed(3)}`
        );
        lines.push(
          `v ${right.x.toFixed(4)} ${right.y.toFixed(4)} ${right.z.toFixed(4)} ${r.toFixed(3)} ${g.toFixed(3)} ${b.toFixed(3)}`
        );
      }

      for (let i = 0; i < pts.length - 1; i++) {
        const v0 = vertexOffset + i * 2;
        const v1 = v0 + 1;
        const v2 = v0 + 2;
        const v3 = v0 + 3;
        lines.push(`f ${v0} ${v1} ${v3} ${v2}`);
      }
      vertexOffset += pts.length * 2;
    }
  }
  return lines.join('\n');
}
