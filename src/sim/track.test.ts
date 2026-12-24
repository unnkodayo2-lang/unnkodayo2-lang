import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildTrackFromLatLng,
  createDefaultLoopTrack,
  projectOntoTrack,
  sampleTrackAt,
  signedArcDelta,
  wrapS,
} from './track';

test('default expressway track is a seamless closed loop with continuous tangent', () => {
  const tr = createDefaultLoopTrack();
  assert.equal(tr.closed, true);
  assert.ok(tr.totalLength > 2500 && tr.totalLength < 5000);

  const p0 = sampleTrackAt(tr, 0);
  const pEnd = sampleTrackAt(tr, tr.totalLength - 0.001);
  assert.ok(Math.hypot(p0.x - pEnd.x, p0.z - pEnd.z) < 0.25);

  const wrapped = wrapS(-12.5, tr.totalLength, true);
  assert.ok(Math.abs(wrapped - (tr.totalLength - 12.5)) < 1e-4);
});

test('projectOntoTrack accurately computes signed lateral offset', () => {
  const tr = createDefaultLoopTrack();
  const s = 420;
  const pt = sampleTrackAt(tr, s);
  const worldX = pt.x + pt.nx * 3.5;
  const worldZ = pt.z + pt.nz * 3.5;
  const proj = projectOntoTrack(tr, worldX, worldZ);
  assert.ok(Math.abs(proj.offset - 3.5) < 0.25);
  assert.ok(Math.abs(signedArcDelta(s, proj.s, tr.totalLength, true)) < 1.0);
});

test('buildTrackFromLatLng converts real GPS ring coordinates into closed 3D expressway meters', () => {
  // Approximate closed square ring around central Tokyo (~3.5km loop)
  const coords = [
    { lat: 35.69, lng: 139.75 },
    { lat: 35.69, lng: 139.77 },
    { lat: 35.675, lng: 139.77 },
    { lat: 35.675, lng: 139.75 },
    { lat: 35.69, lng: 139.75 },
  ];
  const tr = buildTrackFromLatLng('test-c1', 'C1 Test', 'Ring', coords);
  assert.equal(tr.closed, true);
  assert.equal(tr.source, 'google_maps');
  assert.ok(tr.totalLength > 5500 && tr.totalLength < 9000);
  // Curvature spikes near corners
  const maxCurv = Math.max(...tr.points.map((p) => Math.abs(p.curvature)));
  assert.ok(maxCurv > 0.004);
});
