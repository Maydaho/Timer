export interface SharedCameraFrame {
  active: boolean;
  /** Camera orbital angle around Y axis in radians (0 = timer, +pi/2 = stats, +pi = trainer, +3pi/2 = settings). */
  camTheta: number;
  /** Distance pullback factor in [0..1] (0 = flush full-screen, 1 = zoomed far back in space). */
  pullBack: number;
  /** Current camera vertical field of view in degrees. */
  fovDeg: number;
}

type FrameListener = (frame: SharedCameraFrame) => void;

const listeners = new Set<FrameListener>();

let latestFrame: SharedCameraFrame = {
  active: false,
  camTheta: 0,
  pullBack: 0,
  fovDeg: 34,
};

/**
 * Lightweight zero-React-rerender bus synchronizing the Three.js camera
 * and the 4 preloaded 3D HTML page cards on every single animation frame.
 */
export function publishCameraFrame(frame: SharedCameraFrame): void {
  latestFrame = frame;
  for (const fn of listeners) {
    fn(frame);
  }
}

export function subscribeCameraFrame(fn: FrameListener): () => void {
  listeners.add(fn);
  fn(latestFrame);
  return () => {
    listeners.delete(fn);
  };
}

export function getLatestCameraFrame(): SharedCameraFrame {
  return latestFrame;
}
