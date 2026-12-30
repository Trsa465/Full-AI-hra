import {
  TRACK_SAMPLE_COUNT,
  HALF_ROAD_WIDTH,
  KERB_WIDTH,
  GRAVEL_WIDTH,
  BARRIER_OFFSET,
  findClosestTrackSample,
} from './track';

export const TOTAL_LAPS = 3;

export const DRIVER_ROSTER = [
  {
    id: 'player',
    name: 'TY (Hráč)',
    primaryColor: '#e10600',
    secondaryColor: '#111827',
    accentColor: '#facc15',
    helmetColor: '#ffffff',
    isPlayer: true,
    aiPace: 1.0,
    preferredLine: 0.0,
  },
  {
    id: 'ai_1',
    name: 'M. Verstappen',
    primaryColor: '#1e3a8a',
    secondaryColor: '#0f172a',
    accentColor: '#ef4444',
    helmetColor: '#facc15',
    isPlayer: false,
    aiPace: 0.965,
    preferredLine: -1.8,
  },
  {
    id: 'ai_2',
    name: 'C. Leclerc',
    primaryColor: '#dc2626',
    secondaryColor: '#18181b',
    accentColor: '#ffffff',
    helmetColor: '#ef4444',
    isPlayer: false,
    aiPace: 0.945,
    preferredLine: 1.9,
  },
  {
    id: 'ai_3',
    name: 'L. Norris',
    primaryColor: '#f97316',
    secondaryColor: '#111827',
    accentColor: '#38bdf8',
    helmetColor: '#bef264',
    isPlayer: false,
    aiPace: 0.925,
    preferredLine: -2.4,
  },
  {
    id: 'ai_4',
    name: 'L. Hamilton',
    primaryColor: '#0d9488',
    secondaryColor: '#0f172a',
    accentColor: '#2dd4bf',
    helmetColor: '#a855f7',
    isPlayer: false,
    aiPace: 0.905,
    preferredLine: 2.3,
  },
  {
    id: 'ai_5',
    name: 'O. Piastri',
    primaryColor: '#ea580c',
    secondaryColor: '#1e293b',
    accentColor: '#f8fafc',
    helmetColor: '#38bdf8',
    isPlayer: false,
    aiPace: 0.885,
    preferredLine: 0.0,
  },
];

function normalizeAngle(angle) {
  let a = angle;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export function createInitialCars(trackData) {
  const { samples } = trackData;

  return DRIVER_ROSTER.map((driver, gridIdx) => {
    const slot = driver.isPlayer ? 5 : gridIdx - 1;
    const backSamples = 14 + slot * 9;
    const startIdx = (TRACK_SAMPLE_COUNT - backSamples) % TRACK_SAMPLE_COUNT;
    const sample = samples[startIdx];
    const lateral = (slot % 2 === 0 ? 1 : -1) * 3.3;

    const x = sample.point.x + sample.right.x * lateral;
    const z = sample.point.z + sample.right.z * lateral;

    return {
      ...driver,
      x,
      z,
      vx: 0,
      vz: 0,
      heading: sample.heading,
      steerAngle: 0,
      wheelSpin: 0,
      speed: 0,
      throttle: 0,
      brake: 0,
      drsActive: false,
      drsAvailable: false,
      offTrack: false,
      trackIndex: startIdx,
      lap: 1,
      lapProgress: 0,
      totalProgress: -backSamples / TRACK_SAMPLE_COUNT,
      currentLapTime: 0,
      bestLapTime: 0,
      totalTime: 0,
      finished: false,
      finishTime: 0,
      aiOffsetTimer: gridIdx * 1.7,
      aiDynamicOffset: driver.preferredLine,
    };
  });
}

export function resetCarToTrack(car, trackData) {
  const sample = trackData.samples[car.trackIndex] || trackData.samples[0];
  car.x = sample.point.x;
  car.z = sample.point.z;
  car.vx = 0;
  car.vz = 0;
  car.heading = sample.heading;
  car.steerAngle = 0;
  car.speed = 0;
  car.offTrack = false;
}

function computeAIControls(car, allCars, trackData, dt) {
  const { samples } = trackData;
  const count = samples.length;

  car.aiOffsetTimer += dt;
  const currentSample = samples[car.trackIndex];

  let avoidOffset = car.preferredLine + Math.sin(car.aiOffsetTimer * 0.45) * 1.1;
  for (const other of allCars) {
    if (other.id === car.id) continue;
    const dx = other.x - car.x;
    const dz = other.z - car.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 22 && dist > 0.1) {
      const fwdX = Math.sin(car.heading);
      const fwdZ = Math.cos(car.heading);
      const ahead = dx * fwdX + dz * fwdZ;
      if (ahead > 2.0) {
        const rightX = -fwdZ;
        const rightZ = fwdX;
        const relLat = dx * rightX + dz * rightZ;
        avoidOffset = relLat >= 0 ? -4.2 : 4.2;
        break;
      }
    }
  }
  car.aiDynamicOffset += (avoidOffset - car.aiDynamicOffset) * Math.min(1, dt * 2.5);

  const lookAheadSteps = Math.max(14, Math.min(32, Math.round(12 + car.speed * 0.22)));
  const targetIdx = (car.trackIndex + lookAheadSteps) % count;
  const targetSample = samples[targetIdx];

  const effectiveOffset =
    targetSample.curvature > 0.12 ? car.aiDynamicOffset * 0.35 : car.aiDynamicOffset;

  const targetX = targetSample.point.x + targetSample.right.x * effectiveOffset;
  const targetZ = targetSample.point.z + targetSample.right.z * effectiveOffset;

  const desiredHeading = Math.atan2(targetX - car.x, targetZ - car.z);
  const headingError = normalizeAngle(desiredHeading - car.heading);

  const steer = Math.max(-1, Math.min(1, headingError * 3.8));

  let maxUpcomingCurvature = currentSample.curvature;
  const brakeScanSteps = 44;
  for (let step = 4; step <= brakeScanSteps; step += 4) {
    const futureSample = samples[(car.trackIndex + step) % count];
    if (futureSample.curvature > maxUpcomingCurvature) {
      maxUpcomingCurvature = futureSample.curvature;
    }
  }

  const cornerTargetSpeed =
    maxUpcomingCurvature > 0.26
      ? 42 * car.aiPace
      : maxUpcomingCurvature > 0.16
      ? 56 * car.aiPace
      : maxUpcomingCurvature > 0.09
      ? 72 * car.aiPace
      : 94 * car.aiPace;

  let throttle = car.aiPace;
  let brake = 0;

  if (car.speed > cornerTargetSpeed + 2.5) {
    throttle = 0;
    brake = Math.min(1, (car.speed - cornerTargetSpeed) * 0.14);
  } else if (car.speed > cornerTargetSpeed) {
    throttle = 0.25;
  }

  const drs = currentSample.isDrsZone && car.speed > 45 && brake === 0;

  return { throttle, brake, steer, drs };
}

function resolveCarCollisions(cars, onCollisionEvent) {
  const axleOffset = 1.28;
  const radius = 1.04;
  const minDist = radius * 2;
  const minDistSq = minDist * minDist;

  for (let i = 0; i < cars.length; i++) {
    const a = cars[i];
    const aFwdX = Math.sin(a.heading);
    const aFwdZ = Math.cos(a.heading);

    for (let j = i + 1; j < cars.length; j++) {
      const b = cars[j];
      const bFwdX = Math.sin(b.heading);
      const bFwdZ = Math.cos(b.heading);

      for (const aSign of [-1, 1]) {
        const ax = a.x + aFwdX * axleOffset * aSign;
        const az = a.z + aFwdZ * axleOffset * aSign;

        for (const bSign of [-1, 1]) {
          const bx = b.x + bFwdX * axleOffset * bSign;
          const bz = b.z + bFwdZ * axleOffset * bSign;

          const dx = bx - ax;
          const dz = bz - az;
          const distSq = dx * dx + dz * dz;

          if (distSq > 0.0001 && distSq < minDistSq) {
            const dist = Math.sqrt(distSq);
            const nx = dx / dist;
            const nz = dz / dist;
            const overlap = (minDist - dist) * 0.52;

            a.x -= nx * overlap;
            a.z -= nz * overlap;
            b.x += nx * overlap;
            b.z += nz * overlap;

            const rvx = b.vx - a.vx;
            const rvz = b.vz - a.vz;
            const relNormalVel = rvx * nx + rvz * nz;

            if (relNormalVel < 0) {
              const restitution = 0.35;
              const impulse = -(1 + restitution) * relNormalVel * 0.5;
              a.vx -= nx * impulse;
              a.vz -= nz * impulse;
              b.vx += nx * impulse;
              b.vz += nz * impulse;

              if ((a.isPlayer || b.isPlayer) && Math.abs(relNormalVel) > 4.5 && onCollisionEvent) {
                onCollisionEvent(Math.min(1, Math.abs(relNormalVel) / 22));
              }
            }
          }
        }
      }
    }
  }
}

export function stepPhysicsSubstep(
  cars,
  trackData,
  playerInput,
  gameState,
  dt,
  onCollisionEvent
) {
  if (gameState !== 'racing' && gameState !== 'finished') {
    return;
  }

  const { samples } = trackData;
  const count = samples.length;
  const halfRoadW = trackData.halfRoadWidth ?? HALF_ROAD_WIDTH;
  const kerbW = trackData.kerbWidth ?? KERB_WIDTH;
  const gravelW = trackData.gravelWidth ?? GRAVEL_WIDTH;
  const maxBarrierLat = (trackData.barrierOffset ?? BARRIER_OFFSET) - 1.15;

  for (const car of cars) {
    if (!car.finished && gameState === 'racing') {
      car.currentLapTime += dt;
      car.totalTime += dt;
    }

    const useAI = !car.isPlayer || car.finished || gameState === 'finished';
    const ctrl = useAI
      ? computeAIControls(car, cars, trackData, dt)
      : playerInput;

    car.throttle = Math.max(0, Math.min(1, ctrl.throttle || 0));
    car.brake = Math.max(0, Math.min(1, ctrl.brake || 0));

    const fwdX = Math.sin(car.heading);
    const fwdZ = Math.cos(car.heading);
    const rightX = -fwdZ;
    const rightZ = fwdX;

    let forwardSpeed = car.vx * fwdX + car.vz * fwdZ;
    let lateralSpeed = car.vx * rightX + car.vz * rightZ;

    const closest = findClosestTrackSample(car.x, car.z, samples, car.trackIndex);
    const absLat = Math.abs(closest.lateralOffset);

    let surfaceGrip = 1.0;
    let rollingDrag = 0.0075;
    if (absLat <= halfRoadW) {
      surfaceGrip = 1.0;
      rollingDrag = 0.0075;
      car.offTrack = false;
    } else if (absLat <= halfRoadW + kerbW) {
      surfaceGrip = 0.96;
      rollingDrag = 0.011;
      car.offTrack = false;
    } else if (absLat <= halfRoadW + kerbW + gravelW) {
      surfaceGrip = 0.68;
      rollingDrag = 0.062;
      car.offTrack = true;
    } else {
      surfaceGrip = 0.62;
      rollingDrag = 0.044;
      car.offTrack = true;
    }

    car.drsAvailable = closest.sample.isDrsZone && forwardSpeed > 34;
    car.drsActive = Boolean(ctrl.drs) && car.drsAvailable && car.throttle > 0.5 && car.brake < 0.1;

    // Citlivost řízení závislá na rychlosti (od ~13° v pomalých pasážích po ~2.3° při 330 km/h)
    const speedRatio = Math.min(1, Math.abs(forwardSpeed) / 92);
    const speedCurve = Math.pow(speedRatio, 0.72);
    const maxSteerAngle = 0.23 * (1 - speedCurve * 0.83);
    const targetSteer = (ctrl.steer || 0) * maxSteerAngle;

    if (Math.abs(ctrl.steer || 0) < 0.01) {
      // Okamžitý návrat volantu do středu při puštění klávesy pro rovnou jízdu
      car.steerAngle *= Math.exp(-22 * dt);
      if (Math.abs(car.steerAngle) < 0.0008) car.steerAngle = 0;
    } else {
      // Progresivní náběh řízení pro hráče, aby krátký stisk klávesy necukal vozem
      const steerResponse = useAI ? 14.0 : 6.8;
      car.steerAngle += (targetSteer - car.steerAngle) * Math.min(1, dt * steerResponse);
    }

    // Podélné zrychlení, brzdění a zpátečka
    const engineAccel = car.drsActive ? 36.5 : 32.5;
    const brakeDecel = 56.0;
    const reverseAccel = 18.0;

    if (car.throttle > 0) {
      forwardSpeed += car.throttle * engineAccel * dt;
    }

    if (car.brake > 0) {
      if (forwardSpeed > 1.2) {
        forwardSpeed -= car.brake * brakeDecel * dt;
      } else {
        forwardSpeed -= car.brake * reverseAccel * dt;
      }
    }

    const aeroCoeff = car.drsActive ? 0.00335 : 0.00395;
    forwardSpeed -= forwardSpeed * Math.abs(forwardSpeed) * aeroCoeff * dt;
    forwardSpeed -= forwardSpeed * rollingDrag * 8.0 * dt;

    if (forwardSpeed < -22) forwardSpeed = -22;

    // Zatáčecí kinematika závislá na rozvoru a aerodynamickém přítlaku
    const wheelbase = 3.1;
    const downforceGrip = 1.0 + speedRatio * 0.35;
    if (Math.abs(forwardSpeed) > 0.35) {
      const turnDirection = forwardSpeed >= 0 ? 1 : -1;
      const angularVel =
        (Math.abs(forwardSpeed) / wheelbase) *
        Math.tan(car.steerAngle) *
        turnDirection *
        surfaceGrip;
      car.heading = normalizeAngle(car.heading + angularVel * dt);
    }

    // Boční přilnavost pneumatik
    const lateralDamping = Math.exp(-12.5 * surfaceGrip * downforceGrip * dt);
    lateralSpeed *= lateralDamping;

    const newFwdX = Math.sin(car.heading);
    const newFwdZ = Math.cos(car.heading);
    const newRightX = -newFwdZ;
    const newRightZ = newFwdX;

    car.vx = newFwdX * forwardSpeed + newRightX * lateralSpeed;
    car.vz = newFwdZ * forwardSpeed + newRightZ * lateralSpeed;

    car.x += car.vx * dt;
    car.z += car.vz * dt;
    car.speed = Math.hypot(car.vx, car.vz);
    car.wheelSpin += (forwardSpeed / 0.35) * dt;

    // Kolize se svodidly Armco
    const postMoveClosest = findClosestTrackSample(car.x, car.z, samples, closest.index);
    const lat = postMoveClosest.lateralOffset;
    if (trackData.hasDefaultBarriers !== false && Math.abs(lat) > maxBarrierLat) {
      const sideSign = Math.sign(lat);
      const s = postMoveClosest.sample;

      car.x = s.point.x + s.right.x * sideSign * maxBarrierLat;
      car.z = s.point.z + s.right.z * sideSign * maxBarrierLat;

      const outwardVel = car.vx * s.right.x * sideSign + car.vz * s.right.z * sideSign;
      if (outwardVel > 0) {
        car.vx -= s.right.x * sideSign * outwardVel * 1.15;
        car.vz -= s.right.z * sideSign * outwardVel * 1.15;
        car.vx *= 0.92;
        car.vz *= 0.92;

        if (car.isPlayer && outwardVel > 5.0 && onCollisionEvent) {
          onCollisionEvent(Math.min(1, outwardVel / 24));
        }
      }

      const wallHeadingDiff = normalizeAngle(s.heading - car.heading);
      if (Math.abs(wallHeadingDiff) > 0.55) {
        car.heading = normalizeAngle(car.heading + wallHeadingDiff * 0.25);
      }
    }

    // Aktualizace postupu na trati a počítání kol
    const prevIdx = car.trackIndex;
    const nextIdx = postMoveClosest.index;
    let deltaIdx = nextIdx - prevIdx;
    if (deltaIdx < -count * 0.5) deltaIdx += count;
    if (deltaIdx > count * 0.5) deltaIdx -= count;

    car.trackIndex = nextIdx;
    car.totalProgress += deltaIdx / count;

    const computedLap = Math.floor(car.totalProgress) + 1;
    if (computedLap > car.lap && car.totalProgress > 0.2) {
      if (car.lap >= 1 && car.currentLapTime > 5) {
        if (car.bestLapTime === 0 || car.currentLapTime < car.bestLapTime) {
          car.bestLapTime = car.currentLapTime;
        }
      }
      car.lap = computedLap;
      car.currentLapTime = 0;

      if (car.lap > TOTAL_LAPS && !car.finished) {
        car.finished = true;
        car.finishTime = car.totalTime;
      }
    }
  }

  resolveCarCollisions(cars, onCollisionEvent);
}

export function computeTelemetryAndStandings(cars, trackData) {
  const sorted = [...cars].sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.totalProgress - a.totalProgress;
  });

  const leader = sorted[0];
  const standings = sorted.map((car, idx) => {
    let gapText = 'LÍDR';
    if (idx > 0 && leader) {
      const progressDiff = Math.max(0, leader.totalProgress - car.totalProgress);
      const distMeters = progressDiff * trackData.totalLength;
      const refSpeed = Math.max(28, car.speed);
      const gapSec = distMeters / refSpeed;
      gapText = `+${gapSec.toFixed(2)}s`;
    }
    return {
      id: car.id,
      name: car.name,
      color: car.primaryColor,
      isPlayer: car.isPlayer,
      position: idx + 1,
      gapText,
    };
  });

  const carDots2D = cars.map((car) => {
    const pt = trackData.normalizePoint(car.x, car.z);
    return {
      id: car.id,
      x: pt.x,
      z: pt.z,
      color: car.primaryColor,
      isPlayer: car.isPlayer,
    };
  });

  const player = cars.find((c) => c.isPlayer) || cars[0];
  const playerStanding = standings.find((s) => s.isPlayer);

  const speedKmh = player.speed * 3.6;

  let gear = 1;
  if (player.vx * Math.sin(player.heading) + player.vz * Math.cos(player.heading) < -0.5) {
    gear = -1;
  } else if (speedKmh < 3) {
    gear = 0;
  } else if (speedKmh < 75) {
    gear = 1;
  } else if (speedKmh < 118) {
    gear = 2;
  } else if (speedKmh < 158) {
    gear = 3;
  } else if (speedKmh < 198) {
    gear = 4;
  } else if (speedKmh < 236) {
    gear = 5;
  } else if (speedKmh < 272) {
    gear = 6;
  } else if (speedKmh < 306) {
    gear = 7;
  } else {
    gear = 8;
  }

  const gearBands = [0, 75, 118, 158, 198, 236, 272, 306, 355];
  let rpmRatio = 0.22;
  if (gear >= 1) {
    const low = gearBands[gear - 1];
    const high = gearBands[gear];
    const bandProgress = Math.max(0, Math.min(1, (speedKmh - low) / (high - low)));
    rpmRatio = 0.42 + bandProgress * 0.56;
  } else if (gear === -1) {
    rpmRatio = 0.35 + Math.min(0.5, speedKmh / 80);
  } else {
    rpmRatio = 0.22 + player.throttle * 0.55;
  }

  const rpm = 4000 + rpmRatio * 9200;

  return {
    standings,
    carDots2D,
    playerFinished: player.finished,
    rpmRatio,
    playerThrottle: player.throttle,
    telemetry: {
      speedKmh,
      gear,
      rpm,
      rpmRatio,
      drsActive: player.drsActive,
      drsAvailable: player.drsAvailable,
      lap: player.lap,
      totalLaps: TOTAL_LAPS,
      currentLapTime: player.currentLapTime,
      bestLapTime: player.bestLapTime,
      totalTime: player.totalTime,
      position: playerStanding ? playerStanding.position : 1,
      totalCars: cars.length,
      offTrack: player.offTrack,
    },
  };
}
