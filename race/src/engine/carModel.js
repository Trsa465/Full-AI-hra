import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

const srcModelModules = import.meta.glob('../models/*.{glb,gltf}', {
  eager: true,
  import: 'default',
});

let cachedCarTemplatePromise = null;

function resolveModelUrls() {
  const urls = [];

  const entries = Object.entries(srcModelModules);
  if (entries.length > 0) {
    const preferred =
      entries.find(([p]) => p.toLowerCase().includes('f1-car-test-01')) || entries[0];
    urls.push(preferred[1]);
  }

  urls.push(
    '/models/f1-car-test-01.glb',
    '/f1-car-test-01.glb',
    '/models/f1_car.glb',
    '/f1_car.glb'
  );

  return urls;
}

function loadCarTemplateOnce() {
  if (cachedCarTemplatePromise) return cachedCarTemplatePromise;

  const loader = new GLTFLoader();
  const candidates = resolveModelUrls();

  cachedCarTemplatePromise = new Promise((resolve, reject) => {
    const tryNext = (index) => {
      if (index >= candidates.length) {
        reject(new Error('Soubor f1-car-test-01.glb nebyl nalezen v public/models/ ani src/models/.'));
        return;
      }

      loader.load(
        candidates[index],
        (gltf) => {
          const model = gltf.scene;
          model.updateMatrixWorld(true);

          // Srovnání spodní hrany pneumatik přesně na úroveň vozovky (y = 0)
          const box = new THREE.Box3().setFromObject(model);
          if (Number.isFinite(box.min.y) && Math.abs(box.min.y) > 0.002) {
            model.position.y -= box.min.y;
          }

          model.traverse((child) => {
            if (child.isMesh) {
              child.castShadow = true;
              child.receiveShadow = true;
            }
          });

          resolve(model);
        },
        undefined,
        () => tryNext(index + 1)
      );
    };

    tryNext(0);
  });

  return cachedCarTemplatePromise;
}

function buildFallbackPlaceholder(primaryColor) {
  const group = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({
    color: primaryColor || '#dc2626',
    roughness: 0.3,
    metalness: 0.3,
  });
  const body = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.45, 4.6), bodyMat);
  body.position.y = 0.42;
  body.castShadow = true;
  group.add(body);
  return group;
}

export function createF1CarMesh({
  primaryColor = '#dc2626',
  secondaryColor = '#7f1d1d',
  accentColor = '#ffffff',
  helmetColor = '#f8fafc',
} = {}) {
  const root = new THREE.Group();
  const frontWheels = [];
  const allWheels = [];
  const drsPivot = new THREE.Group();

  // Dočasná silueta na zlomek sekundy, než se načte .glb ze disku
  const placeholder = buildFallbackPlaceholder(primaryColor);
  root.add(placeholder);

  loadCarTemplateOnce()
    .then((template) => {
      const carClone = template.clone(true);

      const primaryThree = new THREE.Color(primaryColor);
      const secondaryThree = new THREE.Color(secondaryColor || primaryColor);
      const accentThree = new THREE.Color(accentColor || '#ffffff');
      const helmetThree = new THREE.Color(helmetColor || '#f8fafc');

      // Klonování materiálů pro každý vůz zvlášť, aby soupeři měli své týmové barvy
      carClone.traverse((child) => {
        if (!child.isMesh || !child.material) return;

        const tintMaterial = (mat) => {
          const clonedMat = mat.clone();
          const matName = (clonedMat.name || '').toLowerCase();

          if (matName.includes('ferrari_red') || matName.includes('body_red')) {
            clonedMat.color.copy(primaryThree);
          } else if (matName.includes('dark_red')) {
            clonedMat.color.copy(secondaryThree);
          } else if (matName.includes('helmet')) {
            clonedMat.color.copy(helmetThree);
          } else if (matName.includes('accent')) {
            clonedMat.color.copy(accentThree);
          }

          return clonedMat;
        };

        if (Array.isArray(child.material)) {
          child.material = child.material.map(tintMaterial);
        } else {
          child.material = tintMaterial(child.material);
        }
      });

      // Napojení řízení předních kol (WheelRig_FL / WheelRig_FR)
      const rigFL = carClone.getObjectByName('WheelRig_FL');
      const rigFR = carClone.getObjectByName('WheelRig_FR');
      frontWheels.length = 0;
      if (rigFL) frontWheels.push(rigFL);
      if (rigFR) frontWheels.push(rigFR);

      // Napojení rotace všech 4 kol (Wheel_FL / FR / RL / RR)
      // Kryty disků (Hub_XX) zůstávají připojené pod WheelRig_XX a neotáčejí se
      allWheels.length = 0;
      for (const code of ['FL', 'FR', 'RL', 'RR']) {
        const wheelObj = carClone.getObjectByName(`Wheel_${code}`);
        if (wheelObj) {
          allWheels.push({ spinGroup: wheelObj });
        }
      }

      // Napojení DRS klapky na zadním křídle
      const drsMesh = carClone.getObjectByName('Rear_Wing_DRS_Flap');
      if (drsMesh && drsMesh.parent) {
        const wingParent = drsMesh.parent;
        drsPivot.position.copy(drsMesh.position);
        drsPivot.quaternion.copy(drsMesh.quaternion);

        drsMesh.position.set(0, 0, 0);
        // Výchozí kompenzace úhlu, aby hodnota 0.34 v RaceViewport znamenala zavřené DRS
        drsMesh.rotation.set(-0.34, 0, 0);

        wingParent.add(drsPivot);
        drsPivot.add(drsMesh);
      }

      root.remove(placeholder);
      root.add(carClone);
    })
    .catch((err) => {
      console.warn('[carModel] Nepodařilo se načíst GLB model formule:', err);
    });

  return {
    root,
    frontWheels,
    allWheels,
    drsFlap: drsPivot,
  };
}