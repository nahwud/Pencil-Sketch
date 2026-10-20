import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SpringStrokeFilter,
  applyShapeAssistance,
  classifyStrokeShape,
  computeBentGuideGrid,
  computeLoftGuideGrid,
  computeParallelTransportFrames,
  eraseSplitStroke,
  exportStrokesToObj,
  focalLengthMmToFovDeg,
  generateMirroredPointSets,
  liquifyDeformPoints,
  vacuumHitStroke,
  vec3Distance,
  vec3Dot,
  vec3Length,
} from './curveEngine';
import { Point3D, Stroke3D } from '../types/studio';

function makePoint(x: number, y: number, z: number, pressure = 0.8): Point3D {
  return { x, y, z, pressure, nx: 0, ny: 0, nz: 1 };
}

test('focalLengthMmToFovDeg converts 10mm-500mm focal lengths accurately', () => {
  const wideFov = focalLengthMmToFovDeg(10);
  const standardFov = focalLengthMmToFovDeg(50);
  const teleFov = focalLengthMmToFovDeg(500);
  assert.ok(wideFov > 90 && wideFov < 110);
  assert.ok(standardFov > 25 && standardFov < 30);
  assert.ok(teleFov > 2 && teleFov < 4);
});

test('SpringStrokeFilter smooths jittery pointer input while converging to target', () => {
  const filter = new SpringStrokeFilter();
  const p0 = filter.step(makePoint(0, 0, 0), 0.8);
  assert.equal(p0.x, 0);

  const p1 = filter.step(makePoint(10, 0, 0), 0.8);
  assert.ok(p1.x > 0 && p1.x < 10, 'First step should damp sudden jump');

  let last = p1;
  for (let i = 0; i < 40; i++) {
    last = filter.step(makePoint(10, 0, 0), 0.5);
  }
  assert.ok(Math.abs(last.x - 10) < 0.25, 'Filter should converge toward target');
});

test('Draw Shape Assistance classifies and snaps lines and circles', () => {
  const noisyLine = [
    makePoint(0, 0, 0),
    makePoint(1, 0.02, 0),
    makePoint(2, -0.01, 0),
    makePoint(3, 0.01, 0),
    makePoint(4, 0, 0),
  ];
  assert.equal(classifyStrokeShape(noisyLine), 'line');
  const snappedLine = applyShapeAssistance(noisyLine, 'line');
  assert.ok(snappedLine.length >= 16);
  assert.ok(Math.abs(snappedLine[8].y) < 1e-5, 'Line snap removes perpendicular jitter');

  const roughCircle: Point3D[] = [];
  for (let i = 0; i <= 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    roughCircle.push(makePoint(Math.cos(a) * 2, Math.sin(a) * 2, 0));
  }
  assert.equal(classifyStrokeShape(roughCircle), 'circle');
  const snappedCircle = applyShapeAssistance(roughCircle, 'circle', 1.0);
  const r0 = Math.hypot(snappedCircle[0].x, snappedCircle[0].y);
  const rMid = Math.hypot(snappedCircle[10].x, snappedCircle[10].y);
  assert.ok(Math.abs(r0 - rMid) < 0.05, 'Snapped circle has constant radius');
});

test('Parallel-transport frames remain orthonormal along a 3D curve and Bend Guide sweeps cleanly', () => {
  const path = [
    { x: 0, y: 0, z: 0 },
    { x: 0, y: 1, z: 1 },
    { x: 1, y: 2, z: 1 },
    { x: 2, y: 2, z: 0 },
  ];
  const frames = computeParallelTransportFrames(path);
  assert.equal(frames.length, 4);
  for (const f of frames) {
    assert.ok(Math.abs(vec3Length(f.tangent) - 1) < 1e-4);
    assert.ok(Math.abs(vec3Length(f.normal) - 1) < 1e-4);
    assert.ok(Math.abs(vec3Dot(f.tangent, f.normal)) < 1e-4);
  }

  const baseline = [
    { x: -1, y: 0, z: 0 },
    { x: 0, y: 0, z: 0 },
    { x: 1, y: 0, z: 0 },
  ];
  const grid = computeBentGuideGrid(baseline, path, 8, 6);
  assert.equal(grid.length, 6);
  assert.equal(grid[0].length, 8);
});

test('Loft Guide interpolates across 3D strokes and respects tension parameter', () => {
  const s1 = [
    { x: -1, y: 0, z: -1 },
    { x: 1, y: 0, z: -1 },
  ];
  const s2 = [
    { x: -1, y: 2, z: 0 },
    { x: 1, y: 2, z: 0 },
  ];
  const s3 = [
    { x: -1, y: 0, z: 1 },
    { x: 1, y: 0, z: 1 },
  ];
  const sharpGrid = computeLoftGuideGrid([s1, s2, s3], 0.0, 6, 5);
  const smoothGrid = computeLoftGuideGrid([s1, s2, s3], 0.8, 6, 5);
  assert.equal(sharpGrid.length, 5);
  assert.equal(smoothGrid.length, 5);
  // Quarter-way row should differ between linear (0.0) and smooth spline (0.8)
  assert.notEqual(sharpGrid[1][2].y, smoothGrid[1][2].y);
});

test('Eraser splits a curve into two separate strokes while Vacuum hits whole stroke', () => {
  const baseStroke: Stroke3D = {
    id: 'st_1',
    name: 'Test Curve',
    groupId: 'g_1',
    points: [
      makePoint(0, 0, 0),
      makePoint(1, 0, 0),
      makePoint(2, 0, 0),
      makePoint(3, 0, 0),
      makePoint(4, 0, 0),
      makePoint(5, 0, 0),
    ],
    brushType: 'pointed',
    size: 20,
    opacity: 1,
    color: '#FF6B2B',
    materialShader: 'shaded',
    pattern: { type: 'none', intensity: 0.5, angle: 0, contrast: 1 },
    mirrorAxes: { x: false, y: false, z: false },
  };

  // Erase near x = 2.5 with radius 0.6 -> removes (2,0,0) and (3,0,0), leaving [0,1] and [4,5]
  const splitRes = eraseSplitStroke(baseStroke, { x: 2.5, y: 0, z: 0 }, 0.6);
  assert.equal(splitRes.modified, true);
  assert.equal(splitRes.resultingStrokes.length, 2);
  assert.equal(splitRes.resultingStrokes[0].points.length, 2);
  assert.equal(splitRes.resultingStrokes[1].points.length, 2);

  // Guide masking protection prevents erasing when vertex is protected
  const protectedRes = eraseSplitStroke(
    baseStroke,
    { x: 2.5, y: 0, z: 0 },
    0.6,
    () => true
  );
  assert.equal(protectedRes.modified, false);
  assert.equal(protectedRes.resultingStrokes.length, 1);

  // Vacuum check
  assert.equal(vacuumHitStroke(baseStroke, { x: 4, y: 0, z: 0 }, 0.3), true);
  assert.equal(vacuumHitStroke(baseStroke, { x: 40, y: 0, z: 0 }, 0.3), false);
});

test('3D Liquify Push, Pinch, and Comb deform points accurately', () => {
  const wavy: Point3D[] = [
    makePoint(0, 0, 0),
    makePoint(1, 0.5, 0),
    makePoint(2, -0.5, 0),
    makePoint(3, 0.5, 0),
    makePoint(4, 0, 0),
  ];

  // Comb straightens internal oscillation
  const combed = liquifyDeformPoints(wavy, 'comb', { x: 2, y: 0, z: 0 }, 3.0, 1.0);
  assert.ok(Math.abs(combed[2].y) < Math.abs(wavy[2].y), 'Comb reduces wave amplitude');

  // Pinch contracts toward brush center
  const pinched = liquifyDeformPoints(wavy, 'pinch', { x: 2, y: 0, z: 0 }, 2.5, 1.0);
  assert.ok(
    vec3Distance(pinched[1], { x: 2, y: 0, z: 0 }) <
      vec3Distance(wavy[1], { x: 2, y: 0, z: 0 }),
    'Pinch pulls vertices closer to brush center'
  );

  // Push displaces along delta
  const pushed = liquifyDeformPoints(
    wavy,
    'push',
    { x: 2, y: 0, z: 0 },
    2.0,
    1.0,
    { x: 0, y: 2, z: 0 }
  );
  assert.ok(pushed[2].y > wavy[2].y);
});

test('Live Mirror and OBJ export generate valid geometry and vertex colors', () => {
  const pts = [makePoint(1, 2, 3), makePoint(2, 3, 4)];
  const mirrored = generateMirroredPointSets(pts, { x: true, y: true, z: false });
  assert.equal(mirrored.length, 4);

  const stroke: Stroke3D = {
    id: 's_exp',
    name: 'Ribbon',
    groupId: 'g_1',
    points: pts,
    brushType: 'chisel',
    size: 30,
    opacity: 1,
    color: '#00FF88',
    materialShader: 'glow',
    pattern: { type: 'dot', intensity: 0.5, angle: 45, contrast: 1 },
    mirrorAxes: { x: true, y: false, z: false },
  };
  const objText = exportStrokesToObj([stroke]);
  assert.ok(objText.includes('o Ribbon_s_exp'));
  assert.ok(objText.includes('v '));
  assert.ok(objText.includes('f '));
});
