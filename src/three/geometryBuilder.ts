import * as THREE from 'three';
import {
  computeBentGuideGrid,
  computeLoftGuideGrid,
  computeParallelTransportFrames,
  vec3Add,
  vec3Cross,
  vec3Normalize,
  vec3Scale,
} from '../math/curveEngine';
import { BrushTipType, Guide3D, Point3D, Vec3 } from '../types/studio';

/**
 * Builds a 3D stroke mesh geometry (Pointed 3D tapered tube or Flat/Chisel surface-aligned ribbon)
 * Slightly offset along the surface normal so curves sit cleanly on 3D Guides without Z-fighting.
 */
export function buildStrokeBufferGeometry(
  points: Point3D[],
  brushType: BrushTipType,
  sizeMm: number
): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry();
  if (points.length < 2) return geometry;

  // Convert mm size (1mm..300mm) to world units (scene scale: 100mm = 1.0 world unit)
  const baseRadius = Math.max(0.008, (sizeMm / 100) * 0.18);
  const normalOffset = 0.006;

  const offsetPts: Vec3[] = points.map((p) => ({
    x: p.x + p.nx * normalOffset,
    y: p.y + p.ny * normalOffset,
    z: p.z + p.nz * normalOffset,
  }));

  const frames = computeParallelTransportFrames(offsetPts, {
    x: points[0].nx,
    y: points[0].ny,
    z: points[0].nz,
  });

  const n = points.length;

  if (brushType === 'chisel') {
    // Flat / Chisel-tip surface-aligned 3D ribbon with subtle thickness
    const positions: number[] = [];
    const normals: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];

    for (let i = 0; i < n; i++) {
      const u = i / (n - 1);
      const pt = points[i];
      const pos = offsetPts[i];
      const f = frames[i];

      // Taper slightly at start/end, driven by stylus pressure
      const endTaper = Math.sin(Math.min(1, Math.min(u * 6, (1 - u) * 6)) * (Math.PI / 2));
      const pressureScale = 0.3 + 0.7 * pt.pressure;
      const halfWidth = baseRadius * 1.45 * pressureScale * Math.max(0.25, endTaper);

      const surfNorm = vec3Normalize({ x: pt.nx, y: pt.ny, z: pt.nz });
      let sideDir = vec3Cross(f.tangent, surfNorm);
      if (
        sideDir.x * sideDir.x + sideDir.y * sideDir.y + sideDir.z * sideDir.z <
        1e-5
      ) {
        sideDir = f.binormal;
      } else {
        sideDir = vec3Normalize(sideDir);
      }

      const left = vec3Add(pos, vec3Scale(sideDir, -halfWidth));
      const right = vec3Add(pos, vec3Scale(sideDir, halfWidth));

      positions.push(left.x, left.y, left.z, right.x, right.y, right.z);
      normals.push(
        surfNorm.x,
        surfNorm.y,
        surfNorm.z,
        surfNorm.x,
        surfNorm.y,
        surfNorm.z
      );
      uvs.push(u, 0, u, 1);

      if (i < n - 1) {
        const base = i * 2;
        indices.push(base, base + 1, base + 3, base, base + 3, base + 2);
      }
    }

    geometry.setAttribute(
      'position',
      new THREE.Float32BufferAttribute(positions, 3)
    );
    geometry.setAttribute(
      'normal',
      new THREE.Float32BufferAttribute(normals, 3)
    );
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geometry.setIndex(indices);
    geometry.computeBoundingSphere();
    return geometry;
  }

  // Pointed-tip 3D tapered volumetric tube (radialSegments = 8)
  const radialSegments = 8;
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i < n; i++) {
    const u = i / (n - 1);
    const pt = points[i];
    const pos = offsetPts[i];
    const f = frames[i];

    // Smooth pointed taper at both ends + pressure sensitivity
    const tipFactor = Math.sin(u * Math.PI);
    const taper = Math.pow(tipFactor, 0.38);
    const r = baseRadius * (0.25 + 0.75 * pt.pressure) * Math.max(0.08, taper);

    for (let j = 0; j <= radialSegments; j++) {
      const v = j / radialSegments;
      const theta = v * Math.PI * 2;
      const cos = Math.cos(theta);
      const sin = Math.sin(theta);

      const nx = f.normal.x * cos + f.binormal.x * sin;
      const ny = f.normal.y * cos + f.binormal.y * sin;
      const nz = f.normal.z * cos + f.binormal.z * sin;

      positions.push(pos.x + nx * r, pos.y + ny * r, pos.z + nz * r);
      normals.push(nx, ny, nz);
      uvs.push(u, v);
    }
  }

  const ringStride = radialSegments + 1;
  for (let i = 0; i < n - 1; i++) {
    for (let j = 0; j < radialSegments; j++) {
      const a = i * ringStride + j;
      const b = (i + 1) * ringStride + j;
      const c = (i + 1) * ringStride + (j + 1);
      const d = i * ringStride + (j + 1);
      indices.push(a, b, d, b, c, d);
    }
  }

  geometry.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(positions, 3)
  );
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeBoundingSphere();
  return geometry;
}

/**
 * Helper to convert a 2D grid of Vec3[v][u] into a THREE.BufferGeometry with normals and UVs
 */
export function buildGridSurfaceGeometry(grid: Vec3[][]): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry();
  const vCount = grid.length;
  if (vCount < 2 || grid[0].length < 2) return geometry;
  const uCount = grid[0].length;

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let v = 0; v < vCount; v++) {
    const vNorm = v / (vCount - 1);
    for (let u = 0; u < uCount; u++) {
      const uNorm = u / (uCount - 1);
      const p = grid[v][u];
      positions.push(p.x, p.y, p.z);
      uvs.push(uNorm, vNorm);
    }
  }

  for (let v = 0; v < vCount - 1; v++) {
    for (let u = 0; u < uCount - 1; u++) {
      const a = v * uCount + u;
      const b = (v + 1) * uCount + u;
      const c = (v + 1) * uCount + (u + 1);
      const d = v * uCount + (u + 1);
      indices.push(a, b, d, b, c, d);
    }
  }

  geometry.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(positions, 3)
  );
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}

/**
 * Builds the 3D surface geometry and highlighted orange baseline polyline for any Guide3D
 */
export function buildGuideMeshAndBaseline(guide: Guide3D): {
  surfaceGeometry: THREE.BufferGeometry;
  baselinePoints: THREE.Vector3[];
} {
  if (guide.type === 'extrude' && guide.baselinePoints.length >= 2) {
    const uCount = guide.baselinePoints.length;
    const vCount = 20;
    const grid: Vec3[][] = [];
    const halfDepth = guide.extrudeDepth * 0.5;
    for (let v = 0; v < vCount; v++) {
      const t = v / (vCount - 1);
      const offset = (t - 0.5) * 2 * halfDepth;
      const row = guide.baselinePoints.map((p) => ({
        x: p.x + guide.extrudeDir.x * offset,
        y: p.y + guide.extrudeDir.y * offset,
        z: p.z + guide.extrudeDir.z * offset,
      }));
      grid.push(row);
    }
    const surfaceGeometry = buildGridSurfaceGeometry(grid);
    // Orange baseline on the starting edge (v = 0)
    const baselinePoints = grid[0].map(
      (p) => new THREE.Vector3(p.x, p.y, p.z)
    );
    return { surfaceGeometry, baselinePoints };
  }

  if (
    guide.type === 'bend' &&
    guide.baselinePoints.length >= 2 &&
    guide.sweepPoints &&
    guide.sweepPoints.length >= 2
  ) {
    const grid = computeBentGuideGrid(
      guide.baselinePoints,
      guide.sweepPoints,
      36,
      28
    );
    const surfaceGeometry = buildGridSurfaceGeometry(grid);
    const baselinePoints = (grid[0] || guide.baselinePoints).map(
      (p) => new THREE.Vector3(p.x, p.y, p.z)
    );
    return { surfaceGeometry, baselinePoints };
  }

  if (
    guide.type === 'loft' &&
    guide.loftProfiles &&
    guide.loftProfiles.length >= 2
  ) {
    const grid = computeLoftGuideGrid(
      guide.loftProfiles,
      guide.tension,
      36,
      28
    );
    const surfaceGeometry = buildGridSurfaceGeometry(grid);
    const baselinePoints = (grid[0] || guide.loftProfiles[0]).map(
      (p) => new THREE.Vector3(p.x, p.y, p.z)
    );
    return { surfaceGeometry, baselinePoints };
  }

  // Primitive Guides at (0,0,0) with Segment Slider morphing!
  const segs = Math.max(3, Math.min(64, Math.round(guide.segments || 16)));
  const radius = 2.6;
  const height = 3.8;

  if (guide.type === 'cube') {
    // Segment slider morphs 4-sided Cube Prism -> N-sided Cylinder!
    const radialSegs = Math.max(4, segs);
    const geom = new THREE.CylinderGeometry(
      radius,
      radius,
      height,
      radialSegs,
      12,
      false
    );
    if (radialSegs === 4) {
      geom.rotateY(Math.PI / 4);
    }
    const baseRing: THREE.Vector3[] = [];
    for (let i = 0; i <= radialSegs; i++) {
      const a = (i / radialSegs) * Math.PI * 2 + (radialSegs === 4 ? Math.PI / 4 : 0);
      baseRing.push(
        new THREE.Vector3(Math.cos(a) * radius, -height * 0.5, Math.sin(a) * radius)
      );
    }
    return { surfaceGeometry: geom, baselinePoints: baseRing };
  }

  if (guide.type === 'pyramid') {
    // Segment slider morphs Pyramid (3 or 4 sides) -> Smooth Cone (64 sides)!
    const radialSegs = Math.max(3, segs);
    const geom = new THREE.ConeGeometry(radius, height, radialSegs, 12, false);
    if (radialSegs === 4) {
      geom.rotateY(Math.PI / 4);
    }
    const baseRing: THREE.Vector3[] = [];
    for (let i = 0; i <= radialSegs; i++) {
      const a = (i / radialSegs) * Math.PI * 2 + (radialSegs === 4 ? Math.PI / 4 : 0);
      baseRing.push(
        new THREE.Vector3(Math.cos(a) * radius, -height * 0.5, Math.sin(a) * radius)
      );
    }
    return { surfaceGeometry: geom, baselinePoints: baseRing };
  }

  if (guide.type === 'tube') {
    const radialSegs = Math.max(6, segs);
    const geom = new THREE.CylinderGeometry(
      radius * 0.75,
      radius * 0.75,
      height * 1.15,
      radialSegs,
      16,
      true
    );
    const baseRing: THREE.Vector3[] = [];
    for (let i = 0; i <= radialSegs; i++) {
      const a = (i / radialSegs) * Math.PI * 2;
      baseRing.push(
        new THREE.Vector3(
          Math.cos(a) * radius * 0.75,
          -height * 0.575,
          Math.sin(a) * radius * 0.75
        )
      );
    }
    return { surfaceGeometry: geom, baselinePoints: baseRing };
  }

  // Default: 'sphere'
  const wSegs = Math.max(6, segs);
  const hSegs = Math.max(4, Math.floor(segs * 0.75));
  const geom = new THREE.SphereGeometry(radius, wSegs, hSegs);
  const equator: THREE.Vector3[] = [];
  for (let i = 0; i <= wSegs; i++) {
    const a = (i / wSegs) * Math.PI * 2;
    equator.push(new THREE.Vector3(Math.cos(a) * radius, 0, Math.sin(a) * radius));
  }
  return { surfaceGeometry: geom, baselinePoints: equator };
}
