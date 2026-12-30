import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

const srcObjectModules = import.meta.glob('../models/objects/*.{glb,gltf}', {
  eager: true,
  import: 'default',
});

export const OBJECT_CATEGORIES = [
  'Vše',
  'Zábrany & Svodidla',
  'Trať & Komisaři',
  'Stavby & Tribuny',
  'Okolí trati',
];

export const OBJECT_CATALOG = [
  {
    id: 'f1_guardrail',
    name: 'FIA Svodidlo s pletivem',
    file: 'f1_guardrail.glb',
    category: 'Zábrany & Svodidla',
    badge: 'FIA',
    segmentLength: 4.0,
    isBarrier: true,
  },
  {
    id: 'concrete_barrier',
    name: 'Betonové svodidlo',
    file: 'concrete_barrier.glb',
    category: 'Zábrany & Svodidla',
    badge: 'BET',
    segmentLength: 3.0,
    isBarrier: true,
  },
  {
    id: 'tecpro_barrier',
    name: 'Bariéra Tecpro',
    file: 'tecpro_barrier.glb',
    category: 'Zábrany & Svodidla',
    badge: 'TEC',
    segmentLength: 3.0,
    isBarrier: true,
  },
  {
    id: 'tire_wall',
    name: 'Bariéra z pneumatik',
    file: 'tire_wall.glb',
    category: 'Zábrany & Svodidla',
    badge: 'PNE',
    segmentLength: 3.4,
    isBarrier: true,
  },
  {
    id: 'f1_marshal',
    name: 'Traťový komisař (Marshal)',
    file: 'f1_marshal.glb',
    category: 'Trať & Komisaři',
    badge: 'MAR',
  },
  {
    id: 'start_gantry',
    name: 'Startovní rampa se světly',
    file: 'start_gantry.glb',
    category: 'Trať & Komisaři',
    badge: 'STR',
  },
  {
    id: 'brake_100',
    name: 'Brzdná tabule 100 m',
    file: 'brake_100.glb',
    category: 'Trať & Komisaři',
    badge: '100',
  },
  {
    id: 'drs_sign',
    name: 'Cedule DRS zóny',
    file: 'drs_sign.glb',
    category: 'Trať & Komisaři',
    badge: 'DRS',
  },
  {
    id: 'grandstand',
    name: 'Krytá VIP tribuna',
    file: 'grandstand.glb',
    category: 'Stavby & Tribuny',
    badge: 'TRB',
  },
  {
    id: 'control_tower',
    name: 'Řídicí věž Race Control',
    file: 'control_tower.glb',
    category: 'Stavby & Tribuny',
    badge: 'VĚŽ',
  },
  {
    id: 'pit_garage',
    name: 'Boxová garáž F1',
    file: 'pit_garage.glb',
    category: 'Stavby & Tribuny',
    badge: 'BOX',
  },
  {
    id: 'oak_tree',
    name: 'Listnatý strom',
    file: 'oak_tree.glb',
    category: 'Okolí trati',
    badge: 'STR',
  },
  {
    id: 'pine_tree',
    name: 'Jehličnan (smrk)',
    file: 'pine_tree.glb',
    category: 'Okolí trati',
    badge: 'JEH',
  },
  {
    id: 'floodlight',
    name: 'Osvětlovací stožár',
    file: 'floodlight.glb',
    category: 'Okolí trati',
    badge: 'SVT',
  },
];

export const BARRIER_TYPES = OBJECT_CATALOG.filter((item) => item.isBarrier);

export function getSegmentLength(typeId) {
  const item = OBJECT_CATALOG.find((entry) => entry.id === typeId);
  return item?.segmentLength || 3.5;
}

const sharedMats = {
  concrete: new THREE.MeshStandardMaterial({ color: 0xa1a1aa, roughness: 0.86, metalness: 0.05 }),
  steel: new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.36, metalness: 0.82 }),
  darkSteel: new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.45, metalness: 0.75 }),
  red: new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.35, metalness: 0.15 }),
  white: new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.4, metalness: 0.08 }),
  orange: new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.7, metalness: 0.05 }),
  yellow: new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.55, metalness: 0.05 }),
  greenDrs: new THREE.MeshStandardMaterial({ color: 0x16a34a, roughness: 0.4, metalness: 0.1 }),
  rubber: new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.88, metalness: 0.04 }),
  bark: new THREE.MeshStandardMaterial({ color: 0x5c3a21, roughness: 0.92, metalness: 0.02 }),
  leaf: new THREE.MeshStandardMaterial({ color: 0x2e6f28, roughness: 0.8, metalness: 0.02 }),
  pine: new THREE.MeshStandardMaterial({ color: 0x1b4d2a, roughness: 0.82, metalness: 0.02 }),
  glass: new THREE.MeshPhysicalMaterial({
    color: 0x38bdf8,
    roughness: 0.1,
    transmission: 0.45,
    transparent: true,
    opacity: 0.82,
  }),
  lamp: new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: new THREE.Color(0xfef08a),
    emissiveIntensity: 1.5,
  }),
};

function enableShadows(root) {
  root.traverse((child) => {
    if (child.isMesh) {
      child.castShadow = true;
      child.receiveShadow = true;
    }
  });
  return root;
}

export function createProceduralFallbackMesh(typeId) {
  const g = new THREE.Group();

  switch (typeId) {
    case 'f1_guardrail': {
      const base = new THREE.Mesh(new THREE.BoxGeometry(4.0, 0.12, 0.36), sharedMats.concrete);
      base.position.y = 0.06;
      g.add(base);

      for (const zY of [0.34, 0.66, 0.98]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(4.0, 0.26, 0.08), sharedMats.steel);
        rail.position.set(0, zY, -0.12);
        g.add(rail);
      }

      for (const px of [-1.0, 1.0]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.1, 2.6, 0.12), sharedMats.darkSteel);
        post.position.set(px, 1.3, 0.02);
        g.add(post);

        const topArm = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.72, 0.1), sharedMats.darkSteel);
        topArm.position.set(px, 2.86, -0.14);
        topArm.rotation.x = -0.45;
        g.add(topArm);
      }

      const fence = new THREE.Mesh(
        new THREE.BoxGeometry(4.0, 1.45, 0.02),
        new THREE.MeshStandardMaterial({
          color: 0x334155,
          wireframe: true,
          roughness: 0.5,
        })
      );
      fence.position.set(0, 1.88, -0.05);
      g.add(fence);
      break;
    }

    case 'concrete_barrier': {
      const foot = new THREE.Mesh(new THREE.BoxGeometry(3.0, 0.14, 0.56), sharedMats.concrete);
      foot.position.y = 0.07;
      const mid = new THREE.Mesh(new THREE.BoxGeometry(3.0, 0.32, 0.38), sharedMats.concrete);
      mid.position.y = 0.28;
      const top = new THREE.Mesh(new THREE.BoxGeometry(3.0, 0.44, 0.2), sharedMats.concrete);
      top.position.y = 0.63;
      g.add(foot, mid, top);
      break;
    }

    case 'tecpro_barrier': {
      for (let i = 0; i < 2; i++) {
        const block = new THREE.Mesh(
          new THREE.BoxGeometry(1.5, 0.95, 0.85),
          i % 2 === 0 ? sharedMats.red : sharedMats.white
        );
        block.position.set(-0.75 + i * 1.5, 0.475, 0);
        g.add(block);
      }
      break;
    }

    case 'tire_wall': {
      for (let c = 0; c < 4; c++) {
        for (let r = 0; r < 3; r++) {
          const tire = new THREE.Mesh(
            new THREE.CylinderGeometry(0.42, 0.42, 0.34, 16),
            sharedMats.rubber
          );
          tire.position.set(-1.275 + c * 0.85, 0.17 + r * 0.34, 0);
          g.add(tire);
        }
      }
      break;
    }

    case 'f1_marshal': {
      const legs = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.15, 0.88, 12), sharedMats.orange);
      legs.position.y = 0.44;
      const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.15, 0.62, 12), sharedMats.orange);
      torso.position.y = 1.18;
      const stripe = new THREE.Mesh(new THREE.CylinderGeometry(0.185, 0.185, 0.1, 12), sharedMats.yellow);
      stripe.position.y = 1.24;
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.12, 14, 12), sharedMats.white);
      head.position.y = 1.65;
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 1.1, 8), sharedMats.steel);
      pole.position.set(0.32, 1.55, -0.15);
      const flag = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.44, 0.02), sharedMats.yellow);
      flag.position.set(0.62, 1.85, -0.15);
      g.add(legs, torso, stripe, head, pole, flag);
      break;
    }

    case 'start_gantry': {
      for (const side of [-1, 1]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.55, 6.8, 0.75), sharedMats.darkSteel);
        leg.position.set(side * 9.0, 3.4, 0);
        g.add(leg);
      }
      const beam = new THREE.Mesh(new THREE.BoxGeometry(18.8, 1.2, 0.9), sharedMats.darkSteel);
      beam.position.set(0, 6.3, 0);
      const banner = new THREE.Mesh(new THREE.BoxGeometry(16.2, 0.85, 0.96), sharedMats.red);
      banner.position.set(0, 6.3, 0);
      g.add(beam, banner);
      break;
    }

    case 'brake_100': {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.1, 0.08), sharedMats.darkSteel);
      post.position.y = 0.55;
      const board = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.65, 0.08), sharedMats.white);
      board.position.y = 0.88;
      const border = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.71, 0.06), sharedMats.red);
      border.position.y = 0.88;
      g.add(post, border, board);
      break;
    }

    case 'drs_sign': {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.2, 8), sharedMats.darkSteel);
      post.position.y = 1.1;
      const board = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.75, 0.1), sharedMats.greenDrs);
      board.position.y = 2.05;
      g.add(post, board);
      break;
    }

    case 'grandstand': {
      const base = new THREE.Mesh(new THREE.BoxGeometry(15, 1.1, 6.2), sharedMats.concrete);
      base.position.y = 0.55;
      g.add(base);
      for (let r = 0; r < 6; r++) {
        const step = new THREE.Mesh(
          new THREE.BoxGeometry(14.6, 0.5, 0.95),
          r % 2 === 0 ? sharedMats.red : sharedMats.white
        );
        step.position.set(0, 1.3 + r * 0.5, -2.1 + r * 0.85);
        g.add(step);
      }
      const roof = new THREE.Mesh(new THREE.BoxGeometry(15.6, 0.25, 7.2), sharedMats.steel);
      roof.position.set(0, 6.3, -0.2);
      roof.rotation.x = 0.12;
      g.add(roof);
      break;
    }

    case 'control_tower': {
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 2.0, 11.0, 14), sharedMats.concrete);
      shaft.position.y = 5.5;
      const deck = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 2.5, 2.1, 16), sharedMats.glass);
      deck.position.y = 11.2;
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(3.5, 3.5, 0.45, 16), sharedMats.darkSteel);
      cap.position.y = 12.45;
      g.add(shaft, deck, cap);
      break;
    }

    case 'pit_garage': {
      const body = new THREE.Mesh(new THREE.BoxGeometry(12.0, 4.8, 7.5), sharedMats.white);
      body.position.set(0, 2.4, 0);
      const roofTrim = new THREE.Mesh(new THREE.BoxGeometry(12.2, 0.65, 7.8), sharedMats.red);
      roofTrim.position.set(0, 4.9, 0);
      const door = new THREE.Mesh(new THREE.BoxGeometry(9.6, 3.2, 0.2), sharedMats.darkSteel);
      door.position.set(0, 1.6, -3.76);
      g.add(body, roofTrim, door);
      break;
    }

    case 'oak_tree': {
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.36, 2.8, 8), sharedMats.bark);
      trunk.position.y = 1.4;
      const c1 = new THREE.Mesh(new THREE.DodecahedronGeometry(1.85, 1), sharedMats.leaf);
      c1.position.y = 3.7;
      const c2 = new THREE.Mesh(new THREE.DodecahedronGeometry(1.3, 1), sharedMats.leaf);
      c2.position.set(0.95, 3.2, 0.55);
      g.add(trunk, c1, c2);
      break;
    }

    case 'pine_tree': {
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.3, 2.2, 8), sharedMats.bark);
      trunk.position.y = 1.1;
      g.add(trunk);
      for (const tier of [
        { r: 1.8, h: 2.7, y: 2.8 },
        { r: 1.35, h: 2.3, y: 4.3 },
        { r: 0.85, h: 1.9, y: 5.5 },
      ]) {
        const cone = new THREE.Mesh(new THREE.ConeGeometry(tier.r, tier.h, 10), sharedMats.pine);
        cone.position.y = tier.y;
        g.add(cone);
      }
      break;
    }

    case 'floodlight':
    default: {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.26, 12.0, 10), sharedMats.steel);
      pole.position.y = 6.0;
      const head = new THREE.Mesh(new THREE.BoxGeometry(2.5, 1.0, 0.32), sharedMats.darkSteel);
      head.position.set(0, 11.9, 0.12);
      head.rotation.x = 0.35;
      const glow = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.78, 0.1), sharedMats.lamp);
      glow.position.set(0, 11.85, 0.28);
      glow.rotation.x = 0.35;
      g.add(pole, head, glow);
      break;
    }
  }

  return enableShadows(g);
}

const templateCache = new Map();
const customUrlCache = new Map();

function normalizeModelBaseToGround(rawScene) {
  rawScene.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(rawScene);
  const center = new THREE.Vector3();
  box.getCenter(center);

  if (Number.isFinite(box.min.y)) {
    rawScene.position.set(-center.x, -box.min.y, -center.z);
  }

  const wrapper = new THREE.Group();
  wrapper.add(rawScene);
  return enableShadows(wrapper);
}

function resolveCatalogUrl(item) {
  const srcEntries = Object.entries(srcObjectModules);
  const matched = srcEntries.find(([path]) =>
    path.toLowerCase().endsWith(item.file.toLowerCase())
  );
  if (matched) return matched[1];
  return `/models/objects/${item.file}`;
}

export function createObjectInstance(typeId) {
  if (templateCache.has(typeId)) {
    const cached = templateCache.get(typeId);
    if (cached instanceof Promise) {
      const holder = new THREE.Group();
      const temp = createProceduralFallbackMesh(typeId);
      holder.add(temp);
      cached.then((readyTemplate) => {
        holder.remove(temp);
        holder.add(readyTemplate.clone(true));
      });
      return holder;
    }
    return cached.clone(true);
  }

  const item = OBJECT_CATALOG.find((entry) => entry.id === typeId);
  if (!item) {
    return createProceduralFallbackMesh(typeId);
  }

  const holder = new THREE.Group();
  const fallback = createProceduralFallbackMesh(typeId);
  holder.add(fallback);

  const loader = new GLTFLoader();
  const url = resolveCatalogUrl(item);

  const loadPromise = new Promise((resolve) => {
    loader.load(
      url,
      (gltf) => {
        const normalized = normalizeModelBaseToGround(gltf.scene);
        templateCache.set(typeId, normalized);
        resolve(normalized);
      },
      undefined,
      () => {
        // Soubor zatím není ve složce public/models/objects/ -> ponecháme procedurální model
        templateCache.set(typeId, fallback);
        resolve(fallback);
      }
    );
  });

  templateCache.set(typeId, loadPromise);

  loadPromise.then((readyTemplate) => {
    if (readyTemplate !== fallback) {
      holder.remove(fallback);
      holder.add(readyTemplate.clone(true));
    }
  });

  return holder;
}

export function loadCustomGLBFromUrl(url) {
  if (customUrlCache.has(url)) {
    return Promise.resolve(customUrlCache.get(url).clone(true));
  }

  return new Promise((resolve, reject) => {
    const loader = new GLTFLoader();
    loader.load(
      url,
      (gltf) => {
        const normalized = normalizeModelBaseToGround(gltf.scene);
        customUrlCache.set(url, normalized);
        resolve(normalized.clone(true));
      },
      undefined,
      (err) => reject(err)
    );
  });
}

export function applyGhostHologram(rootObject) {
  const ghostMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
  });

  rootObject.traverse((child) => {
    if (child.isMesh) {
      child.material = ghostMat;
      child.castShadow = false;
      child.receiveShadow = false;
    }
  });
  return rootObject;
}