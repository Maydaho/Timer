import { AppView, PuzzleEvent } from '../types/app';

export const ORBIT_INDEX: Partial<Record<AppView, number>> = {
  timer: 0,
  stats: 1,
  trainer: 2,
  settings: 3,
};

export const ORBIT_VIEWS: ReadonlyArray<Exclude<AppView, 'cube3d'>> = [
  'timer',
  'stats',
  'trainer',
  'settings',
];

/**
 * Exact unit-direction face normals matching `src/three/puzzleMeshes.ts`.
 * Used to align the 3D puzzle's authentic face colors toward each tab's orbital side.
 */
export const TAB_FACE_NORMALS_FTO: Record<Exclude<AppView, 'cube3d'>, [number, number, number]> = {
  timer: [-1, -1, 1],    // Green face (Emerald)
  stats: [1, 1, -1],     // Blue face (Cobalt)
  trainer: [1, -1, 1],   // Red face (Crimson)
  settings: [-1, 1, 1],  // Purple face (Royal Violet)
};

export const TAB_FACE_NORMALS_3X3: Record<Exclude<AppView, 'cube3d'>, [number, number, number]> = {
  timer: [0, 0, 1],      // Green face (F)
  stats: [0, 0, -1],     // Blue face (B)
  trainer: [1, 0, 0],    // Red face (R)
  settings: [-1, 0, 0],  // Orange face (L)
};

export function getTabFaceNormal(
  view: AppView,
  event: PuzzleEvent,
): [number, number, number] {
  const key: Exclude<AppView, 'cube3d'> = view === 'cube3d' ? 'timer' : view;
  const raw =
    event === 'fto' ? TAB_FACE_NORMALS_FTO[key] : TAB_FACE_NORMALS_3X3[key];
  const len = Math.hypot(raw[0], raw[1], raw[2]) || 1;
  return [raw[0] / len, raw[1] / len, raw[2] / len];
}

export const TAB_FACE_COLOR: Record<Exclude<AppView, 'cube3d'>, string> = {
  timer: '#158259',    // Emerald Green
  stats: '#2158b8',    // Cobalt Blue
  trainer: '#bf3434',  // Crimson Red
  settings: '#643bb5', // Royal Violet
};

export interface OrbitState {
  step: number;
  direction: 1 | -1 | 0;
  lastIndex: number;
}

export const INITIAL_ORBIT_STATE: OrbitState = {
  step: 0,
  direction: 0,
  lastIndex: 0,
};

export function shortestRingDelta(fromIdx: number, toIdx: number, size = 4): number {
  let diff = (((toIdx - fromIdx) % size) + size) % size;
  if (diff > size / 2) diff -= size;
  return diff;
}

export function advanceOrbitState(prev: OrbitState, nextView: AppView): OrbitState {
  const nextIndex = ORBIT_INDEX[nextView];
  if (nextIndex === undefined) {
    return {
      step: prev.step,
      direction: 0,
      lastIndex: prev.lastIndex,
    };
  }

  const delta = shortestRingDelta(prev.lastIndex, nextIndex, 4);
  if (delta === 0) {
    return {
      step: prev.step,
      direction: 0,
      lastIndex: nextIndex,
    };
  }

  return {
    step: prev.step + delta,
    direction: delta > 0 ? 1 : -1,
    lastIndex: nextIndex,
  };
}

export function getRoomLightShift(step: number): { x: number; y: number } {
  const rad = ((step * 90 - 45) * Math.PI) / 180;
  return {
    x: Number((Math.cos(rad) * 18).toFixed(2)),
    y: Number((Math.sin(rad) * 14).toFixed(2)),
  };
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}

/**
 * Duration of one continuous 3D camera-orbit flight leaving the current page
 * parked in space, orbiting around the puzzle past preloaded face cards, and
 * zooming into the destination page.
 */
export const SPACE_ORBIT_DURATION_SEC = 1.38;

export interface CameraOrbitSample {
  active: boolean;
  /** Progress [0..1] of the camera orbiting around the Y axis from old page angle to new page angle. */
  camThetaT: number;
  /** Distance pullback [0..1]: 0 = flush full-screen, 1 = zoomed far back in space showing cube + pages. */
  pullBack: number;
  /** Puzzle side-edge parking [0..1]: 0 = floating centered inside the page ring, 1 = parked at tab edge. */
  edgeFactor: number;
  /** Dynamic camera FOV widening smoothly during the mid-flight orbital sweep. */
  fovDeg: number;
}

/**
 * Pure 3-beat choreography curve shared simultaneously by Three.js camera & preloaded DOM pages:
 *   0.00..0.30s : Zoom out & leave departing page visibly parked in front of its cube face
 *   0.22..1.00s : Camera physically orbits around the cube past preloaded face pages through stars
 *   0.98..1.38s : Zoom straight into the waiting preloaded page & slide puzzle to tab side edge
 */
export function evaluateCameraOrbit(elapsedSec: number): CameraOrbitSample {
  if (elapsedSec < 0) {
    return { active: false, camThetaT: 0, pullBack: 0, edgeFactor: 1, fovDeg: 34 };
  }
  if (elapsedSec >= SPACE_ORBIT_DURATION_SEC) {
    return { active: false, camThetaT: 1, pullBack: 0, edgeFactor: 1, fovDeg: 34 };
  }

  let pullBack: number;
  if (elapsedSec < 0.30) {
    pullBack = easeOutCubic(clamp01(elapsedSec / 0.30));
  } else if (elapsedSec < 0.96) {
    pullBack = 1;
  } else {
    pullBack = 1 - easeInOutCubic(clamp01((elapsedSec - 0.96) / 0.42));
  }

  const camThetaT = easeInOutCubic(clamp01((elapsedSec - 0.22) / 0.78));

  let edgeFactor: number;
  if (elapsedSec < 0.26) {
    edgeFactor = 1 - easeInOutCubic(clamp01(elapsedSec / 0.26));
  } else if (elapsedSec < 1.00) {
    edgeFactor = 0;
  } else {
    edgeFactor = easeOutCubic(clamp01((elapsedSec - 1.00) / 0.38));
  }

  const fovDeg = 34 + pullBack * 13;

  return {
    active: true,
    camThetaT,
    pullBack,
    edgeFactor,
    fovDeg,
  };
}
