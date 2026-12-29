import { ReactNode, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  evaluateCameraOrbit,
  ORBIT_INDEX,
  ORBIT_VIEWS,
  SPACE_ORBIT_DURATION_SEC,
  TAB_FACE_COLOR,
} from '../core/orbit';
import { publishCameraFrame, subscribeCameraFrame } from '../core/orbitBus';
import { AppView } from '../types/app';

interface SpaceTravelStageProps {
  activeView: AppView;
  orbitStep: number;
  reducedMotion: boolean;
  renderView: (view: AppView) => ReactNode;
}

const isSoftwareGl = (() => {
  if (typeof document === 'undefined') return true;
  const gl = document.createElement('canvas').getContext('webgl2');
  if (!gl) return true;
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
  const gpu = String(gl.getParameter(param));
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
})();

const CARD_LABELS: Record<Exclude<AppView, 'cube3d'>, string> = {
  timer: 'Timer',
  stats: 'Stats',
  trainer: 'Trainer',
  settings: 'Studio',
};

function isOrbitalView(view: AppView): view is Exclude<AppView, 'cube3d'> {
  return view !== 'cube3d';
}

/**
 * Places ALL 4 main pages (`Timer`, `Stats`, `Trainer`, `Studio`) on a true
 * CSS 3D orbital ring synchronized frame-for-frame with the Three.js camera.
 *
 * When switching tabs:
 *   1. Zooms out and LEAVES your current page visibly parked in space.
 *   2. Camera orbits continuously past the cube faces — showing the waiting
 *      PRELOADED destination page (and any face passed along the way!).
 *   3. Zooms straight into the destination page until it locks flat & sharp.
 */
export function SpaceTravelStage({
  activeView,
  orbitStep,
  reducedMotion,
  renderView,
}: SpaceTravelStageProps) {
  const stageRef = useRef<HTMLDivElement>(null);
  const ringRef = useRef<HTMLDivElement>(null);
  const cardRefs = useRef<Partial<Record<Exclude<AppView, 'cube3d'>, HTMLDivElement | null>>>({});
  const badgeRefs = useRef<Partial<Record<Exclude<AppView, 'cube3d'>, HTMLDivElement | null>>>({});

  const [size, setSize] = useState({ w: 1440, h: 900 });
  const [airborne, setAirborne] = useState(false);
  const [labTransition, setLabTransition] = useState(false);

  const prevViewRef = useRef<AppView>(activeView);
  const prevStepRef = useRef<number>(orbitStep);
  const seqRef = useRef(0);
  const rafRef = useRef(0);
  const settleTimerRef = useRef(0);

  useLayoutEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    setSize({ w: Math.max(320, el.clientWidth), h: Math.max(320, el.clientHeight) });
    const ro = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (rect && rect.width > 0 && rect.height > 0) {
        setSize({ w: rect.width, h: rect.height });
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Apply pixel-perfect synchronized CSS 3D camera transform to the ring & all 4 preloaded cards
  useEffect(() => {
    const applyFrame = (camTheta: number, pullBack: number, active: boolean) => {
      const ring = ringRef.current;
      if (!ring) return;

      if (!active) {
        ring.style.transform = '';
        return;
      }

      const w = size.w;
      // Wide ring leaves clean open gaps between adjacent cards so the giant 3D puzzle
      // and rushing stars are unmistakably visible right in the center between faces!
      const ringRadiusPx = w * 0.62;
      const pullBackPx = pullBack * Math.max(w * 1.15, 760);
      const camThetaDeg = (camTheta * 180) / Math.PI;

      ring.style.transform = `translate3d(0px, 0px, ${-(ringRadiusPx + pullBackPx)}px) rotateY(${-camThetaDeg}deg)`;

      // Subtle floating glass window chrome fades in smoothly ONLY while zoomed out in space
      const chromeAlpha = Math.max(0, Math.min(1, pullBack * 1.45));
      for (const view of ORBIT_VIEWS) {
        const card = cardRefs.current[view];
        const badge = badgeRefs.current[view];
        if (!card) continue;
        const faceColor = TAB_FACE_COLOR[view];
        card.style.borderColor =
          chromeAlpha > 0.04
            ? `color-mix(in srgb, ${faceColor} ${Math.round(chromeAlpha * 68)}%, transparent)`
            : 'transparent';
        card.style.backgroundColor =
          chromeAlpha > 0.04
            ? `color-mix(in srgb, var(--ot-bg) ${Math.round(chromeAlpha * 64)}%, transparent)`
            : 'transparent';
        card.style.boxShadow =
          chromeAlpha > 0.04
            ? `0 24px 80px -18px rgba(0,0,0,${(0.65 * chromeAlpha).toFixed(2)}), inset 0 0 60px color-mix(in srgb, ${faceColor} ${Math.round(chromeAlpha * 16)}%, transparent)`
            : 'none';
        if (badge) {
          badge.style.opacity = String(chromeAlpha);
        }
      }
    };

    const unsub = subscribeCameraFrame((frame) => {
      if (airborne) {
        applyFrame(frame.camTheta, frame.pullBack, true);
      }
    });
    return unsub;
  }, [airborne, size.w]);

  useEffect(() => {
    const prevView = prevViewRef.current;
    const prevStep = prevStepRef.current;
    if (prevView === activeView && prevStep === orbitStep) return;

    prevViewRef.current = activeView;
    prevStepRef.current = orbitStep;

    cancelAnimationFrame(rafRef.current);
    window.clearTimeout(settleTimerRef.current);

    if (reducedMotion) {
      setAirborne(false);
      setLabTransition(false);
      return;
    }

    seqRef.current += 1;
    const id = seqRef.current;

    if (!isOrbitalView(prevView) || !isOrbitalView(activeView)) {
      setAirborne(false);
      setLabTransition(true);
      settleTimerRef.current = window.setTimeout(() => {
        if (seqRef.current === id) setLabTransition(false);
      }, 280);
      return;
    }

    // Begin synchronized 3D camera orbit leaving ALL 4 preloaded pages parked around the cube!
    setLabTransition(false);
    setAirborne(true);

    const fromAngle = prevStep * (Math.PI / 2);
    const toAngle = orbitStep * (Math.PI / 2);
    const startMs = performance.now();

    // On software WebGL (where Three.js throttles frame pacing), drive the shared camera bus
    // smoothly so the 4 preloaded HTML page cards still orbit effortlessly at 60fps.
    if (isSoftwareGl) {
      const tick = () => {
        if (seqRef.current !== id) return;
        const elapsedSec = (performance.now() - startMs) / 1000;
        const sample = evaluateCameraOrbit(elapsedSec);
        const camTheta = fromAngle + (toAngle - fromAngle) * sample.camThetaT;
        publishCameraFrame({
          active: sample.active,
          camTheta,
          pullBack: sample.pullBack,
          fovDeg: sample.fovDeg,
        });
        if (sample.active) {
          rafRef.current = requestAnimationFrame(tick);
        } else {
          setAirborne(false);
        }
      };
      rafRef.current = requestAnimationFrame(tick);
      return;
    }

    settleTimerRef.current = window.setTimeout(() => {
      if (seqRef.current === id) {
        setAirborne(false);
      }
    }, SPACE_ORBIT_DURATION_SEC * 1000 + 60);

    return () => {
      cancelAnimationFrame(rafRef.current);
      window.clearTimeout(settleTimerRef.current);
    };
  }, [activeView, orbitStep, reducedMotion]);

  const scrollClassFor = (view: AppView, interactive: boolean) =>
    view === 'timer' || view === 'cube3d'
      ? 'overflow-hidden pb-16'
      : interactive
        ? 'overflow-y-auto pt-4 pb-16'
        : 'overflow-hidden pt-4 pb-16';

  const ringRadiusPx = size.w * 0.62;
  const perspectivePx = Math.max(900, size.h * 1.45);

  // At rest (or inspecting 3D Lab): native flat DOM with distinct key so flying ring transforms never leak
  if (!airborne || !isOrbitalView(activeView)) {
    return (
      <div
        ref={stageRef}
        key="stage-rest"
        data-orbit-flight={labTransition ? 'lab' : 'rest'}
        className="relative h-full w-full flex-1 min-h-0"
      >
        <div
          key={`rest-page-${activeView}`}
          className={`absolute inset-0 flex flex-col transition-opacity duration-200 ${scrollClassFor(
            activeView,
            true,
          )}`}
          style={{ opacity: labTransition ? 0.92 : 1 }}
        >
          {renderView(activeView)}
        </div>
      </div>
    );
  }

  // Airborne: ALL 4 preloaded pages remain visibly parked on the 3D orbital ring around the cube!
  return (
    <div
      ref={stageRef}
      key="stage-flying"
      data-orbit-flight="flying"
      className="relative h-full w-full flex-1 min-h-0 overflow-hidden"
      style={{ perspective: `${perspectivePx}px` }}
    >
      <div
        ref={ringRef}
        key="orbit-ring"
        className="relative h-full w-full"
        style={{
          transformStyle: 'preserve-3d',
          willChange: 'transform',
        }}
      >
        {ORBIT_VIEWS.map((view) => {
          const idx = ORBIT_INDEX[view] ?? 0;
          const angleDeg = idx * 90;
          const faceColor = TAB_FACE_COLOR[view];
          const isDest = view === activeView;
          return (
            <div
              key={view}
              ref={(el) => {
                cardRefs.current[view] = el;
              }}
              aria-hidden={!isDest}
              className={`absolute inset-0 flex flex-col rounded-[22px] border-[1.5px] pointer-events-none ${scrollClassFor(
                view,
                false,
              )}`}
              style={{
                transform: `rotateY(${angleDeg}deg) translateZ(${ringRadiusPx}px)`,
                backfaceVisibility: 'hidden',
                borderColor: 'transparent',
                willChange: 'transform',
              }}
            >
              {/* Floating face tag tucked cleanly inside bottom-right corner while zoomed out in deep space */}
              <div
                ref={(el) => {
                  badgeRefs.current[view] = el;
                }}
                aria-hidden="true"
                className="pointer-events-none absolute bottom-4 right-5 z-30 flex items-center gap-2 rounded-full border px-3.5 py-1 text-[11px] font-semibold tracking-wide uppercase whitespace-nowrap"
                style={{
                  opacity: 0,
                  backgroundColor: 'color-mix(in srgb, var(--ot-surface) 92%, transparent)',
                  borderColor: `color-mix(in srgb, ${faceColor} 72%, var(--ot-border))`,
                  color: 'var(--ot-text)',
                }}
              >
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: faceColor }}
                />
                {CARD_LABELS[view]}
              </div>
              {renderView(view)}
            </div>
          );
        })}
      </div>
    </div>
  );
}
