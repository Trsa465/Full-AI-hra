import React, { useEffect, useRef, useState, useCallback } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  OBJECT_CATEGORIES,
  OBJECT_CATALOG,
  BARRIER_TYPES,
  createObjectInstance,
  loadCustomGLBFromUrl,
  applyGhostHologram,
  getSegmentLength,
} from '../engine/objectLibrary';
import './TrackEditor.css';

export const MAPS_STORAGE_KEY = 'f1_gp_saved_maps_v1';

const DEFAULT_CIRCUIT_POINTS = [
  { x: 0, z: -75 },
  { x: 68, z: -72 },
  { x: 96, z: -22 },
  { x: 65, z: 38 },
  { x: 84, z: 86 },
  { x: 18, z: 105 },
  { x: -58, z: 88 },
  { x: -92, z: 24 },
  { x: -64, z: -45 },
];

const GROUND_THEMES = {
  grass: { label: 'Zelený okruh', ground: 0x3f6b32, sky: 0xbae6fd },
  desert: { label: 'Pouštní okruh', ground: 0xc29b61, sky: 0xfde68a },
  urban: { label: 'Městský okruh', ground: 0x475569, sky: 0xcbd5e1 },
};

function createCurbStripeTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#dc2626';
  ctx.fillRect(0, 0, 64, 64);
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 64, 64, 64);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildTrackGeometryGroup(points, trackWidth, curbTexture) {
  const group = new THREE.Group();
  if (!points || points.length === 0) return group;

  if (points.length === 1) {
    const marker = new THREE.Mesh(
      new THREE.CylinderGeometry(1.4, 1.4, 0.3, 20),
      new THREE.MeshStandardMaterial({ color: 0xe10600 })
    );
    marker.position.set(points[0].x, 0.15, points[0].z);
    group.add(marker);
    return group;
  }

  if (points.length === 2) {
    const p1 = new THREE.Vector3(points[0].x, 0.08, points[0].z);
    const p2 = new THREE.Vector3(points[1].x, 0.08, points[1].z);
    const dist = p1.distanceTo(p2);
    const mid = p1.clone().add(p2).multiplyScalar(0.5);
    const angle = Math.atan2(p2.z - p1.z, p2.x - p1.x);

    const strip = new THREE.Mesh(
      new THREE.BoxGeometry(dist, 0.06, trackWidth),
      new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.85 })
    );
    strip.position.copy(mid);
    strip.rotation.y = -angle;
    group.add(strip);
    return group;
  }

  const pts3D = points.map((p) => new THREE.Vector3(p.x, 0, p.z));
  const curve = new THREE.CatmullRomCurve3(pts3D, true, 'centripetal', 0.5);
  const totalLen = Math.max(40, curve.getLength());
  const segments = Math.min(480, Math.max(140, Math.round(totalLen / 2.2)));

  const buildRibbon = (halfW, yPos, uvRepeatLen) => {
    const positions = [];
    const normals = [];
    const uvs = [];
    const indices = [];

    for (let i = 0; i <= segments; i++) {
      const t = (i % segments) / segments;
      const pt = curve.getPointAt(t);
      const tangent = curve.getTangentAt(t).normalize();
      const right = new THREE.Vector3(-tangent.z, 0, tangent.x);

      const leftPt = pt.clone().addScaledVector(right, -halfW);
      const rightPt = pt.clone().addScaledVector(right, halfW);

      positions.push(leftPt.x, yPos, leftPt.z);
      positions.push(rightPt.x, yPos, rightPt.z);

      normals.push(0, 1, 0, 0, 1, 0);

      const vCoord = ((i / segments) * totalLen) / uvRepeatLen;
      uvs.push(0, vCoord, 1, vCoord);

      if (i < segments) {
        const a = i * 2;
        const b = a + 1;
        const c = a + 2;
        const d = a + 3;
        indices.push(a, b, c, b, d, c);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    return geo;
  };

  // Červeno-bílé obrubníky pod okrajovou hranou vozovky
  const curbGeo = buildRibbon(trackWidth * 0.5 + 1.15, 0.015, 4.5);
  const curbMat = new THREE.MeshStandardMaterial({
    map: curbTexture,
    roughness: 0.72,
  });
  const curbMesh = new THREE.Mesh(curbGeo, curbMat);
  curbMesh.receiveShadow = true;
  group.add(curbMesh);

  // Hlavní závodní asfalt
  const roadGeo = buildRibbon(trackWidth * 0.5, 0.03, 12.0);
  const roadMat = new THREE.MeshStandardMaterial({
    color: 0x262930,
    roughness: 0.84,
    metalness: 0.06,
  });
  const roadMesh = new THREE.Mesh(roadGeo, roadMat);
  roadMesh.receiveShadow = true;
  group.add(roadMesh);

  // Bílé vodicí čáry na okrajích asfaltu
  for (const side of [-1, 1]) {
    const lineGeo = buildRibbon(0.22, 0.038, 10.0);
    const posAttr = lineGeo.attributes.position;
    for (let i = 0; i <= segments; i++) {
      const t = (i % segments) / segments;
      const pt = curve.getPointAt(t);
      const tangent = curve.getTangentAt(t).normalize();
      const right = new THREE.Vector3(-tangent.z, 0, tangent.x);
      const offsetCenter = pt.clone().addScaledVector(right, side * (trackWidth * 0.5 - 0.35));

      const l = offsetCenter.clone().addScaledVector(right, -0.14);
      const r = offsetCenter.clone().addScaledVector(right, 0.14);
      posAttr.setXYZ(i * 2, l.x, 0.038, l.z);
      posAttr.setXYZ(i * 2 + 1, r.x, 0.038, r.z);
    }
    posAttr.needsUpdate = true;
    const lineMesh = new THREE.Mesh(
      lineGeo,
      new THREE.MeshBasicMaterial({ color: 0xf8fafc })
    );
    group.add(lineMesh);
  }

  // Startovní / cílová čára na bodu t = 0
  const startPt = curve.getPointAt(0);
  const startTan = curve.getTangentAt(0).normalize();
  const startAngle = Math.atan2(startTan.z, startTan.x);

  const finishLine = new THREE.Mesh(
    new THREE.PlaneGeometry(1.6, trackWidth - 0.6).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0xffffff })
  );
  finishLine.position.set(startPt.x, 0.045, startPt.z);
  finishLine.rotation.y = -startAngle;
  group.add(finishLine);

  return group;
}

function buildBarrierSegmentsGroup(points, barrierTypeId) {
  const group = new THREE.Group();
  if (!points || points.length < 2) return group;

  const segLen = getSegmentLength(barrierTypeId);

  for (let i = 0; i < points.length - 1; i++) {
    const p1 = points[i];
    const p2 = points[i + 1];
    const dx = p2.x - p1.x;
    const dz = p2.z - p1.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 0.4) continue;

    const count = Math.max(1, Math.round(dist / segLen));
    const actualLen = dist / count;
    const scaleX = actualLen / segLen;
    const rotY = -Math.atan2(dz, dx);

    for (let s = 0; s < count; s++) {
      const frac = (s + 0.5) / count;
      const mx = p1.x + dx * frac;
      const mz = p1.z + dz * frac;

      const mesh = createObjectInstance(barrierTypeId);
      mesh.position.set(mx, 0, mz);
      mesh.rotation.y = rotY;
      mesh.scale.set(scaleX, 1, 1);
      group.add(mesh);
    }
  }

  return group;
}

export default function TrackEditor({
  savedMaps = [],
  onSaveMap,
  onDeleteMap,
  onBackToMenu,
  onTestMap,
}) {
  const containerRef = useRef(null);
  const fileInputRef = useRef(null);
  const jsonImportRef = useRef(null);

  // Nástroje editoru: 'track' | 'barrier_line' | 'place' | 'delete'
  const [activeTool, setActiveTool] = useState('place');
  const [selectedCategory, setSelectedCategory] = useState('Vše');
  const [selectedObjectId, setSelectedObjectId] = useState('f1_guardrail');
  const [selectedBarrierType, setSelectedBarrierType] = useState('f1_guardrail');

  const [placementRotation, setPlacementRotation] = useState(0);
  const [placementScale, setPlacementScale] = useState(1.0);
  const [customModelBlob, setCustomModelBlob] = useState(null);

  // Data mapy
  const [mapName, setMapName] = useState('Můj F1 okruh');
  const [groundTheme, setGroundTheme] = useState('grass');
  const [trackWidth, setTrackWidth] = useState(14);
  const [trackPoints, setTrackPoints] = useState(DEFAULT_CIRCUIT_POINTS);
  const [barrierRuns, setBarrierRuns] = useState([]); // [{ id, type, points: [{x, z}] }]
  const [activeBarrierPoints, setActiveBarrierPoints] = useState([]);
  const [placedObjects, setPlacedObjects] = useState([]); // [{ id, type, x, z, rotationY, scale }]

  const [showLoadModal, setShowLoadModal] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');

  const showToast = useCallback((msg) => {
    setStatusMessage(msg);
    setTimeout(() => {
      setStatusMessage((prev) => (prev === msg ? '' : prev));
    }, 3200);
  }, []);

  // Reference pro 3D scénu
  const sceneRef = useRef(null);
  const groundMeshRef = useRef(null);
  const trackGroupRef = useRef(null);
  const handlesGroupRef = useRef(null);
  const barriersGroupRef = useRef(null);
  const activeBarrierGroupRef = useRef(null);
  const objectsGroupRef = useRef(null);
  const ghostGroupRef = useRef(null);
  const deleteRingRef = useRef(null);

  const stateRef = useRef({
    activeTool,
    selectedObjectId,
    selectedBarrierType,
    placementRotation,
    placementScale,
    customModelBlob,
    trackPoints,
    activeBarrierPoints,
    placedObjects,
  });

  useEffect(() => {
    stateRef.current = {
      activeTool,
      selectedObjectId,
      selectedBarrierType,
      placementRotation,
      placementScale,
      customModelBlob,
      trackPoints,
      activeBarrierPoints,
      placedObjects,
    };
  }, [
    activeTool,
    selectedObjectId,
    selectedBarrierType,
    placementRotation,
    placementScale,
    customModelBlob,
    trackPoints,
    activeBarrierPoints,
    placedObjects,
  ]);

  // Aktualizace povrchu země a oblohy při změně prostředí
  useEffect(() => {
    const theme = GROUND_THEMES[groundTheme] || GROUND_THEMES.grass;
    if (sceneRef.current) {
      sceneRef.current.background = new THREE.Color(theme.sky);
      sceneRef.current.fog = new THREE.FogExp2(theme.sky, 0.0012);
    }
    if (groundMeshRef.current) {
      groundMeshRef.current.material.color.setHex(theme.ground);
    }
  }, [groundTheme]);

  // Překreslení 3D asfaltové trati a kontrolních bodů
  useEffect(() => {
    const trackHolder = trackGroupRef.current;
    const handlesHolder = handlesGroupRef.current;
    if (!trackHolder || !handlesHolder) return;

    while (trackHolder.children.length > 0) {
      trackHolder.remove(trackHolder.children[0]);
    }
    while (handlesHolder.children.length > 0) {
      handlesHolder.remove(handlesHolder.children[0]);
    }

    const curbTex = createCurbStripeTexture();
    const builtTrack = buildTrackGeometryGroup(trackPoints, trackWidth, curbTex);
    trackHolder.add(builtTrack);

    if (activeTool === 'track') {
      trackPoints.forEach((pt, idx) => {
        const sphere = new THREE.Mesh(
          new THREE.SphereGeometry(1.15, 16, 12),
          new THREE.MeshBasicMaterial({ color: idx === 0 ? 0x22c55e : 0x38bdf8 })
        );
        sphere.position.set(pt.x, 0.85, pt.z);
        sphere.userData = { pointIndex: idx };
        handlesHolder.add(sphere);
      });
    }
  }, [trackPoints, trackWidth, activeTool]);

  // Překreslení uložených i právě kreslených svodidel
  useEffect(() => {
    const bHolder = barriersGroupRef.current;
    const activeHolder = activeBarrierGroupRef.current;
    if (!bHolder || !activeHolder) return;

    while (bHolder.children.length > 0) {
      bHolder.remove(bHolder.children[0]);
    }
    for (const run of barrierRuns) {
      bHolder.add(buildBarrierSegmentsGroup(run.points, run.type));
    }

    while (activeHolder.children.length > 0) {
      activeHolder.remove(activeHolder.children[0]);
    }
    if (activeBarrierPoints.length > 0) {
      activeHolder.add(buildBarrierSegmentsGroup(activeBarrierPoints, selectedBarrierType));
      for (const pt of activeBarrierPoints) {
        const dot = new THREE.Mesh(
          new THREE.CylinderGeometry(0.45, 0.45, 0.4, 12),
          new THREE.MeshBasicMaterial({ color: 0xfacc15 })
        );
        dot.position.set(pt.x, 0.2, pt.z);
        activeHolder.add(dot);
      }
    }
  }, [barrierRuns, activeBarrierPoints, selectedBarrierType]);

  // Překreslení všech rozmístěných 3D objektů
  useEffect(() => {
    const objHolder = objectsGroupRef.current;
    if (!objHolder) return;

    while (objHolder.children.length > 0) {
      objHolder.remove(objHolder.children[0]);
    }

    for (const item of placedObjects) {
      if (item.type === 'custom_glb' && item.customUrl) {
        loadCustomGLBFromUrl(item.customUrl)
          .then((mesh) => {
            mesh.position.set(item.x, 0, item.z);
            mesh.rotation.y = item.rotationY || 0;
            mesh.scale.setScalar(item.scale || 1);
            objHolder.add(mesh);
          })
          .catch(() => {});
      } else {
        const mesh = createObjectInstance(item.type);
        mesh.position.set(item.x, 0, item.z);
        mesh.rotation.y = item.rotationY || 0;
        mesh.scale.setScalar(item.scale || 1);
        objHolder.add(mesh);
      }
    }
  }, [placedObjects]);

  // Aktualizace 3D hologramu pod myší
  useEffect(() => {
    const ghost = ghostGroupRef.current;
    if (!ghost) return;

    while (ghost.children.length > 0) {
      ghost.remove(ghost.children[0]);
    }

    if (activeTool !== 'place') {
      ghost.visible = false;
      return;
    }

    let cancelled = false;
    if (selectedObjectId === 'custom_glb' && customModelBlob?.url) {
      loadCustomGLBFromUrl(customModelBlob.url)
        .then((model) => {
          if (cancelled || !ghostGroupRef.current) return;
          applyGhostHologram(model);
          ghostGroupRef.current.add(model);
          ghostGroupRef.current.visible = true;
        })
        .catch(() => {});
    } else {
      const preview = createObjectInstance(selectedObjectId);
      applyGhostHologram(preview);
      ghost.add(preview);
      ghost.visible = true;
    }

    return () => {
      cancelled = true;
    };
  }, [activeTool, selectedObjectId, customModelBlob]);

  // Inicializace Three.js scény pro editor
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;

    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(GROUND_THEMES.grass.sky);
    scene.fog = new THREE.FogExp2(GROUND_THEMES.grass.sky, 0.0012);
    sceneRef.current = scene;

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envRT.texture;

    const camera = new THREE.PerspectiveCamera(55, width / height, 0.5, 1600);

    scene.add(new THREE.HemisphereLight(0xdbeafe, 0x64748b, 1.1));
    const sun = new THREE.DirectionalLight(0xfff8eb, 2.2);
    sun.position.set(95, 130, 75);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.left = -160;
    sun.shadow.camera.right = 160;
    sun.shadow.camera.top = 160;
    sun.shadow.camera.bottom = -160;
    sun.shadow.camera.far = 420;
    scene.add(sun);

    // Povrch terénu + stavební mřížka
    const groundMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(1400, 1400).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: GROUND_THEMES.grass.ground, roughness: 0.92 })
    );
    groundMesh.receiveShadow = true;
    scene.add(groundMesh);
    groundMeshRef.current = groundMesh;

    const gridHelper = new THREE.GridHelper(400, 80, 0x1e293b, 0x334155);
    gridHelper.position.y = 0.01;
    gridHelper.material.transparent = true;
    gridHelper.material.opacity = 0.24;
    scene.add(gridHelper);

    const trackGroup = new THREE.Group();
    const handlesGroup = new THREE.Group();
    const barriersGroup = new THREE.Group();
    const activeBarrierGroup = new THREE.Group();
    const objectsGroup = new THREE.Group();
    const ghostGroup = new THREE.Group();
    ghostGroup.visible = false;

    scene.add(
      trackGroup,
      handlesGroup,
      barriersGroup,
      activeBarrierGroup,
      objectsGroup,
      ghostGroup
    );

    trackGroupRef.current = trackGroup;
    handlesGroupRef.current = handlesGroup;
    barriersGroupRef.current = barriersGroup;
    activeBarrierGroupRef.current = activeBarrierGroup;
    objectsGroupRef.current = objectsGroup;
    ghostGroupRef.current = ghostGroup;

    const deleteRing = new THREE.Mesh(
      new THREE.RingGeometry(1.5, 2.0, 32).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0xef4444, side: THREE.DoubleSide })
    );
    deleteRing.position.y = 0.09;
    deleteRing.visible = false;
    scene.add(deleteRing);
    deleteRingRef.current = deleteRing;

    // Ovládání kamery editoru (pravé tlačítko = otáčení, WASD = posun, kolečko = zoom)
    const camState = {
      target: new THREE.Vector3(0, 0, 10),
      yaw: 0.35,
      pitch: 0.78,
      zoom: 120,
      isOrbiting: false,
      lastX: 0,
      lastY: 0,
      draggedPointIndex: null,
    };

    const raycaster = new THREE.Raycaster();
    const pointerNDC = new THREE.Vector2();
    const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    const rayHit = new THREE.Vector3();
    let hoveredObjectId = null;

    const getGroundPoint = (clientX, clientY) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointerNDC.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      pointerNDC.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointerNDC, camera);
      const hit = raycaster.ray.intersectPlane(groundPlane, rayHit);
      return hit ? rayHit.clone() : null;
    };

    const handleMouseDown = (e) => {
      if (e.button === 2 || e.button === 1) {
        camState.isOrbiting = true;
        camState.lastX = e.clientX;
        camState.lastY = e.clientY;
        return;
      }

      if (e.button !== 0) return;

      const { activeTool: tool } = stateRef.current;

      // V režimu kreslení trati zkontrolujeme, zda hráč nechytil existující kontrolní bod
      if (tool === 'track' && handlesGroup.children.length > 0) {
        const rect = renderer.domElement.getBoundingClientRect();
        pointerNDC.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        pointerNDC.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
        raycaster.setFromCamera(pointerNDC, camera);
        const hits = raycaster.intersectObjects(handlesGroup.children, false);
        if (hits.length > 0) {
          camState.draggedPointIndex = hits[0].object.userData.pointIndex;
          return;
        }
      }

      const pt = getGroundPoint(e.clientX, e.clientY);
      if (!pt) return;

      if (tool === 'track') {
        setTrackPoints((prev) => [
          ...prev,
          { x: Number(pt.x.toFixed(1)), z: Number(pt.z.toFixed(1)) },
        ]);
      } else if (tool === 'barrier_line') {
        setActiveBarrierPoints((prev) => [
          ...prev,
          { x: Number(pt.x.toFixed(1)), z: Number(pt.z.toFixed(1)) },
        ]);
      } else if (tool === 'place') {
        const {
          selectedObjectId: objId,
          placementRotation: rotY,
          placementScale: scl,
          customModelBlob: blobInfo,
        } = stateRef.current;

        setPlacedObjects((prev) => [
          ...prev,
          {
            id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            type: objId,
            customUrl: objId === 'custom_glb' ? blobInfo?.url : undefined,
            x: Number(pt.x.toFixed(2)),
            z: Number(pt.z.toFixed(2)),
            rotationY: Number(rotY.toFixed(3)),
            scale: Number(scl.toFixed(2)),
          },
        ]);
      } else if (tool === 'delete' && hoveredObjectId) {
        const toDelete = hoveredObjectId;
        hoveredObjectId = null;
        deleteRing.visible = false;
        setPlacedObjects((prev) => prev.filter((item) => item.id !== toDelete));
      }
    };

    const handleMouseMove = (e) => {
      if (camState.isOrbiting) {
        const dx = e.clientX - camState.lastX;
        const dy = e.clientY - camState.lastY;
        camState.lastX = e.clientX;
        camState.lastY = e.clientY;
        camState.yaw -= dx * 0.0065;
        camState.pitch = Math.max(0.18, Math.min(1.48, camState.pitch + dy * 0.006));
        return;
      }

      const pt = getGroundPoint(e.clientX, e.clientY);
      if (!pt) return;

      if (camState.draggedPointIndex !== null) {
        const idx = camState.draggedPointIndex;
        setTrackPoints((prev) =>
          prev.map((item, i) =>
            i === idx ? { x: Number(pt.x.toFixed(1)), z: Number(pt.z.toFixed(1)) } : item
          )
        );
        return;
      }

      const {
        activeTool: tool,
        placementRotation: rotY,
        placementScale: scl,
        placedObjects: currentObjs,
      } = stateRef.current;

      if (tool === 'place') {
        ghostGroup.position.set(pt.x, 0.02, pt.z);
        ghostGroup.rotation.y = rotY;
        ghostGroup.scale.setScalar(scl);
        deleteRing.visible = false;
      } else if (tool === 'delete') {
        ghostGroup.visible = false;
        let nearest = null;
        let minDist = 5.0;
        for (const obj of currentObjs) {
          const d = Math.hypot(obj.x - pt.x, obj.z - pt.z);
          if (d < minDist) {
            minDist = d;
            nearest = obj;
          }
        }
        if (nearest) {
          hoveredObjectId = nearest.id;
          deleteRing.position.set(nearest.x, 0.1, nearest.z);
          deleteRing.visible = true;
        } else {
          hoveredObjectId = null;
          deleteRing.visible = false;
        }
      } else {
        deleteRing.visible = false;
      }
    };

    const handleMouseUp = () => {
      camState.isOrbiting = false;
      camState.draggedPointIndex = null;
    };

    const handleWheel = (e) => {
      e.preventDefault();
      camState.zoom = Math.max(18, Math.min(340, camState.zoom + e.deltaY * 0.08));
    };

    const handleContextMenu = (e) => e.preventDefault();

    const keys = {};
    const handleKeyDown = (e) => {
      if (e.target.tagName === 'INPUT') return;
      if (!keys[e.code]) {
        if (e.code === 'KeyQ') {
          setPlacementRotation((prev) => prev - Math.PI / 12);
        } else if (e.code === 'KeyE') {
          setPlacementRotation((prev) => prev + Math.PI / 12);
        } else if (e.code === 'Enter' || e.code === 'Escape') {
          setActiveBarrierPoints((prev) => {
            if (prev.length >= 2) {
              setBarrierRuns((runs) => [
                ...runs,
                {
                  id: `${Date.now()}`,
                  type: stateRef.current.selectedBarrierType,
                  points: prev,
                },
              ]);
            }
            return [];
          });
        }
      }
      keys[e.code] = true;
    };

    const handleKeyUp = (e) => {
      keys[e.code] = false;
    };

    const handleResize = () => {
      if (!container) return;
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || window.innerHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };

    const dom = renderer.domElement;
    dom.addEventListener('mousedown', handleMouseDown);
    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    dom.addEventListener('wheel', handleWheel, { passive: false });
    dom.addEventListener('contextmenu', handleContextMenu);
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('resize', handleResize);

    let animId = 0;
    let lastTime = performance.now();

    const animate = (now) => {
      animId = requestAnimationFrame(animate);
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      const forward = (keys['KeyW'] || keys['ArrowUp'] ? 1 : 0) - (keys['KeyS'] || keys['ArrowDown'] ? 1 : 0);
      const strafe = (keys['KeyD'] || keys['ArrowRight'] ? 1 : 0) - (keys['KeyA'] || keys['ArrowLeft'] ? 1 : 0);

      if (forward !== 0 || strafe !== 0) {
        const panSpeed = camState.zoom * 0.95 * dt;
        const fwdX = -Math.sin(camState.yaw);
        const fwdZ = -Math.cos(camState.yaw);
        const rightX = Math.cos(camState.yaw);
        const rightZ = -Math.sin(camState.yaw);
        camState.target.x += (fwdX * forward + rightX * strafe) * panSpeed;
        camState.target.z += (fwdZ * forward + rightZ * strafe) * panSpeed;
      }

      const { placementRotation: rot, placementScale: scl } = stateRef.current;
      if (ghostGroup.visible) {
        ghostGroup.rotation.y = rot;
        ghostGroup.scale.setScalar(scl);
      }

      const dist = camState.zoom;
      const elev = camState.pitch;
      camera.position.set(
        camState.target.x + Math.sin(camState.yaw) * Math.cos(elev) * dist,
        Math.max(3, Math.sin(elev) * dist),
        camState.target.z + Math.cos(camState.yaw) * Math.cos(elev) * dist
      );
      camera.lookAt(camState.target);

      renderer.render(scene, camera);
    };

    animId = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(animId);
      dom.removeEventListener('mousedown', handleMouseDown);
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
      dom.removeEventListener('wheel', handleWheel);
      dom.removeEventListener('contextmenu', handleContextMenu);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('resize', handleResize);
      envRT.dispose();
      pmrem.dispose();
      renderer.dispose();
      if (dom.parentNode === container) {
        container.removeChild(dom);
      }
    };
  }, []);

  // Dokončení kreslené řady svodidel
  const handleFinishBarrierLine = () => {
    if (activeBarrierPoints.length >= 2) {
      setBarrierRuns((prev) => [
        ...prev,
        {
          id: `${Date.now()}`,
          type: selectedBarrierType,
          points: activeBarrierPoints,
        },
      ]);
      showToast('Řada svodidel byla přidána na mapu.');
    }
    setActiveBarrierPoints([]);
  };

  // Automatické vygenerování svodidel podél celého nakresleného okruhu
  const handleAutoGuardrailsAlongTrack = () => {
    if (trackPoints.length < 3) {
      showToast('Nejprve nakresli uzavřenou trať alespoň ze 3 bodů.');
      return;
    }

    const pts3D = trackPoints.map((p) => new THREE.Vector3(p.x, 0, p.z));
    const curve = new THREE.CatmullRomCurve3(pts3D, true, 'centripetal', 0.5);
    const segLen = getSegmentLength(selectedBarrierType);
    const steps = Math.max(24, Math.round(curve.getLength() / segLen));
    const offsetDist = trackWidth * 0.5 + 3.2;

    const leftLine = [];
    const rightLine = [];

    for (let i = 0; i <= steps; i++) {
      const t = (i % steps) / steps;
      const pt = curve.getPointAt(t);
      const tan = curve.getTangentAt(t).normalize();
      const right = new THREE.Vector3(-tan.z, 0, tan.x);

      const lp = pt.clone().addScaledVector(right, -offsetDist);
      const rp = pt.clone().addScaledVector(right, offsetDist);

      leftLine.push({ x: Number(lp.x.toFixed(2)), z: Number(lp.z.toFixed(2)) });
      rightLine.push({ x: Number(rp.x.toFixed(2)), z: Number(rp.z.toFixed(2)) });
    }

    setBarrierRuns((prev) => [
      ...prev,
      { id: `${Date.now()}_L`, type: selectedBarrierType, points: leftLine },
      { id: `${Date.now()}_R`, type: selectedBarrierType, points: rightLine.reverse() },
    ]);
    showToast('Svodidla byla automaticky rozmístěna podél obou stran trati.');
  };

  // Automatické vygenerování stromů v okolí trati (mimo vozovku a únikové zóny)
  const handleGenerateEnvironmentTrees = () => {
    const newTrees = [];
    const curve =
      trackPoints.length >= 3
        ? new THREE.CatmullRomCurve3(
            trackPoints.map((p) => new THREE.Vector3(p.x, 0, p.z)),
            true,
            'centripetal',
            0.5
          )
        : null;

    const samples = curve ? curve.getPoints(120) : [];
    const safeClearance = trackWidth * 0.5 + 10.5;

    for (let attempt = 0; attempt < 180 && newTrees.length < 48; attempt++) {
      const rx = (Math.random() - 0.5) * 280;
      const rz = (Math.random() - 0.5) * 280;

      const tooCloseToRoad = samples.some(
        (sp) => Math.hypot(sp.x - rx, sp.z - rz) < safeClearance
      );
      if (tooCloseToRoad) continue;

      newTrees.push({
        id: `env_${Date.now()}_${attempt}`,
        type: Math.random() > 0.45 ? 'oak_tree' : 'pine_tree',
        x: Number(rx.toFixed(2)),
        z: Number(rz.toFixed(2)),
        rotationY: Number((Math.random() * Math.PI * 2).toFixed(2)),
        scale: Number((0.85 + Math.random() * 0.55).toFixed(2)),
      });
    }

    setPlacedObjects((prev) => [...prev, ...newTrees]);
    showToast(`Přidáno ${newTrees.length} stromů do okolí trati.`);
  };

  // Sestavení datového balíčku mapy
  const buildCurrentMapPayload = () => ({
    id: `map_${Date.now()}`,
    name: mapName.trim() || 'Vlastní F1 trať',
    updatedAt: new Date().toISOString(),
    groundTheme,
    trackWidth,
    trackPoints,
    barrierRuns,
    placedObjects: placedObjects.map(({ id, type, x, z, rotationY, scale }) => ({
      id,
      type,
      x,
      z,
      rotationY,
      scale,
    })),
  });

  // Uložení mapy do prohlížeče (localStorage)
  const handleSaveMap = () => {
    const payload = buildCurrentMapPayload();
    onSaveMap(payload);
    showToast(`Mapa „${payload.name}“ byla úspěšně uložena.`);
  };

  // Export mapy do JSON souboru
  const handleExportJSON = () => {
    const payload = buildCurrentMapPayload();
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${payload.name.toLowerCase().replace(/\s+/g, '-')}.json`;
    link.click();
    URL.revokeObjectURL(url);
    showToast('Mapa byla stažena jako soubor .JSON.');
  };

  // Import mapy ze souboru JSON
  const handleImportJSON = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const data = JSON.parse(String(reader.result));
        if (data.name) setMapName(data.name);
        if (data.groundTheme) setGroundTheme(data.groundTheme);
        if (data.trackWidth) setTrackWidth(data.trackWidth);
        if (Array.isArray(data.trackPoints)) setTrackPoints(data.trackPoints);
        if (Array.isArray(data.barrierRuns)) setBarrierRuns(data.barrierRuns);
        if (Array.isArray(data.placedObjects)) setPlacedObjects(data.placedObjects);
        showToast(`Mapa „${data.name || file.name}“ byla načtena.`);
      } catch {
        showToast('Neplatný formát souboru mapy.');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleLoadSavedMap = (mapObj) => {
    setMapName(mapObj.name || 'Načtená mapa');
    setGroundTheme(mapObj.groundTheme || 'grass');
    setTrackWidth(mapObj.trackWidth || 14);
    setTrackPoints(mapObj.trackPoints || []);
    setBarrierRuns(mapObj.barrierRuns || []);
    setPlacedObjects(mapObj.placedObjects || []);
    setShowLoadModal(false);
    showToast(`Načtena uložená mapa „${mapObj.name}“.`);
  };

  const handleDeleteSavedMap = (id) => {
    onDeleteMap(id);
  };

  const handleCustomGLBUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const url = URL.createObjectURL(file);
    setCustomModelBlob({ name: file.name, url });
    setSelectedObjectId('custom_glb');
    setActiveTool('place');
    e.target.value = '';
  };

  const filteredCatalog =
    selectedCategory === 'Vše'
      ? OBJECT_CATALOG
      : OBJECT_CATALOG.filter((item) => item.category === selectedCategory);

  const rotationDegrees = Math.round(((placementRotation * 180) / Math.PI) % 360);

  return (
    <div className="editor-root">
      {/* 3D plátno editoru */}
      <div ref={containerRef} className="editor-canvas-host" />

      {/* Horní lišta s názvem mapy, režimy a ukládáním */}
      <header className="editor-topbar">
        <div className="editor-topbar-left">
          <button type="button" className="ed-btn secondary" onClick={onBackToMenu}>
            ← Menu
          </button>
          <input
            type="text"
            className="ed-map-name-input"
            value={mapName}
            onChange={(e) => setMapName(e.target.value)}
            placeholder="Název mapy..."
          />
        </div>

        {/* Přepínač hlavních režimů editoru */}
        <div className="editor-mode-tabs">
          <button
            type="button"
            className={`ed-mode-btn ${activeTool === 'track' ? 'active' : ''}`}
            onClick={() => setActiveTool('track')}
          >
            1. Kreslit trať
          </button>
          <button
            type="button"
            className={`ed-mode-btn ${activeTool === 'barrier_line' ? 'active' : ''}`}
            onClick={() => setActiveTool('barrier_line')}
          >
            2. Svodidla & Zábrany
          </button>
          <button
            type="button"
            className={`ed-mode-btn ${activeTool === 'place' ? 'active' : ''}`}
            onClick={() => setActiveTool('place')}
          >
            3. Pokládat 3D objekty
          </button>
          <button
            type="button"
            className={`ed-mode-btn danger ${activeTool === 'delete' ? 'active' : ''}`}
            onClick={() => setActiveTool('delete')}
          >
            Smazat objekt
          </button>
        </div>

        {/* Tlačítka pro uložení, načtení a otestování mapy */}
        <div className="editor-topbar-right">
          <button type="button" className="ed-btn primary" onClick={handleSaveMap}>
            Uložit mapu
          </button>
          <button
            type="button"
            className="ed-btn secondary"
            onClick={() => setShowLoadModal(true)}
          >
            Načíst ({savedMaps.length})
          </button>
          <button type="button" className="ed-btn secondary" onClick={handleExportJSON}>
            Export .JSON
          </button>
          <button
            type="button"
            className="ed-btn secondary"
            onClick={() => jsonImportRef.current?.click()}
          >
            Import
          </button>
          {onTestMap && (
            <button
              type="button"
              className="ed-btn accent"
              onClick={() => onTestMap(buildCurrentMapPayload())}
            >
              Otestovat trať →
            </button>
          )}
          <input
            ref={jsonImportRef}
            type="file"
            accept=".json"
            style={{ display: 'none' }}
            onChange={handleImportJSON}
          />
        </div>
      </header>

      {/* Levý kontextový panel podle zvoleného nástroje (Trať / Svodidla / Okolí) */}
      <aside className="editor-left-panel">
        <div className="ed-section">
          <div className="ed-section-title">OKOLÍ TRATI A TERÉN</div>
          <div className="ed-theme-row">
            {Object.entries(GROUND_THEMES).map(([key, info]) => (
              <button
                key={key}
                type="button"
                className={`ed-chip ${groundTheme === key ? 'active' : ''}`}
                onClick={() => setGroundTheme(key)}
              >
                {info.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            className="ed-action-full"
            onClick={handleGenerateEnvironmentTrees}
          >
            + Vygenerovat les kolem trati
          </button>
        </div>

        <div className="ed-section">
          <div className="ed-section-title">NASTAVENÍ VOZOVKY ({trackPoints.length} bodů)</div>
          <label className="ed-slider">
            <span>
              Šířka asfaltu: <strong>{trackWidth} m</strong>
            </span>
            <input
              type="range"
              min="10"
              max="22"
              step="1"
              value={trackWidth}
              onChange={(e) => setTrackWidth(Number(e.target.value))}
            />
          </label>
          <div className="ed-btn-row">
            <button
              type="button"
              className="ed-btn small"
              onClick={() => setTrackPoints((prev) => prev.slice(0, -1))}
              disabled={trackPoints.length === 0}
            >
              Odebrat bod
            </button>
            <button
              type="button"
              className="ed-btn small warn"
              onClick={() => setTrackPoints([])}
            >
              Vymazat trať
            </button>
          </div>
        </div>

        <div className="ed-section">
          <div className="ed-section-title">ZÁBRANY A SVODIDLA</div>
          <div className="ed-barrier-select">
            {BARRIER_TYPES.map((b) => (
              <button
                key={b.id}
                type="button"
                className={`ed-chip ${selectedBarrierType === b.id ? 'active' : ''}`}
                onClick={() => {
                  setSelectedBarrierType(b.id);
                  setActiveTool('barrier_line');
                }}
              >
                {b.name}
              </button>
            ))}
          </div>

          <button
            type="button"
            className="ed-action-full highlight"
            onClick={handleAutoGuardrailsAlongTrack}
          >
            Oplotit celou trať svodidly
          </button>

          {activeBarrierPoints.length > 0 && (
            <button
              type="button"
              className="ed-action-full"
              onClick={handleFinishBarrierLine}
            >
              Ukončit kreslenou řadu ({activeBarrierPoints.length} bodů) [Enter]
            </button>
          )}

          {barrierRuns.length > 0 && (
            <div className="ed-btn-row">
              <button
                type="button"
                className="ed-btn small"
                onClick={() => setBarrierRuns((prev) => prev.slice(0, -1))}
              >
                Zpět řadu
              </button>
              <button
                type="button"
                className="ed-btn small warn"
                onClick={() => setBarrierRuns([])}
              >
                Smazat svodidla
              </button>
            </div>
          )}
        </div>
      </aside>

      {/* PRAVÝ PANEL: KNIHOVNA 3D MODELŮ */}
      <aside className="editor-right-library">
        <div className="ed-lib-header">
          <div>
            <div className="ed-lib-title">KNIHOVNA 3D MODELŮ</div>
            <div className="ed-lib-sub">
              Složka: <code>public/models/objects/</code> • Položeno: {placedObjects.length}
            </div>
          </div>
        </div>

        {/* Filtry kategorií */}
        <div className="ed-cat-tabs">
          {OBJECT_CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              className={`ed-cat-pill ${selectedCategory === cat ? 'active' : ''}`}
              onClick={() => setSelectedCategory(cat)}
            >
              {cat}
            </button>
          ))}
        </div>

        {/* Seznam modelů k pokládání */}
        <div className="ed-model-list">
          {filteredCatalog.map((item) => {
            const isSelected = activeTool === 'place' && selectedObjectId === item.id;
            return (
              <button
                key={item.id}
                type="button"
                className={`ed-model-card ${isSelected ? 'selected' : ''}`}
                onClick={() => {
                  setSelectedObjectId(item.id);
                  setActiveTool('place');
                }}
              >
                <span className="ed-model-badge">{item.badge}</span>
                <div className="ed-model-meta">
                  <div className="ed-model-name">{item.name}</div>
                  <div className="ed-model-file">{item.file}</div>
                </div>
              </button>
            );
          })}

          {customModelBlob && (
            <button
              type="button"
              className={`ed-model-card ${
                activeTool === 'place' && selectedObjectId === 'custom_glb' ? 'selected' : ''
              }`}
              onClick={() => {
                setSelectedObjectId('custom_glb');
                setActiveTool('place');
              }}
            >
              <span className="ed-model-badge custom">GLB</span>
              <div className="ed-model-meta">
                <div className="ed-model-name">{customModelBlob.name}</div>
                <div className="ed-model-file">Vlastní model z disku</div>
              </div>
            </button>
          )}
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept=".glb,.gltf"
          style={{ display: 'none' }}
          onChange={handleCustomGLBUpload}
        />
        <button
          type="button"
          className="ed-upload-btn"
          onClick={() => fileInputRef.current?.click()}
        >
          + Přidat vlastní .GLB do knihovny
        </button>

        {/* Natočení a velikost pokládaného objektu */}
        <div className="ed-transform-box">
          <label className="ed-slider">
            <span>
              Otočení: <strong>{rotationDegrees}°</strong> (klávesy Q / E)
            </span>
            <input
              type="range"
              min="0"
              max="360"
              step="15"
              value={rotationDegrees < 0 ? rotationDegrees + 360 : rotationDegrees}
              onChange={(e) => setPlacementRotation((Number(e.target.value) * Math.PI) / 180)}
            />
          </label>

          <label className="ed-slider">
            <span>
              Měřítko: <strong>{placementScale.toFixed(1)}×</strong>
            </span>
            <input
              type="range"
              min="0.5"
              max="2.5"
              step="0.1"
              value={placementScale}
              onChange={(e) => setPlacementScale(Number(e.target.value))}
            />
          </label>

          <div className="ed-btn-row">
            <button
              type="button"
              className="ed-btn small"
              onClick={() => setPlacedObjects((prev) => prev.slice(0, -1))}
              disabled={placedObjects.length === 0}
            >
              Zpět objekt
            </button>
            <button
              type="button"
              className="ed-btn small warn"
              onClick={() => setPlacedObjects([])}
              disabled={placedObjects.length === 0}
            >
              Smazat objekty
            </button>
          </div>
        </div>
      </aside>

      {/* Spodní nápověda ovládání */}
      <div className="editor-bottom-bar">
        <span>
          <strong>Levé tlačítko myši:</strong>{' '}
          {activeTool === 'track'
            ? 'Přidat bod trati (tažením posuneš existující zatáčku)'
            : activeTool === 'barrier_line'
            ? 'Klikat body řady svodidel (Enter = dokončit)'
            : activeTool === 'delete'
            ? 'Kliknout na objekt pro smazání'
            : 'Položit vybraný 3D model na mapu'}
        </span>
        <span>
          <strong>Pravé tlačítko:</strong> Otáčet kameru • <strong>WASD:</strong> Pohyb po mapě •{' '}
          <strong>Kolečko:</strong> Zoom
        </span>
      </div>

      {/* Notifikace o uložení */}
      {statusMessage && <div className="editor-toast">{statusMessage}</div>}

      {/* Modální okno uložených map */}
      {showLoadModal && (
        <div className="editor-modal-backdrop" onClick={() => setShowLoadModal(false)}>
          <div className="editor-modal" onClick={(e) => e.stopPropagation()}>
            <div className="ed-modal-header">
              <h3>ULOŽENÉ MAPY ({savedMaps.length})</h3>
              <button
                type="button"
                className="ed-btn small"
                onClick={() => setShowLoadModal(false)}
              >
                Zavřít
              </button>
            </div>

            {savedMaps.length === 0 ? (
              <p className="ed-empty-msg">
                Zatím nemáš uloženou žádnou mapu. Klikni na „Uložit mapu“ v horní liště.
              </p>
            ) : (
              <div className="ed-saved-list">
                {savedMaps.map((m) => (
                  <div key={m.id} className="ed-saved-row">
                    <div>
                      <div className="ed-saved-name">{m.name}</div>
                      <div className="ed-saved-meta">
                        Bodů trati: {m.trackPoints?.length || 0} • Objektů:{' '}
                        {m.placedObjects?.length || 0}
                      </div>
                    </div>
                    <div className="ed-saved-actions">
                      <button
                        type="button"
                        className="ed-btn primary small"
                        onClick={() => handleLoadSavedMap(m)}
                      >
                        Načíst
                      </button>
                      <button
                        type="button"
                        className="ed-btn small warn"
                        onClick={() => handleDeleteSavedMap(m.id)}
                      >
                        Smazat
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}