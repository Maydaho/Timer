import test from 'node:test';
import assert from 'node:assert/strict';
import {
  advanceOrbitState,
  evaluateCameraOrbit,
  getRoomLightShift,
  getTabFaceNormal,
  INITIAL_ORBIT_STATE,
  ORBIT_VIEWS,
  shortestRingDelta,
  SPACE_ORBIT_DURATION_SEC,
  TAB_FACE_COLOR,
} from './orbit';

test('shortestRingDelta takes shortest path around the 4-face ring', () => {
  assert.equal(shortestRingDelta(0, 1), 1);
  assert.equal(shortestRingDelta(1, 0), -1);
  assert.equal(shortestRingDelta(3, 0), 1);
  assert.equal(shortestRingDelta(0, 3), -1);
  assert.equal(shortestRingDelta(0, 2), 2);
});

test('advanceOrbitState steps monotonically around a full 360deg loop', () => {
  let state = INITIAL_ORBIT_STATE;
  state = advanceOrbitState(state, 'stats');
  assert.equal(state.step, 1);
  state = advanceOrbitState(state, 'trainer');
  assert.equal(state.step, 2);
  state = advanceOrbitState(state, 'settings');
  assert.equal(state.step, 3);
  state = advanceOrbitState(state, 'timer');
  assert.equal(state.step, 4);
});

test('getTabFaceNormal returns normalized unit vectors for all orbital views', () => {
  for (const event of ['fto', '3x3'] as const) {
    for (const view of ORBIT_VIEWS) {
      const [x, y, z] = getTabFaceNormal(view, event);
      assert.ok(Math.abs(Math.hypot(x, y, z) - 1) < 1e-6);
    }
  }
});

test('evaluateCameraOrbit zooms out first, holds wide during orbit, then zooms in to land', () => {
  const start = evaluateCameraOrbit(0);
  const zoomedOut = evaluateCameraOrbit(0.32);
  const midOrbit = evaluateCameraOrbit(0.62);
  const end = evaluateCameraOrbit(SPACE_ORBIT_DURATION_SEC + 0.05);

  assert.equal(start.active, true);
  assert.equal(start.pullBack, 0);
  assert.equal(start.camThetaT, 0);
  assert.equal(start.edgeFactor, 1);

  assert.equal(zoomedOut.pullBack, 1, 'camera fully pulled back before main orbit sweep');
  assert.equal(zoomedOut.edgeFactor, 0, 'puzzle centered inside page ring during orbit');

  assert.equal(midOrbit.pullBack, 1);
  assert.ok(midOrbit.camThetaT > 0.4 && midOrbit.camThetaT < 0.6);
  assert.ok(midOrbit.fovDeg > 44);

  assert.equal(end.active, false);
  assert.equal(end.pullBack, 0);
  assert.equal(end.camThetaT, 1);
  assert.equal(end.edgeFactor, 1);
});

test('TAB_FACE_COLOR and getRoomLightShift return valid values', () => {
  assert.match(TAB_FACE_COLOR.timer, /^#[0-9a-f]{6}$/i);
  assert.notDeepEqual(getRoomLightShift(0), getRoomLightShift(2));
});
