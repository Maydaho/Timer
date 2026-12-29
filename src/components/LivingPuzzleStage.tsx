import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import {
  evaluateCameraOrbit,
  getTabFaceNormal,
} from '../core/orbit';
import { publishCameraFrame } from '../core/orbitBus';
import { buildCube3x3Mesh, buildFtoMesh, disposeGroup } from '../three/puzzleMeshes';
import { AppView, PuzzleEvent } from '../types/app';

interface LivingPuzzleStageProps {
  activeView: AppView;
  orbitStep: number;
  activeEvent: PuzzleEvent;
  accentHex: string;
  bgHex: string;
  secondaryHex: string;
  mode: 'dark' | 'light';
  glowStrength: number; // 0..100
  visible: boolean;
  padState: 'idle' | 'holding' | 'ready';
  reducedMotion: boolean;
}

const EDGE_ANGLES: Partial<Record<AppView, number>> = {
  timer: -Math.PI / 2,   // Bottom (6 o'clock)
  stats: 0,              // Right (3 o'clock)
  trainer: Math.PI / 2,  // Top (12 o'clock)
  settings: Math.PI,     // Left (9 o'clock)
};

const VIEW_OPACITY: Record<AppView, number> = {
  timer: 0.96,
  stats: 0.72,
  trainer: 0.68,
  settings: 0.66,
  cube3d: 1,
};

function shortestAngleDelta(from: number, to: number): number {
  let diff = (to - from) % (Math.PI * 2);
  if (diff > Math.PI) diff -= Math.PI * 2;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}

/**
 * Turns a puzzle's authentic colored face normal toward the orbital camera at angle `camTheta`
 * so when the camera flies around the equator to any tab, that tab's real face greets it!
 */
function getRestingFaceQuaternion(view: AppView, event: PuzzleEvent): THREE.Quaternion {
  const normal = new THREE.Vector3(...getTabFaceNormal(view, event));
  const frontTarget = new THREE.Vector3(0.08, 0.24, 1).normalize();
  return new THREE.Quaternion().setFromUnitVectors(normal, frontTarget);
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

function buildThemeEnvironment(
  pmrem: THREE.PMREMGenerator,
  bgHex: string,
  accentHex: string,
  secondaryHex: string,
  mode: 'dark' | 'light',
): THREE.Texture {
  const envScene = new THREE.Scene();
  const bgColor = new THREE.Color(bgHex);
  const accentColor = new THREE.Color(accentHex);
  const secondaryColor = new THREE.Color(secondaryHex);
  const warmWhite = new THREE.Color('#fff4e6');

  const domeGeo = new THREE.SphereGeometry(20, 24, 16);
  const domeColor =
    mode === 'dark'
      ? bgColor.clone().multiplyScalar(0.85)
      : bgColor.clone().multiplyScalar(0.92);
  const domeMat = new THREE.MeshBasicMaterial({
    color: domeColor,
    side: THREE.BackSide,
  });
  envScene.add(new THREE.Mesh(domeGeo, domeMat));

  const keyCardGeo = new THREE.PlaneGeometry(14, 12);
  const keyCardColor = accentColor.clone().lerp(warmWhite, mode === 'dark' ? 0.42 : 0.65);
  const keyCardMat = new THREE.MeshBasicMaterial({
    color: keyCardColor.multiplyScalar(mode === 'dark' ? 2.6 : 1.7),
    side: THREE.DoubleSide,
  });
  const keyCard = new THREE.Mesh(keyCardGeo, keyCardMat);
  keyCard.position.set(-9, 8, 7);
  keyCard.lookAt(0, 0, 0);
  envScene.add(keyCard);

  const washCardGeo = new THREE.PlaneGeometry(11, 8);
  const washCardColor = secondaryColor.clone().lerp(accentColor, 0.45);
  const washCardMat = new THREE.MeshBasicMaterial({
    color: washCardColor.multiplyScalar(mode === 'dark' ? 0.72 : 0.8),
    side: THREE.DoubleSide,
  });
  const washCard = new THREE.Mesh(washCardGeo, washCardMat);
  washCard.position.set(-10, -2, 3);
  washCard.lookAt(0, 0, 0);
  envScene.add(washCard);

  const rimCardGeo = new THREE.PlaneGeometry(11, 10);
  const rimCardColor =
    mode === 'dark'
      ? accentColor.clone().lerp(warmWhite, 0.25).multiplyScalar(1.1)
      : new THREE.Color('#ffffff').multiplyScalar(0.8);
  const rimCardMat = new THREE.MeshBasicMaterial({
    color: rimCardColor,
    side: THREE.DoubleSide,
  });
  const rimCard = new THREE.Mesh(rimCardGeo, rimCardMat);
  rimCard.position.set(10, 2, -6);
  rimCard.lookAt(0, 0, 0);
  envScene.add(rimCard);

  const envTex = pmrem.fromScene(envScene, 0.055).texture;

  domeGeo.dispose();
  domeMat.dispose();
  keyCardGeo.dispose();
  keyCardMat.dispose();
  washCardGeo.dispose();
  washCardMat.dispose();
  rimCardGeo.dispose();
  rimCardMat.dispose();

  return envTex;
}

function buildStarfield(): { points: THREE.Points; material: THREE.PointsMaterial } {
  const count = 280;
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);

  let seed = 42197;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  for (let i = 0; i < count; i++) {
    const u = rand();
    const v = rand();
    const theta = u * 2 * Math.PI;
    const phi = Math.acos(2 * v - 1);
    const radius = 9 + rand() * 20;

    positions[i * 3] = radius * Math.sin(phi) * Math.cos(theta);
    positions[i * 3 + 1] = radius * Math.sin(phi) * Math.sin(theta);
    positions[i * 3 + 2] = radius * Math.cos(phi);

    const tint = 0.65 + rand() * 0.35;
    colors[i * 3] = tint;
    colors[i * 3 + 1] = tint * (0.9 + rand() * 0.1);
    colors[i * 3 + 2] = tint * (0.82 + rand() * 0.18);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

  const material = new THREE.PointsMaterial({
    size: 0.095,
    vertexColors: true,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
    sizeAttenuation: true,
  });

  const points = new THREE.Points(geo, material);
  points.name = 'deep-space-stars';
  return { points, material };
}

export function LivingPuzzleStage({
  activeView,
  orbitStep,
  activeEvent,
  accentHex,
  bgHex,
  secondaryHex,
  mode,
  glowStrength,
  visible,
  padState,
  reducedMotion,
}: LivingPuzzleStageProps) {
  const mountRef = useRef<HTMLDivElement>(null);
  const targetOpacity = visible ? VIEW_OPACITY[activeView] : 0;

  const propsRef = useRef({
    activeView,
    orbitStep,
    activeEvent,
    accentHex,
    bgHex,
    secondaryHex,
    mode,
    glowStrength,
    visible,
    padState,
    reducedMotion,
  });
  const triggerRef = useRef<(() => void) | null>(null);
  const rebuildEnvRef = useRef<(() => void) | null>(null);
  const startFlightRef = useRef<
    ((prevView: AppView, prevStep: number, nextView: AppView, nextStep: number) => void) | null
  >(null);

  const prevViewRef = useRef<AppView>(activeView);
  const prevStepRef = useRef<number>(orbitStep);
  const prevEventRef = useRef<PuzzleEvent>(activeEvent);

  propsRef.current = {
    activeView,
    orbitStep,
    activeEvent,
    accentHex,
    bgHex,
    secondaryHex,
    mode,
    glowStrength,
    visible,
    padState,
    reducedMotion,
  };

  useEffect(() => {
    const pv = prevViewRef.current;
    const ps = prevStepRef.current;
    const pe = prevEventRef.current;
    prevViewRef.current = activeView;
    prevStepRef.current = orbitStep;
    prevEventRef.current = activeEvent;

    if (pv !== activeView || ps !== orbitStep) {
      startFlightRef.current?.(pv, ps, activeView, orbitStep);
    } else if (pe !== activeEvent) {
      startFlightRef.current?.(activeView, orbitStep, activeView, orbitStep);
    }
    triggerRef.current?.();
  }, [activeView, orbitStep, activeEvent, visible, padState, reducedMotion, glowStrength, mode]);

  useEffect(() => {
    const id = window.setTimeout(() => {
      rebuildEnvRef.current?.();
      triggerRef.current?.();
    }, 60);
    return () => window.clearTimeout(id);
  }, [bgHex, accentHex, secondaryHex, mode]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(
      34,
      container.clientWidth / Math.max(1, container.clientHeight),
      0.1,
      90,
    );
    camera.position.set(0, 0, 8.6);

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      alpha: true,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.0;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    container.appendChild(renderer.domElement);

    const pmrem = new THREE.PMREMGenerator(renderer);
    let currentEnvTex = buildThemeEnvironment(
      pmrem,
      propsRef.current.bgHex,
      propsRef.current.accentHex,
      propsRef.current.secondaryHex,
      propsRef.current.mode,
    );
    scene.environment = currentEnvTex;

    // PS5 Directional Corner Light Rig + camera-following soft key so NO side of the cube goes dark during 360° orbit!
    const hemi = new THREE.HemisphereLight(0xf3dfd2, 0x62444a, 0.65);
    scene.add(hemi);

    const cornerKeyLight = new THREE.DirectionalLight(0xffe8d2, 2.2);
    cornerKeyLight.position.set(-5.8, 5.4, 4.4);
    scene.add(cornerKeyLight);

    const cornerAccentLight = new THREE.PointLight(0xe0a96d, 11, 28, 1.5);
    cornerAccentLight.position.set(-4.4, 3.6, 3.2);
    scene.add(cornerAccentLight);

    const backRimLight = new THREE.DirectionalLight(0xffffff, 0.72);
    backRimLight.position.set(5.4, -1.6, -4.5);
    scene.add(backRimLight);

    const { points: starfield, material: starMat } = buildStarfield();
    scene.add(starfield);

    // The puzzle sits at the heart of the 3D ring during space flight, then glides
    // gracefully out to each tab's side edge at rest.
    const orbitPivot = new THREE.Group();
    scene.add(orbitPivot);

    const spinPivot = new THREE.Group();
    orbitPivot.add(spinPivot);

    const ftoGroup = buildFtoMesh();
    const cubeGroup = buildCube3x3Mesh();
    spinPivot.add(ftoGroup);
    spinPivot.add(cubeGroup);

    const initialEdgeAngle = EDGE_ANGLES[propsRef.current.activeView] ?? -Math.PI / 2;
    const initialQuat = getRestingFaceQuaternion(
      propsRef.current.activeView,
      propsRef.current.activeEvent,
    );
    const initialCamTheta = propsRef.current.orbitStep * (Math.PI / 2);

    const cur = {
      scale: 1.72,
      edgeAngle: initialEdgeAngle,
      orbitMix: propsRef.current.activeView === 'cube3d' ? 0 : 1,
      camTheta: initialCamTheta,
      camDist: 8.6,
      fov: 34,
      quat: initialQuat.clone(),
    };

    const flight = {
      active: false,
      startMs: 0,
      fromCamTheta: initialCamTheta,
      toCamTheta: initialCamTheta,
      fromEdgeAngle: initialEdgeAngle,
      toEdgeAngle: initialEdgeAngle,
      fromQuat: initialQuat.clone(),
      toQuat: initialQuat.clone(),
    };

    let ambientAngle = 0;
    let ambientClock = 0;
    const pointer = { x: 0, y: 0 };
    const dragOffset = { x: 0, y: 0, active: false, lastX: 0, lastY: 0 };
    let lastTime = performance.now();
    let frameId = 0;
    let renderBusy = false;
    let renderDirty = false;
    let disposed = false;

    const tmpQuat = new THREE.Quaternion();
    const camRight = new THREE.Vector3();
    const camUp = new THREE.Vector3();
    const ambientQuat = new THREE.Quaternion();
    const dragQuatX = new THREE.Quaternion();
    const dragQuatY = new THREE.Quaternion();
    const axisX = new THREE.Vector3(1, 0, 0);
    const axisY = new THREE.Vector3(0, 1, 0);

    startFlightRef.current = (fromView, fromStep, toView, toStep) => {
      const p = propsRef.current;
      const nextEdgeAngle = EDGE_ANGLES[toView] ?? cur.edgeAngle;
      const nextQuat = getRestingFaceQuaternion(toView, p.activeEvent);
      const nextCamTheta = toStep * (Math.PI / 2);

      if (
        fromView !== toView &&
        fromView !== 'cube3d' &&
        toView !== 'cube3d' &&
        !p.reducedMotion &&
        !isSoftwareGl
      ) {
        flight.active = true;
        flight.startMs = performance.now();
        flight.fromCamTheta = fromStep * (Math.PI / 2);
        flight.toCamTheta = nextCamTheta;
        flight.fromEdgeAngle = cur.edgeAngle;
        flight.toEdgeAngle = nextEdgeAngle;
        flight.fromQuat.copy(cur.quat);
        flight.toQuat.copy(nextQuat);
      } else {
        flight.active = false;
        cur.camTheta = nextCamTheta;
        flight.toQuat.copy(nextQuat);
        if (isSoftwareGl || p.reducedMotion) {
          cur.quat.copy(nextQuat);
          cur.edgeAngle = nextEdgeAngle;
          cur.orbitMix = toView === 'cube3d' ? 0 : 1;
          cur.camDist = 8.6;
          cur.fov = 34;
          if (p.reducedMotion) {
            publishCameraFrame({ active: false, camTheta: nextCamTheta, pullBack: 0, fovDeg: 34 });
          }
        }
      }
    };

    const applyLighting = () => {
      const p = propsRef.current;
      const glowFactor = 0.45 + (p.glowStrength / 100) * 0.9;
      const accentColor = new THREE.Color(p.accentHex);
      const warmWhite = new THREE.Color('#fff4e8');
      const bgColor = new THREE.Color(p.bgHex);

      cornerKeyLight.color.copy(accentColor).lerp(warmWhite, p.mode === 'dark' ? 0.56 : 0.78);
      cornerKeyLight.intensity = (p.mode === 'dark' ? 2.15 : 1.75) * (0.75 + glowFactor * 0.35);

      cornerAccentLight.color.copy(accentColor);
      cornerAccentLight.intensity = p.mode === 'dark' ? 11 * glowFactor : 5 * glowFactor;

      hemi.color.copy(warmWhite).lerp(accentColor, 0.25);
      hemi.groundColor.copy(bgColor).lerp(warmWhite, 0.30);
      hemi.intensity = p.mode === 'dark' ? 0.65 : 0.85;

      backRimLight.color.copy(accentColor).lerp(warmWhite, 0.65);
      backRimLight.intensity = p.mode === 'dark' ? 0.76 : 0.44;

      starMat.color.copy(warmWhite).lerp(accentColor, 0.32);
      starMat.opacity = p.mode === 'dark' ? 0.74 : 0.16;

      renderer.toneMappingExposure = p.mode === 'dark' ? 1.0 : 1.02;
    };

    rebuildEnvRef.current = () => {
      if (disposed) return;
      const nextEnv = buildThemeEnvironment(
        pmrem,
        propsRef.current.bgHex,
        propsRef.current.accentHex,
        propsRef.current.secondaryHex,
        propsRef.current.mode,
      );
      scene.environment = nextEnv;
      currentEnvTex.dispose();
      currentEnvTex = nextEnv;
    };

    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (gl && typeof gl.fenceSync === 'function') {
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          if (disposed) return;
          const status = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
          if (status === gl.UNSIGNALED) {
            frameId = window.setTimeout(poll, 6);
          } else {
            if (sync) gl.deleteSync(sync);
            frameId = window.setTimeout(cb, 80);
          }
        };
        frameId = window.setTimeout(poll, 6);
      } else {
        frameId = window.setTimeout(cb, 80);
      }
    };

    const getOrbitMetrics = () => {
      const w = container.clientWidth;
      const h = Math.max(1, container.clientHeight);
      const aspect = w / h;
      const halfH = Math.tan(THREE.MathUtils.degToRad(34 / 2)) * 8.6;
      const halfW = halfH * aspect;
      const narrow = w < 768;

      const edgeScale = narrow ? 0.9 : Math.min(1.88, Math.max(1.46, aspect * 1.12));
      const puzzleRadius = 1.48 * edgeScale;
      const visibleDepth = puzzleRadius * 0.8;

      return {
        radiusX: halfW + puzzleRadius - visibleDepth * (narrow ? 0.96 : 1.16),
        radiusY: halfH + puzzleRadius - visibleDepth * 1.12,
        edgeScale,
        centerScale: narrow ? 0.78 : 1.12,
      };
    };

    const requestRender = () => {
      if (disposed) return;
      if (renderBusy) {
        renderDirty = true;
        return;
      }
      renderBusy = true;
      frameId = requestAnimationFrame(() => {
        if (disposed) return;
        renderDirty = false;

        const now = performance.now();
        const dt = Math.min((now - lastTime) / 1000, 0.05);
        lastTime = now;

        const p = propsRef.current;
        if (!p.visible) {
          ftoGroup.visible = false;
          cubeGroup.visible = false;
          starfield.visible = false;
          renderer.render(scene, camera);
          renderBusy = false;
          return;
        }

        applyLighting();

        ftoGroup.visible = p.activeEvent === 'fto';
        cubeGroup.visible = p.activeEvent === '3x3';
        starfield.visible = true;

        const metrics = getOrbitMetrics();
        const holdBoost = p.padState === 'ready' ? 1.04 : p.padState === 'holding' ? 0.97 : 1.0;
        const isCenter = p.activeView === 'cube3d';

        const shouldSpin = !isSoftwareGl && !p.reducedMotion && !isCenter;
        if (shouldSpin) {
          ambientAngle += dt * 0.08;
          ambientClock += dt;
        }

        if (!isCenter && !dragOffset.active) {
          dragOffset.x = THREE.MathUtils.damp(dragOffset.x, 0, 5.2, dt);
          dragOffset.y = THREE.MathUtils.damp(dragOffset.y, 0, 5.2, dt);
        }

        let targetMix = isCenter ? 0 : 1;
        let targetScale = (isCenter ? metrics.centerScale : metrics.edgeScale) * holdBoost;
        let targetCamDist = 8.6;
        let targetFov = 34;
        let flightRunning = false;
        let pullBackOut = 0;

        if (flight.active && !isCenter && !p.reducedMotion) {
          const elapsedSec = (now - flight.startMs) / 1000;
          const sample = evaluateCameraOrbit(elapsedSec);
          if (sample.active) {
            flightRunning = true;
            pullBackOut = sample.pullBack;
            targetCamDist = 8.6 + sample.pullBack * 4.8;
            targetFov = sample.fovDeg;
            targetMix = sample.edgeFactor;

            // Keep the puzzle centered and heroic while the camera flies past the preloaded pages!
            const flightCenterScale = metrics.centerScale * 0.96;
            targetScale =
              (flightCenterScale + (metrics.edgeScale - flightCenterScale) * sample.edgeFactor) *
              holdBoost;

            // True shared orbital angle driving BOTH camera AND the 4 preloaded HTML page cards!
            cur.camTheta =
              flight.fromCamTheta + (flight.toCamTheta - flight.fromCamTheta) * sample.camThetaT;
            cur.quat.copy(flight.fromQuat).slerp(flight.toQuat, sample.camThetaT);
            const deltaEdge = shortestAngleDelta(flight.fromEdgeAngle, flight.toEdgeAngle);
            cur.edgeAngle = flight.fromEdgeAngle + deltaEdge * sample.camThetaT;

            publishCameraFrame({
              active: true,
              camTheta: cur.camTheta,
              pullBack: pullBackOut,
              fovDeg: sample.fovDeg,
            });
          } else {
            flight.active = false;
            cur.camTheta = flight.toCamTheta;
            cur.edgeAngle = flight.toEdgeAngle;
            cur.quat.copy(flight.toQuat);
            publishCameraFrame({
              active: false,
              camTheta: cur.camTheta,
              pullBack: 0,
              fovDeg: 34,
            });
          }
        }

        const lambda = p.reducedMotion || isSoftwareGl ? 18 : flightRunning ? 14 : 4.5;

        if (!flightRunning) {
          const targetQuat = getRestingFaceQuaternion(p.activeView, p.activeEvent);
          cur.quat.slerp(targetQuat, 1 - Math.exp(-lambda * dt));
          const targetEdge = EDGE_ANGLES[p.activeView] ?? cur.edgeAngle;
          const edgeDiff = isCenter ? 0 : shortestAngleDelta(cur.edgeAngle, targetEdge);
          cur.edgeAngle += edgeDiff * (1 - Math.exp(-lambda * dt));
        }

        cur.orbitMix = THREE.MathUtils.damp(cur.orbitMix, targetMix, lambda, dt);
        cur.scale = THREE.MathUtils.damp(cur.scale, targetScale, lambda, dt);
        cur.camDist = THREE.MathUtils.damp(cur.camDist, targetCamDist, lambda, dt);
        cur.fov = THREE.MathUtils.damp(cur.fov, targetFov, lambda, dt);

        if (Math.abs(camera.fov - cur.fov) > 0.05) {
          camera.fov = cur.fov;
          camera.updateProjectionMatrix();
        }

        // Physical 3D camera orbit around (0, 0, 0) along the equator — stars sweep with TRUE parallax!
        const sinT = Math.sin(cur.camTheta);
        const cosT = Math.cos(cur.camTheta);
        camera.position.set(
          sinT * cur.camDist + (p.reducedMotion ? 0 : pointer.x * 0.2),
          p.reducedMotion ? 0 : -pointer.y * 0.14,
          cosT * cur.camDist,
        );
        camera.lookAt(0, 0, 0);

        // Keep the PS5 corner directional light orbiting gently relative to the camera so
        // NO side of the cube goes pitch-dark when flying around the back face!
        cornerKeyLight.position.set(
          sinT * 5.8 - cosT * 5.2,
          5.2,
          cosT * 5.8 + sinT * 5.2,
        );
        cornerAccentLight.position.set(
          sinT * 4.2 - cosT * 4.0,
          3.4,
          cosT * 4.2 + sinT * 4.0,
        );
        backRimLight.position.set(
          -sinT * 5.2 + cosT * 4.8,
          -1.6,
          -cosT * 5.2 - sinT * 4.8,
        );

        // Offset puzzle cleanly in camera-local right/up axes so it parks on each tab's side edge!
        camRight.set(cosT, 0, -sinT);
        camUp.set(0, 1, 0);
        const offsetX = Math.cos(cur.edgeAngle) * metrics.radiusX * cur.orbitMix;
        const offsetY =
          Math.sin(cur.edgeAngle) * metrics.radiusY * cur.orbitMix +
          (1 - cur.orbitMix) * 0.06;
        orbitPivot.position
          .set(0, 0, 0)
          .addScaledVector(camRight, offsetX)
          .addScaledVector(camUp, offsetY);
        orbitPivot.scale.setScalar(cur.scale);

        // Keep the puzzle genuinely anchored in space so flying the camera around
        // the 4-tab ring reveals real different sides, vertices, and caps of the puzzle!
        const swayY = shouldSpin && !flightRunning ? Math.sin(ambientAngle * 1.4) * 0.16 : 0;
        const swayX = shouldSpin && !flightRunning ? Math.sin(ambientClock * 0.28) * 0.08 : 0;
        ambientQuat.setFromEuler(new THREE.Euler(swayX, swayY, 0));
        dragQuatX.setFromAxisAngle(axisY, dragOffset.x + (p.reducedMotion ? 0 : pointer.x * 0.08));
        dragQuatY.setFromAxisAngle(axisX, dragOffset.y + (p.reducedMotion ? 0 : pointer.y * 0.06));
        tmpQuat
          .copy(dragQuatX)
          .multiply(dragQuatY)
          .multiply(cur.quat)
          .multiply(ambientQuat);
        spinPivot.quaternion.copy(tmpQuat);

        if (shouldSpin && !flightRunning) {
          starfield.rotation.y += dt * 0.008;
        }

        renderer.render(scene, camera);

        const settleDist =
          Math.abs(cur.orbitMix - targetMix) +
          Math.abs(cur.scale - targetScale) +
          Math.abs(cur.camDist - targetCamDist) +
          Math.abs(cur.fov - targetFov) +
          (isCenter ? 0 : Math.abs(dragOffset.x) + Math.abs(dragOffset.y));

        const done = () => {
          renderBusy = false;
          if (renderDirty || settleDist > 0.004 || shouldSpin || flightRunning) {
            requestRender();
          }
        };

        if (isSoftwareGl) afterDraw(done);
        else done();
      });
    };

    triggerRef.current = requestRender;

    const handleResize = () => {
      if (!container) return;
      const w = container.clientWidth;
      const h = Math.max(1, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      requestRender();
    };

    const handlePointerMove = (e: PointerEvent) => {
      if (isSoftwareGl || !propsRef.current.visible) return;
      if (dragOffset.active && propsRef.current.activeView === 'cube3d') {
        dragOffset.x += (e.clientX - dragOffset.lastX) * 0.008;
        dragOffset.y = THREE.MathUtils.clamp(
          dragOffset.y + (e.clientY - dragOffset.lastY) * 0.008,
          -1.2,
          1.2,
        );
        dragOffset.lastX = e.clientX;
        dragOffset.lastY = e.clientY;
        requestRender();
        return;
      }
      pointer.x = (e.clientX / window.innerWidth) * 2 - 1;
      pointer.y = (e.clientY / window.innerHeight) * 2 - 1;
      requestRender();
    };

    const handlePointerDown = (e: PointerEvent) => {
      if (propsRef.current.activeView === 'cube3d') {
        dragOffset.active = true;
        dragOffset.lastX = e.clientX;
        dragOffset.lastY = e.clientY;
      }
    };

    const handlePointerUp = () => {
      dragOffset.active = false;
    };

    const handleContextLost = (e: Event) => {
      e.preventDefault();
    };

    renderer.domElement.addEventListener('webglcontextlost', handleContextLost);
    window.addEventListener('resize', handleResize);
    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    window.addEventListener('pointerdown', handlePointerDown, { passive: true });
    window.addEventListener('pointerup', handlePointerUp, { passive: true });

    requestRender();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('pointerup', handlePointerUp);
      disposeGroup(ftoGroup);
      disposeGroup(cubeGroup);
      starfield.geometry.dispose();
      starMat.dispose();
      currentEnvTex.dispose();
      pmrem.dispose();
      renderer.dispose();
      if (renderer.domElement.parentElement === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  return (
    <div
      ref={mountRef}
      data-testid="living-3d-stage"
      aria-hidden="true"
      className="fixed inset-0 z-[1] pointer-events-none transition-opacity duration-300 ease-out"
      style={{ opacity: targetOpacity }}
    />
  );
}
