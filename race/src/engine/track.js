import * as THREE from 'three';

export const TRACK_SAMPLE_COUNT = 1400;
export const HALF_ROAD_WIDTH = 10.5;
export const KERB_WIDTH = 1.65;
export const GRAVEL_WIDTH = 3.2;
export const BARRIER_OFFSET = 15.2;

const CONTROL_POINTS = [
  new THREE.Vector3(0, 0, -220),
  new THREE.Vector3(0, 0, 0),
  new THREE.Vector3(0, 0, 210),
  new THREE.Vector3(38, 0, 310),
  new THREE.Vector3(135, 0, 355),
  new THREE.Vector3(245, 0, 325),
  new THREE.Vector3(305, 0, 235),
  new THREE.Vector3(280, 0, 130),
  new THREE.Vector3(195, 0, 75),
  new THREE.Vector3(185, 0, -15),
  new THREE.Vector3(275, 0, -95),
  new THREE.Vector3(320, 0, -205),
  new THREE.Vector3(265, 0, -315),
  new THREE.Vector3(150, 0, -350),
  new THREE.Vector3(48, 0, -315),
];

function createRibbonGeometry(samples, innerOffset, outerOffset, yHeight, uvRepeatY = 1) {
  const count = samples.length;
  const positions = new Float32Array((count + 1) * 2 * 3);
  const normals = new Float32Array((count + 1) * 2 * 3);
  const uvs = new Float32Array((count + 1) * 2 * 2);
  const indices = [];

  for (let i = 0; i <= count; i++) {
    const sample = samples[i % count];
    const vertex = i * 2;
    const inner = sample.point.clone().addScaledVector(sample.right, innerOffset);
    const outer = sample.point.clone().addScaledVector(sample.right, outerOffset);
    const p = vertex * 3;
    const uv = vertex * 2;

    positions.set([inner.x, yHeight, inner.z, outer.x, yHeight, outer.z], p);
    normals.set([0, 1, 0, 0, 1, 0], p);
    uvs.set([0, (i / count) * uvRepeatY, 1, (i / count) * uvRepeatY], uv);

    if (i < count) {
      indices.push(vertex, vertex + 1, vertex + 2, vertex + 1, vertex + 3, vertex + 2);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  return geometry;
}

function createBarrierGeometry(samples, lateralOffset, bottomY, topY) {
  const count = samples.length;
  const positions = new Float32Array((count + 1) * 2 * 3);
  const uvs = new Float32Array((count + 1) * 2 * 2);
  const indices = [];

  for (let i = 0; i <= count; i++) {
    const sample = samples[i % count];
    const vertex = i * 2;
    const p = vertex * 3;
    const uv = vertex * 2;
    const x = sample.point.x + sample.right.x * lateralOffset;
    const z = sample.point.z + sample.right.z * lateralOffset;

    positions.set([x, bottomY, z, x, topY, z], p);
    uvs.set([i / count * 24, 0, i / count * 24, 1], uv);

    if (i < count) {
      indices.push(vertex, vertex + 2, vertex + 1, vertex + 1, vertex + 2, vertex + 3);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

export function buildTrackData(controlPoints = CONTROL_POINTS, trackWidth = HALF_ROAD_WIDTH * 2) {
  const controlVectors = controlPoints.map(
    (point) => new THREE.Vector3(point.x, 0, point.z)
  );
  const curve = new THREE.CatmullRomCurve3(controlVectors, true, 'centripetal', 0.5);
  const totalLength = curve.getLength();
  const points = curve.getSpacedPoints(TRACK_SAMPLE_COUNT);
  const samples = [];

  for (let i = 0; i < TRACK_SAMPLE_COUNT; i++) {
    const previous = points[(i - 1 + TRACK_SAMPLE_COUNT) % TRACK_SAMPLE_COUNT];
    const point = points[i];
    const next = points[(i + 1) % TRACK_SAMPLE_COUNT];
    const tangent = new THREE.Vector3(next.x - previous.x, 0, next.z - previous.z).normalize();
    const right = new THREE.Vector3(-tangent.z, 0, tangent.x);

    samples.push({
      index: i,
      point: point.clone(),
      tangent,
      right,
      heading: Math.atan2(tangent.x, tangent.z),
      curvature: 0,
      isDrsZone: false,
    });
  }

  for (let i = 0; i < TRACK_SAMPLE_COUNT; i++) {
    const previous = samples[(i - 12 + TRACK_SAMPLE_COUNT) % TRACK_SAMPLE_COUNT];
    const next = samples[(i + 12) % TRACK_SAMPLE_COUNT];
    let headingDelta = next.heading - previous.heading;
    while (headingDelta > Math.PI) headingDelta -= Math.PI * 2;
    while (headingDelta < -Math.PI) headingDelta += Math.PI * 2;
    samples[i].curvature = Math.abs(headingDelta);
    samples[i].isDrsZone = samples[i].curvature < 0.085;
  }

  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const sample of samples) {
    minX = Math.min(minX, sample.point.x);
    maxX = Math.max(maxX, sample.point.x);
    minZ = Math.min(minZ, sample.point.z);
    maxZ = Math.max(maxZ, sample.point.z);
  }

  const span = Math.max(maxX - minX, maxZ - minZ) || 1;
  const padX = (span - (maxX - minX)) / 2;
  const padZ = (span - (maxZ - minZ)) / 2;
  const normalizePoint = (x, z) => ({
    x: (x - minX + padX) / span,
    z: (z - minZ + padZ) / span,
  });
  const trackPoints2D = [];

  for (let i = 0; i < TRACK_SAMPLE_COUNT; i += 8) {
    trackPoints2D.push(normalizePoint(samples[i].point.x, samples[i].point.z));
  }

  const halfRoadWidth = trackWidth * 0.5;

  return {
    curve,
    samples,
    totalLength,
    sampleSpacing: totalLength / TRACK_SAMPLE_COUNT,
    trackPoints2D,
    normalizePoint,
    halfRoadWidth,
    kerbWidth: KERB_WIDTH,
    gravelWidth: GRAVEL_WIDTH,
    barrierOffset: BARRIER_OFFSET + halfRoadWidth - HALF_ROAD_WIDTH,
  };
}

export function findClosestTrackSample(x, z, samples, hintIndex = -1) {
  const count = samples.length;
  let bestIndex = 0;
  let bestDistanceSq = Infinity;

  const search = (start, end) => {
    for (let offset = start; offset <= end; offset++) {
      const index = (hintIndex + offset + count) % count;
      const point = samples[index].point;
      const dx = x - point.x;
      const dz = z - point.z;
      const distanceSq = dx * dx + dz * dz;
      if (distanceSq < bestDistanceSq) {
        bestDistanceSq = distanceSq;
        bestIndex = index;
      }
    }
  };

  if (hintIndex >= 0 && hintIndex < count) {
    search(-55, 55);
  } else {
    hintIndex = 0;
    search(0, count - 1);
  }

  const sample = samples[bestIndex];
  const lateralOffset =
    (x - sample.point.x) * sample.right.x +
    (z - sample.point.z) * sample.right.z;

  return { index: bestIndex, sample, lateralOffset, distanceSq: bestDistanceSq };
}

function addTrees(scene, samples, textures, barrierOffset) {
  const treeCount = Math.floor(samples.length / 8) * 2;
  const trunkGeometry = new THREE.CylinderGeometry(0.22, 0.34, 3.2, 6);
  const crownGeometry = new THREE.ConeGeometry(2.2, 5.2, 7);
  const trunkMaterial = new THREE.MeshStandardMaterial({
    map: textures.bark.map,
    normalMap: textures.bark.normalMap,
    roughness: 0.96,
  });
  const crownMaterial = new THREE.MeshStandardMaterial({
    color: 0x24733a,
    roughness: 0.92,
  });
  const trunks = new THREE.InstancedMesh(trunkGeometry, trunkMaterial, treeCount);
  const crowns = new THREE.InstancedMesh(crownGeometry, crownMaterial, treeCount);
  const transform = new THREE.Object3D();
  let instance = 0;

  for (let i = 0; i < samples.length; i += 8) {
    const sample = samples[i];
    for (const side of [-1, 1]) {
      const offset = side * (barrierOffset + 10 + (i % 3) * 2);
      const x = sample.point.x + sample.right.x * offset;
      const z = sample.point.z + sample.right.z * offset;
      const scale = 0.75 + ((i * 13 + side * 17) % 10) / 24;

      transform.position.set(x, 1.6 * scale, z);
      transform.scale.setScalar(scale);
      transform.rotation.set(0, (i * 0.17) % Math.PI, 0);
      transform.updateMatrix();
      trunks.setMatrixAt(instance, transform.matrix);

      transform.position.y = 5.1 * scale;
      transform.updateMatrix();
      crowns.setMatrixAt(instance, transform.matrix);
      instance++;
    }
  }

  trunks.castShadow = true;
  crowns.castShadow = true;
  scene.add(trunks, crowns);
}

export function buildTrackEnvironment(scene, textures, activeMapData = null) {
  const hasCustomTrack = Array.isArray(activeMapData?.trackPoints)
    && activeMapData.trackPoints.length >= 3;
  const trackWidth =
    Number.isFinite(activeMapData?.trackWidth) && activeMapData.trackWidth > 0
      ? activeMapData.trackWidth
      : HALF_ROAD_WIDTH * 2;
  const trackData = buildTrackData(
    hasCustomTrack ? activeMapData.trackPoints : CONTROL_POINTS,
    trackWidth
  );
  const { samples, halfRoadWidth, kerbWidth, gravelWidth, barrierOffset } = trackData;

  const groundGeometry = new THREE.PlaneGeometry(2400, 2400);
  groundGeometry.rotateX(-Math.PI / 2);
  const groundMaterial = new THREE.MeshStandardMaterial({
    map: textures.grass.map,
    normalMap: textures.grass.normalMap,
    roughness: 0.94,
  });
  const ground = new THREE.Mesh(groundGeometry, groundMaterial);
  ground.receiveShadow = true;
  scene.add(ground);

  const gravelMaterial = new THREE.MeshStandardMaterial({
    map: textures.gravel.map,
    normalMap: textures.gravel.normalMap,
    roughness: 0.95,
  });
  const gravelMeshes = [
    new THREE.Mesh(
      createRibbonGeometry(
        samples,
        -(halfRoadWidth + kerbWidth + gravelWidth),
        -(halfRoadWidth + kerbWidth - 0.1),
        0.012,
        1
      ),
      gravelMaterial
    ),
    new THREE.Mesh(
      createRibbonGeometry(
        samples,
        halfRoadWidth + kerbWidth - 0.1,
        halfRoadWidth + kerbWidth + gravelWidth,
        0.012,
        1
      ),
      gravelMaterial
    ),
  ];
  gravelMeshes.forEach((mesh) => {
    mesh.receiveShadow = true;
    scene.add(mesh);
  });

  const kerbMaterial = new THREE.MeshStandardMaterial({
    map: textures.kerb.map,
    normalMap: textures.kerb.normalMap,
    roughness: 0.78,
  });
  const kerbMeshes = [
    new THREE.Mesh(
      createRibbonGeometry(
        samples,
        -(halfRoadWidth + kerbWidth),
        -halfRoadWidth + 0.08,
        0.025,
        1
      ),
      kerbMaterial
    ),
    new THREE.Mesh(
      createRibbonGeometry(
        samples,
        halfRoadWidth - 0.08,
        halfRoadWidth + kerbWidth,
        0.025,
        1
      ),
      kerbMaterial
    ),
  ];
  kerbMeshes.forEach((mesh) => {
    mesh.receiveShadow = true;
    scene.add(mesh);
  });

  const asphaltGeometry = createRibbonGeometry(
    samples,
    -halfRoadWidth,
    halfRoadWidth,
    0.04,
    1
  );
  asphaltGeometry.setAttribute('uv2', asphaltGeometry.attributes.uv);
  const asphaltMaterial = new THREE.MeshStandardMaterial({
    map: textures.asphalt.map,
    normalMap: textures.asphalt.normalMap,
    normalScale: new THREE.Vector2(0.65, 0.65),
    roughnessMap: textures.asphalt.roughnessMap,
    aoMap: textures.asphalt.aoMap,
    aoMapIntensity: 0.55,
    roughness: 0.98,
    metalness: 0,
  });
  const asphaltMesh = new THREE.Mesh(asphaltGeometry, asphaltMaterial);
  asphaltMesh.receiveShadow = true;
  scene.add(asphaltMesh);

  const edgeLineMaterial = new THREE.MeshStandardMaterial({
    color: 0xf1f5f9,
    roughness: 0.72,
  });
  const edgeLines = [
    new THREE.Mesh(
      createRibbonGeometry(
        samples,
        -(halfRoadWidth - 0.15),
        -(halfRoadWidth - 0.42),
        0.052
      ),
      edgeLineMaterial
    ),
    new THREE.Mesh(
      createRibbonGeometry(
        samples,
        halfRoadWidth - 0.42,
        halfRoadWidth - 0.15,
        0.052
      ),
      edgeLineMaterial
    ),
  ];
  edgeLines.forEach((mesh) => scene.add(mesh));

  if (!hasCustomTrack) {
    const barrierMaterial = new THREE.MeshStandardMaterial({
      map: textures.armco.map,
      normalMap: textures.armco.normalMap,
      roughness: 0.38,
      metalness: 0.72,
      side: THREE.DoubleSide,
    });
    const barriers = [
      new THREE.Mesh(
        createBarrierGeometry(samples, -barrierOffset, 0.12, 1.05),
        barrierMaterial
      ),
      new THREE.Mesh(
        createBarrierGeometry(samples, barrierOffset, 0.12, 1.05),
        barrierMaterial
      ),
    ];
    barriers.forEach((mesh) => {
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      scene.add(mesh);
    });
  }

  const startSample = samples[0];
  const finishGroup = new THREE.Group();
  finishGroup.position.copy(startSample.point);
  finishGroup.rotation.y = startSample.heading;
  const squareSize = 0.85;
  const columns = Math.floor((halfRoadWidth * 2) / squareSize);
  const checkerGeometry = new THREE.PlaneGeometry(squareSize, squareSize);
  checkerGeometry.rotateX(-Math.PI / 2);
  const darkChecker = new THREE.MeshStandardMaterial({
    color: 0x111318,
    roughness: 0.8,
  });
  const lightChecker = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    roughness: 0.8,
  });

  for (let row = 0; row < 2; row++) {
    for (let column = 0; column < columns; column++) {
      const checker = new THREE.Mesh(
        checkerGeometry,
        (row + column) % 2 === 0 ? lightChecker : darkChecker
      );
      checker.position.set(
        -halfRoadWidth + squareSize / 2 + column * squareSize,
        0.054,
        -squareSize / 2 + row * squareSize
      );
      checker.receiveShadow = true;
      finishGroup.add(checker);
    }
  }
  scene.add(finishGroup);

  if (!hasCustomTrack) {
    addTrees(scene, samples, textures, barrierOffset);
  }

  return {
    ...trackData,
    hasDefaultBarriers: !hasCustomTrack,
    asphaltMesh,
    asphaltMat: asphaltMaterial,
  };
}
