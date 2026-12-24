import test from 'node:test';
import assert from 'node:assert/strict';
import {
  roadCenterX,
  roadSlopeX,
  roadHeading,
  tollFlareRight,
  jctCenterRel,
} from './road';
import {
  createSoftGrid,
  applySoftImpact,
  stepSoftGrid,
  computeGridDamage,
  sampleSoftDeform,
  computeCornerDamage,
} from './softBody';
import {
  computeVehicleInertia,
  testOBBOverlap,
  computeCollisionImpulse,
  computeStaticWallImpulse,
  computeTTC,
} from './collision';
import { VEHICLE_SPECS } from './constants';

test('road spline is straight and zero-slope at toll plaza (z=0)', () => {
  assert.ok(Math.abs(roadCenterX(0)) < 1e-6);
  assert.ok(Math.abs(roadSlopeX(0)) < 1e-3);
  assert.ok(Math.abs(roadHeading(0)) < 1e-3);
  assert.equal(tollFlareRight(0), 1.0);
  assert.equal(tollFlareRight(200), 0);
});

test('JCT ramp connects smoothly and returns null outside range', () => {
  assert.equal(jctCenterRel(-300), null);
  assert.equal(jctCenterRel(-1000), null);
  const start = jctCenterRel(-360);
  const mid = jctCenterRel(-660);
  const end = jctCenterRel(-960);
  assert.ok(start !== null && Math.abs(start - -5.8) < 1e-6);
  assert.ok(mid !== null && mid < -45);
  assert.ok(end !== null && Math.abs(end - -5.8) < 1e-6);
});

test('soft-body deformation crushes more at low stiffness than high stiffness', () => {
  const spec = VEHICLE_SPECS.sedan;
  const softGrid = createSoftGrid(spec);
  const stiffGrid = createSoftGrid(spec);

  applySoftImpact(softGrid, spec, 0, -spec.length * 0.5, 0, 18, 0.15);
  applySoftImpact(stiffGrid, spec, 0, -spec.length * 0.5, 0, 18, 1.8);

  for (let i = 0; i < 40; i++) {
    stepSoftGrid(softGrid, 0.016, 0.15);
    stepSoftGrid(stiffGrid, 0.016, 1.8);
  }

  const softDmg = computeGridDamage(softGrid, spec);
  const stiffDmg = computeGridDamage(stiffGrid, spec);
  assert.ok(softDmg > stiffDmg * 2.0, `expected softDmg (${softDmg}) > 2 * stiffDmg (${stiffDmg})`);
  assert.ok(sampleSoftDeform(softGrid, spec, 0, -spec.length * 0.5).dz > 0.1);

  const corners = computeCornerDamage(softGrid, spec);
  assert.ok(corners.fl > corners.rl && corners.fr > corners.rr);
});

test('OBB SAT detects overlap and off-center impact produces realistic yaw torque', () => {
  const sedan = VEHICLE_SPECS.sedan;
  const truck = VEHICLE_SPECS.truck;

  // Rear-corner PIT maneuver: truck nose clips sedan rear-right corner
  const hit = testOBBOverlap(
    0,
    0,
    0,
    sedan.width,
    sedan.length,
    1.1,
    sedan.length * 0.5 + truck.length * 0.5 - 0.5,
    0,
    truck.width,
    truck.length,
  );
  assert.ok(hit !== null, 'expected OBB overlap');

  const res = computeCollisionImpulse(
    {
      x: 0,
      z: 0,
      vx: 0,
      vz: -20,
      yaw: 0,
      yawVel: 0,
      mass: sedan.mass,
      inertia: computeVehicleInertia(sedan),
      restitution: sedan.restitution,
    },
    {
      x: 1.1,
      z: sedan.length * 0.5 + truck.length * 0.5 - 0.5,
      vx: 0,
      vz: -35,
      yaw: 0,
      yawVel: 0,
      mass: truck.mass,
      inertia: computeVehicleInertia(truck),
      restitution: truck.restitution,
    },
    hit!,
  );

  assert.ok(res !== null);
  assert.ok(res!.dvA > res!.dvB * 4, 'lighter sedan must experience much larger delta-v than heavy truck');
  assert.ok(Math.abs(res!.dYawVelA) > 0.15, 'off-center hit must spin the sedan with real torque');
});

test('static wall scrape applies tangential friction and inward rebound', () => {
  const sedan = VEHICLE_SPECS.sedan;
  const res = computeStaticWallImpulse(
    {
      x: -6.5,
      z: 0,
      vx: -8,
      vz: -25,
      yaw: 0.1,
      yawVel: 0,
      mass: sedan.mass,
      inertia: computeVehicleInertia(sedan),
      restitution: sedan.restitution,
    },
    -7.4,
    -1.8,
    1,
    0,
    0.4,
  );
  assert.ok(res !== null);
  assert.ok(res!.impBx > 0, 'wall must push vehicle back toward road center (+X)');
  assert.ok(res!.impBz > 0, 'scraping forward (-Z) must produce positive (+Z) drag friction');
});

test('computeTTC behaves properly for closing vs separating vehicles', () => {
  assert.equal(computeTTC(10, 20), 0.5);
  assert.equal(computeTTC(10, -5), 99);
  assert.equal(computeTTC(0, 15), 0);
});
