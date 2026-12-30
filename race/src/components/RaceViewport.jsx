import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { createObjectInstance, getSegmentLength } from '../engine/objectLibrary';

import {
  createProceduralPBRTextures,
  createAsphaltTexturesFromImage,
  disposeTextures,
} from '../engine/textures';
import { buildTrackEnvironment } from '../engine/track';
import { createF1CarMesh } from '../engine/carModel';
import {
  createInitialCars,
  resetCarToTrack,
  stepPhysicsSubstep,
  computeTelemetryAndStandings,
} from '../engine/physics';

export const CAMERA_MODES = ['T-Cam', 'Zadní', 'Kokpit', 'TV Helikoptéra'];

const srcTextureModules = import.meta.glob('../textures/*.{png,jpg,jpeg,webp}', {
  eager: true,
  import: 'default',
});

function createSkyDome() {
  const skyCanvas = document.createElement('canvas');
  skyCanvas.width = 32;
  skyCanvas.height = 256;
  const ctx = skyCanvas.getContext('2d');

  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0.0, '#1e3a8a');
  grad.addColorStop(0.35, '#afc9ff');
  grad.addColorStop(0.58, '#60a5fa');
  grad.addColorStop(0.74, '#bae6fd');
  grad.addColorStop(1.0, '#cbd5e1');

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 32, 256);

  const skyTex = new THREE.CanvasTexture(skyCanvas);
  skyTex.colorSpace = THREE.SRGBColorSpace;

  const skyGeo = new THREE.SphereGeometry(1200, 32, 20);
  const skyMat = new THREE.MeshBasicMaterial({
    map: skyTex,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });

  return new THREE.Mesh(skyGeo, skyMat);
}

export default function RaceViewport({
  gameState,
  cameraMode,
  resetSignal,
  restartSignal,
  onTrackReady,
  onTelemetryUpdate,
  onPlayerFinish,
  onCycleCamera,
  onResetCar,
  activeMapData = null,
}) {
  const containerRef = useRef(null);

  const stateRef = useRef({
    gameState,
    cameraMode,
    onTrackReady,
    onTelemetryUpdate,
    onPlayerFinish,
    onCycleCamera,
    onResetCar,
  });

  useEffect(() => {
    stateRef.current = {
      gameState,
      cameraMode,
      onTrackReady,
      onTelemetryUpdate,
      onPlayerFinish,
      onCycleCamera,
      onResetCar,
    };
  }, [
    gameState,
    cameraMode,
    onTrackReady,
    onTelemetryUpdate,
    onPlayerFinish,
    onCycleCamera,
    onResetCar,
  ]);

  const carsRef = useRef([]);
  const trackDataRef = useRef(null);
  const finishNotifiedRef = useRef(false);

  // Stav rozhlížení myší kolem vozu
  const orbitControlRef = useRef({
    isDragging: false,
    userInteracted: false,
    lastX: 0,
    lastY: 0,
    targetYaw: 0,
    targetPitch: 0,
    targetZoom: 1,
    currentYaw: 0,
    currentPitch: 0,
    currentZoom: 1,
  });

  useEffect(() => {
    const orb = orbitControlRef.current;
    orb.targetYaw = 0;
    orb.targetPitch = 0;
    orb.targetZoom = 1;
    orb.userInteracted = false;
  }, [cameraMode]);

  useEffect(() => {
    if (resetSignal === 0) return;
    const player = carsRef.current.find((c) => c.isPlayer);
    if (player && trackDataRef.current) {
      resetCarToTrack(player, trackDataRef.current);
    }
  }, [resetSignal]);

  useEffect(() => {
    if (restartSignal === 0 || !trackDataRef.current) return;
    carsRef.current = createInitialCars(trackDataRef.current);
    finishNotifiedRef.current = false;
  }, [restartSignal]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.86;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x93c5fd);
    scene.fog = new THREE.FogExp2(0x93c5fd, 0.00075);

    const skyDome = createSkyDome();
    scene.add(skyDome);

    // Vyvážené odlesky prostředí
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envRT.texture;
    if ('environmentIntensity' in scene) {
      scene.environmentIntensity = 0.32;
    }

    const camera = new THREE.PerspectiveCamera(60, width / height, 0.2, 1500);

    // 1. Přirozené rozptýlené světlo oblohy a země
    const hemiLight = new THREE.HemisphereLight(0xbae6fd, 0x1e293b, 0.45);
    scene.add(hemiLight);

    // 2. Hlavní slunce s ostrými stíny
    const sunOffset = new THREE.Vector3(78, 62, 48);
    const sunLight = new THREE.DirectionalLight(0xfff6e5, 1.9);
    sunLight.position.copy(sunOffset);
    sunLight.castShadow = true;
    sunLight.shadow.mapSize.set(2048, 2048);
    sunLight.shadow.camera.near = 10;
    sunLight.shadow.camera.far = 260;
    sunLight.shadow.camera.left = -72;
    sunLight.shadow.camera.right = 72;
    sunLight.shadow.camera.top = 72;
    sunLight.shadow.camera.bottom = -72;
    sunLight.shadow.bias = -0.0003;
    sunLight.shadow.normalBias = 0.022;
    scene.add(sunLight);
    scene.add(sunLight.target);

    // 3. Jemné doplňkové světlo pro prokreslení karbonu ve stínu
    const fillLight = new THREE.DirectionalLight(0xcbd5e1, 0.28);
    fillLight.position.set(-60, 32, -45);
    scene.add(fillLight);

    const textures = createProceduralPBRTextures();
    const trackData = buildTrackEnvironment(scene, textures, activeMapData);

    // Vykreslení vlastních svodidel a 3D objektů z uložené mapy
    if (activeMapData) {
      if (Array.isArray(activeMapData.barrierRuns)) {
        for (const run of activeMapData.barrierRuns) {
          const pts = run.points || [];
          const segLen = getSegmentLength(run.type);
          for (let i = 0; i < pts.length - 1; i++) {
            const dx = pts[i + 1].x - pts[i].x;
            const dz = pts[i + 1].z - pts[i].z;
            const dist = Math.hypot(dx, dz);
            if (dist < 0.4) continue;
            const count = Math.max(1, Math.round(dist / segLen));
            const rotY = -Math.atan2(dz, dx);
            for (let s = 0; s < count; s++) {
              const frac = (s + 0.5) / count;
              const segMesh = createObjectInstance(run.type);
              segMesh.position.set(pts[i].x + dx * frac, 0, pts[i].z + dz * frac);
              segMesh.rotation.y = rotY;
              segMesh.scale.set(dist / count / segLen, 1, 1);
              segMesh.traverse((child) => {
                if (child.isMesh) {
                  child.castShadow = true;
                  child.receiveShadow = true;
                }
              });
              scene.add(segMesh);
            }
          }
        }
      }

      if (Array.isArray(activeMapData.placedObjects)) {
        for (const obj of activeMapData.placedObjects) {
          const mesh = createObjectInstance(obj.type);
          mesh.position.set(obj.x, 0, obj.z);
          mesh.rotation.y = obj.rotationY || 0;
          mesh.scale.setScalar(obj.scale || 1);
          mesh.traverse((child) => {
            if (child.isMesh) {
              child.castShadow = true;
              child.receiveShadow = true;
            }
          });
          scene.add(mesh);
        }
      }
    }

    trackDataRef.current = trackData;

    const applyLoadedAsphalt = (img) => {
      const mat = trackDataRef.current?.asphaltMat;
      if (!mat) return;
      const repeatAlong = Math.max(
        20,
        Math.round((trackDataRef.current?.totalLength || 960) / 6)
      );
      const newTex = createAsphaltTexturesFromImage(img, 1, repeatAlong);
      if (mat.map) mat.map.dispose();
      if (mat.normalMap) mat.normalMap.dispose();
      if (mat.roughnessMap) mat.roughnessMap.dispose();

      mat.map = newTex.map;
      mat.normalMap = newTex.normalMap;
      mat.roughnessMap = newTex.roughnessMap;
      mat.needsUpdate = true;
    };

    const loadFolderAsphaltTexture = () => {
      const srcEntries = Object.entries(srcTextureModules);
      if (srcEntries.length > 0) {
        const preferred =
          srcEntries.find(([path]) => path.toLowerCase().includes('asphalt')) || srcEntries[0];
        const img = new Image();
        img.onload = () => applyLoadedAsphalt(img);
        img.src = preferred[1];
        return;
      }

      const candidates = [
        '/textures/asphalt.jpg',
        '/textures/asphalt.png',
        '/textures/asphalt.jpeg',
        '/textures/asphalt.webp',
      ];

      const tryCandidate = (idx) => {
        if (idx >= candidates.length) return;
        const img = new Image();
        img.onload = () => applyLoadedAsphalt(img);
        img.onerror = () => tryCandidate(idx + 1);
        img.src = candidates[idx];
      };

      tryCandidate(0);
    };

    loadFolderAsphaltTexture();

    const initialCars = createInitialCars(trackData);
    carsRef.current = initialCars;
    finishNotifiedRef.current = false;

    const carVisuals = initialCars.map((car) => {
      const meshBundle = createF1CarMesh({
        primaryColor: car.primaryColor,
        secondaryColor: car.secondaryColor,
        accentColor: car.accentColor,
        helmetColor: car.helmetColor,
        textures,
      });
      meshBundle.root.position.set(car.x, 0, car.z);
      meshBundle.root.rotation.y = car.heading;
      scene.add(meshBundle.root);
      return { id: car.id, ...meshBundle };
    });

    if (stateRef.current.onTrackReady) {
      stateRef.current.onTrackReady(trackData.trackPoints2D);
    }

    // Ovládání kamery myší (tažení + kolečko + dvojklik pro reset)
    const domElem = renderer.domElement;
    domElem.style.cursor = 'grab';

    const resetOrbitCamera = () => {
      const orb = orbitControlRef.current;
      orb.targetYaw = 0;
      orb.targetPitch = 0;
      orb.targetZoom = 1;
      orb.userInteracted = false;
    };

    const handleMouseDown = (e) => {
      if (e.button !== 0 && e.button !== 2) return;
      const orb = orbitControlRef.current;
      orb.isDragging = true;
      orb.userInteracted = true;
      orb.lastX = e.clientX;
      orb.lastY = e.clientY;
      domElem.style.cursor = 'grabbing';
    };

    const handleMouseMove = (e) => {
      const orb = orbitControlRef.current;
      if (!orb.isDragging) return;

      const dx = e.clientX - orb.lastX;
      const dy = e.clientY - orb.lastY;
      orb.lastX = e.clientX;
      orb.lastY = e.clientY;

      orb.targetYaw -= dx * 0.0065;
      orb.targetPitch = Math.max(-0.28, Math.min(1.15, orb.targetPitch + dy * 0.0055));
    };

    const handleMouseUp = () => {
      const orb = orbitControlRef.current;
      if (!orb.isDragging) return;
      orb.isDragging = false;
      domElem.style.cursor = 'grab';
    };

    const handleWheel = (e) => {
      e.preventDefault();
      const orb = orbitControlRef.current;
      orb.userInteracted = true;
      const nextZoom = orb.targetZoom + e.deltaY * 0.001;
      orb.targetZoom = Math.max(0.55, Math.min(2.4, nextZoom));
    };

    const handleDoubleClick = () => {
      resetOrbitCamera();
    };

    const handleContextMenu = (e) => {
      e.preventDefault();
    };

    domElem.addEventListener('mousedown', handleMouseDown);
    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    domElem.addEventListener('wheel', handleWheel, { passive: false });
    domElem.addEventListener('dblclick', handleDoubleClick);
    domElem.addEventListener('contextmenu', handleContextMenu);

    const keys = {};
    const handleKeyDown = (e) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
        e.preventDefault();
      }
      if (!keys[e.code]) {
        if (e.code === 'KeyC' && stateRef.current.onCycleCamera) {
          stateRef.current.onCycleCamera();
        }
        if (e.code === 'KeyR' && stateRef.current.onResetCar) {
          stateRef.current.onResetCar();
        }
        if (e.code === 'KeyV') {
          resetOrbitCamera();
        }
      }
      keys[e.code] = true;
    };

    const handleKeyUp = (e) => {
      keys[e.code] = false;
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);

    const handleResize = () => {
      if (!container) return;
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || window.innerHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', handleResize);

    let animId = 0;
    let lastTime = performance.now();
    let hudTimer = 0;
    let menuOrbitAngle = 0.55;
    const smoothCamPos = new THREE.Vector3();
    const smoothLookAt = new THREE.Vector3();
    let cameraInitialized = false;

    const animate = (now) => {
      animId = requestAnimationFrame(animate);

      const rawDt = (now - lastTime) / 1000;
      lastTime = now;
      const dt = Math.min(0.05, Math.max(0.001, rawDt));

      const {
        gameState: currentGameState,
        cameraMode: currentCamMode,
        onTelemetryUpdate: emitTelemetry,
        onPlayerFinish: emitFinish,
      } = stateRef.current;

      const throttlePressed = keys['KeyW'] || keys['ArrowUp'] ? 1 : 0;
      const brakePressed = keys['KeyS'] || keys['ArrowDown'] ? 1 : 0;
      const steerLeft = keys['KeyA'] || keys['ArrowLeft'] ? 1 : 0;
      const steerRight = keys['KeyD'] || keys['ArrowRight'] ? 1 : 0;
      const drsPressed = Boolean(keys['ShiftLeft'] || keys['ShiftRight'] || keys['KeyE']);

      const playerInput = {
        throttle: throttlePressed,
        brake: brakePressed,
        steer: steerLeft - steerRight,
        drs: drsPressed,
      };

      const cars = carsRef.current;

      if (currentGameState === 'racing' || currentGameState === 'finished') {
        const subSteps = 4;
        const subDt = dt / subSteps;
        for (let s = 0; s < subSteps; s++) {
          stepPhysicsSubstep(
            cars,
            trackData,
            playerInput,
            currentGameState,
            subDt,
            null
          );
        }
      } else if (currentGameState === 'countdown') {
        const player = cars.find((c) => c.isPlayer);
        if (player) {
          player.throttle = throttlePressed;
          player.steerAngle = (steerLeft - steerRight) * 0.22;
        }
      }

      for (let i = 0; i < cars.length; i++) {
        const car = cars[i];
        const vis = carVisuals[i];
        if (!vis) continue;

        vis.root.position.set(car.x, 0, car.z);
        vis.root.rotation.y = car.heading;

        for (const fw of vis.frontWheels) {
          fw.rotation.y = car.steerAngle;
        }
        for (const w of vis.allWheels) {
          w.spinGroup.rotation.x = car.wheelSpin;
        }

        const targetDrsRot = car.drsActive ? 0.03 : 0.34;
        vis.drsFlap.rotation.x += (targetDrsRot - vis.drsFlap.rotation.x) * Math.min(1, dt * 14);
      }

      const stats = computeTelemetryAndStandings(cars, trackData);

      if (
        stats.playerFinished &&
        currentGameState === 'racing' &&
        !finishNotifiedRef.current &&
        emitFinish
      ) {
        finishNotifiedRef.current = true;
        emitFinish();
      }

      hudTimer += dt;
      if (hudTimer >= 0.05 && emitTelemetry) {
        hudTimer = 0;
        emitTelemetry(stats);
      }

      const orb = orbitControlRef.current;
      const orbitLerp = Math.min(1, dt * 14);
      orb.currentYaw += (orb.targetYaw - orb.currentYaw) * orbitLerp;
      orb.currentPitch += (orb.targetPitch - orb.currentPitch) * orbitLerp;
      orb.currentZoom += (orb.targetZoom - orb.currentZoom) * orbitLerp;

      const player = cars.find((c) => c.isPlayer) || cars[0];
      if (player) {
        sunLight.position.set(
          player.x + sunOffset.x,
          sunOffset.y,
          player.z + sunOffset.z
        );
        sunLight.target.position.set(player.x, 0, player.z);
        sunLight.target.updateMatrixWorld();

        const fwdX = Math.sin(player.heading);
        const fwdZ = Math.cos(player.heading);

        const desiredPos = new THREE.Vector3();
        const desiredTarget = new THREE.Vector3();
        let targetFov = 60;

        const setOrbitAroundCar = (baseDist, baseHeight, baseYawOffset, lookHeight, forwardLead) => {
          const dist = baseDist * orb.currentZoom;
          const totalYaw = player.heading + Math.PI + baseYawOffset + orb.currentYaw;
          const elevation = Math.max(0.06, Math.min(1.38, baseHeight + orb.currentPitch));

          const horizDist = Math.cos(elevation) * dist;
          const vertHeight = Math.sin(elevation) * dist + 0.45;

          desiredPos.set(
            player.x + Math.sin(totalYaw) * horizDist,
            Math.max(0.25, vertHeight),
            player.z + Math.cos(totalYaw) * horizDist
          );

          const forwardFactor = Math.max(0, Math.cos(baseYawOffset + orb.currentYaw));
          desiredTarget.set(
            player.x + fwdX * forwardLead * forwardFactor,
            lookHeight,
            player.z + fwdZ * forwardLead * forwardFactor
          );
        };

        if (currentGameState === 'menu') {
          if (!orb.userInteracted) {
            menuOrbitAngle += dt * 0.28;
          }
          const dist = 6.2 * orb.currentZoom;
          const yaw = menuOrbitAngle + orb.currentYaw;
          const elev = Math.max(0.08, Math.min(1.32, 0.28 + orb.currentPitch));
          desiredPos.set(
            player.x + Math.sin(yaw) * Math.cos(elev) * dist,
            Math.max(0.3, Math.sin(elev) * dist + 0.5),
            player.z + Math.cos(yaw) * Math.cos(elev) * dist
          );
          desiredTarget.set(player.x, 0.58, player.z);
          targetFov = 52;
        } else if (currentCamMode === 'Kokpit') {
          const headYaw = player.heading + Math.max(-2.35, Math.min(2.35, orb.currentYaw));
          const headPitch = Math.max(-0.35, Math.min(0.75, orb.currentPitch));
          desiredPos.set(
            player.x + fwdX * 0.26,
            0.92,
            player.z + fwdZ * 0.26
          );
          desiredTarget.set(
            desiredPos.x + Math.sin(headYaw) * Math.cos(headPitch) * 20,
            desiredPos.y + Math.sin(headPitch) * 20 - 0.12,
            desiredPos.z + Math.cos(headYaw) * Math.cos(headPitch) * 20
          );
          targetFov = 66 + Math.min(8, player.speed * 0.08);
        } else if (currentCamMode === 'Zadní') {
          setOrbitAroundCar(6.8, 0.28, 0, 0.78, 5.5);
          targetFov = 62 + Math.min(8, player.speed * 0.08);
        } else if (currentCamMode === 'TV Helikoptéra') {
          setOrbitAroundCar(15.8, 0.72, -0.52, 0.55, 3.0);
          targetFov = 55;
        } else {
          setOrbitAroundCar(2.85, 0.38, 0, 0.68, 12.0);
          targetFov = 60 + Math.min(9, player.speed * 0.09);
        }

        const isDirectTrack =
          !cameraInitialized ||
          currentCamMode === 'Kokpit' ||
          currentCamMode === 'T-Cam' ||
          orb.isDragging;

        if (isDirectTrack) {
          smoothCamPos.copy(desiredPos);
          smoothLookAt.copy(desiredTarget);
          cameraInitialized = true;
        } else {
          const lerpFactor = Math.min(1, dt * 11);
          smoothCamPos.lerp(desiredPos, lerpFactor);
          smoothLookAt.lerp(desiredTarget, lerpFactor);
        }

        camera.position.copy(smoothCamPos);
        skyDome.position.copy(camera.position);
        camera.lookAt(smoothLookAt);

        if (Math.abs(camera.fov - targetFov) > 0.05) {
          camera.fov += (targetFov - camera.fov) * Math.min(1, dt * 8);
          camera.updateProjectionMatrix();
        }
      }

      renderer.render(scene, camera);
    };

    animId = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(animId);
      domElem.removeEventListener('mousedown', handleMouseDown);
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
      domElem.removeEventListener('wheel', handleWheel);
      domElem.removeEventListener('dblclick', handleDoubleClick);
      domElem.removeEventListener('contextmenu', handleContextMenu);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('resize', handleResize);

      disposeTextures(textures);
      skyDome.geometry.dispose();
      skyDome.material.map.dispose();
      skyDome.material.dispose();
      envRT.dispose();
      pmrem.dispose();
      renderer.dispose();

      if (renderer.domElement && renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [activeMapData]);

  return (
    <div
      ref={containerRef}
      style={{
        position: 'fixed',
        inset: 0,
        width: '100vw',
        height: '100vh',
        overflow: 'hidden',
        backgroundColor: '#0f172a',
        userSelect: 'none',
      }}
    />
  );
}