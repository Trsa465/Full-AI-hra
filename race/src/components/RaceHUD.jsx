import React from 'react';
import './RaceHUD.css';

function formatTime(seconds) {
  if (!Number.isFinite(seconds) || seconds <= 0) return '--:--.---';
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  const ms = Math.floor((seconds % 1) * 1000);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(ms).padStart(3, '0')}`;
}

export default function RaceHUD({
  gameState = 'menu',
  lightsCount = 0,
  telemetry = {},
  standings = [],
  trackPoints2D = [],
  carDots2D = [],
  cameraMode = 'T-Cam',
  onRestartRace,
  onReturnToMenu,
  onCycleCamera,
  onResetCar,
}) {
  if (gameState === 'menu') {
    return null;
  }

  const {
    speedKmh = 0,
    gear = 1,
    rpm = 4000,
    rpmRatio = 0.25,
    drsActive = false,
    drsAvailable = false,
    lap = 1,
    totalLaps = 3,
    currentLapTime = 0,
    bestLapTime = 0,
    totalTime = 0,
    position = 1,
    totalCars = 6,
    offTrack = false,
  } = telemetry;

  const polylinePoints = trackPoints2D
    .map((pt) => `${(pt.x * 160 + 10).toFixed(1)},${(pt.z * 160 + 10).toFixed(1)}`)
    .join(' ');

  const ledSegments = Array.from({ length: 15 }, (_, idx) => {
    const threshold = (idx + 1) / 15;
    const active = rpmRatio >= threshold;
    let colorClass = 'led-green';
    if (idx >= 10) colorClass = 'led-blue';
    else if (idx >= 5) colorClass = 'led-red';
    return { idx, active, colorClass };
  });

  return (
    <div className="hud-root">
      <header className="hud-topbar">
        <div className="hud-brand">
          <span className="hud-f1-badge">F1</span>
          <span className="hud-title">GRAND PRIX 3D</span>
        </div>

        <div className="hud-lap-box">
          <div className="hud-stat">
            <span className="hud-stat-label">POŘADÍ</span>
            <span className="hud-stat-value highlight">
              {position}
              <small>/{totalCars}</small>
            </span>
          </div>
          <div className="hud-divider" />
          <div className="hud-stat">
            <span className="hud-stat-label">KOLO</span>
            <span className="hud-stat-value">
              {Math.min(lap, totalLaps)}
              <small>/{totalLaps}</small>
            </span>
          </div>
          <div className="hud-divider" />
          <div className="hud-stat">
            <span className="hud-stat-label">AKTUÁLNÍ KOLO</span>
            <span className="hud-stat-value mono">{formatTime(currentLapTime)}</span>
          </div>
          <div className="hud-divider" />
          <div className="hud-stat">
            <span className="hud-stat-label">NEJLEPŠÍ KOLO</span>
            <span className="hud-stat-value mono best">{formatTime(bestLapTime)}</span>
          </div>
        </div>

        <div className="hud-controls">
          <button
            type="button"
            className="hud-btn"
            onClick={onCycleCamera}
            title="Přepnout kameru (klávesa C)"
          >
            Kamera: <strong>{cameraMode}</strong>
          </button>

          {gameState === 'racing' && (
            <button
              type="button"
              className="hud-btn warn"
              onClick={onResetCar}
              title="Vrátit vůz na trať (klávesa R)"
            >
              Trať [R]
            </button>
          )}

          <button
            type="button"
            className="hud-btn"
            onClick={onReturnToMenu}
            title="Návrat do hlavního menu"
          >
            Menu
          </button>
        </div>
      </header>

      {gameState === 'countdown' && (
        <div className="hud-lights-wrapper">
          <div className="hud-lights-gantry">
            {[1, 2, 3, 4, 5].map((column) => {
              const isLit = lightsCount >= column;
              return (
                <div key={column} className="hud-light-column">
                  <span className="hud-light-bulb off" />
                  <span className="hud-light-bulb off" />
                  <span className={`hud-light-bulb ${isLit ? 'red-on' : ''}`} />
                  <span className={`hud-light-bulb ${isLit ? 'red-on' : ''}`} />
                </div>
              );
            })}
          </div>
          <div className="hud-lights-caption">
            {lightsCount < 5 ? 'PŘIPRAVIT KE STARTU...' : 'ČEKEJTE NA ZHASNUTÍ SVĚTEL!'}
          </div>
        </div>
      )}

      {gameState === 'racing' && offTrack && (
        <div className="hud-offtrack-banner">
          MIMO TRAŤ — ZPĚT NA ASFALT NEBO STISKNI [R]
        </div>
      )}

      {standings.length > 0 && (
        <aside className="hud-standings">
          <div className="hud-panel-header">LIVE POŘADÍ</div>
          <ul className="hud-standings-list">
            {standings.map((driver) => (
              <li
                key={driver.id}
                className={`hud-driver-row ${driver.isPlayer ? 'is-player' : ''}`}
              >
                <span className="hud-driver-pos">{driver.position}</span>
                <span
                  className="hud-team-stripe"
                  style={{ backgroundColor: driver.color }}
                />
                <span className="hud-driver-name">{driver.name}</span>
                <span className="hud-driver-gap mono">{driver.gapText}</span>
              </li>
            ))}
          </ul>
        </aside>
      )}

      {trackPoints2D.length > 0 && (
        <div className="hud-minimap">
          <svg viewBox="0 0 180 180" className="hud-minimap-svg">
            <polygon
              points={polylinePoints}
              fill="none"
              stroke="rgba(255,255,255,0.22)"
              strokeWidth="8"
              strokeLinejoin="round"
            />
            <polygon
              points={polylinePoints}
              fill="none"
              stroke="#ffffff"
              strokeWidth="2.5"
              strokeLinejoin="round"
            />
            {carDots2D.map((dot) => (
              <circle
                key={dot.id}
                cx={dot.x * 160 + 10}
                cy={dot.z * 160 + 10}
                r={dot.isPlayer ? 5.2 : 3.8}
                fill={dot.isPlayer ? '#ff1e00' : dot.color}
                stroke="#ffffff"
                strokeWidth={dot.isPlayer ? 1.8 : 1}
              />
            ))}
          </svg>
        </div>
      )}

      <section className="hud-telemetry">
        <div className="hud-rpm-bar">
          {ledSegments.map((seg) => (
            <span
              key={seg.idx}
              className={`hud-led ${seg.colorClass} ${seg.active ? 'lit' : ''}`}
            />
          ))}
        </div>

        <div className="hud-telemetry-main">
          <div className="hud-speed-block">
            <span className="hud-speed-value mono">{Math.round(speedKmh)}</span>
            <span className="hud-speed-unit">KM/H</span>
          </div>

          <div className="hud-gear-block">
            <span className="hud-gear-label">STUPEŇ</span>
            <span className="hud-gear-value mono">
              {gear === 0 ? 'N' : gear === -1 ? 'R' : gear}
            </span>
          </div>

          <div className="hud-status-block">
            <div
              className={`hud-drs-badge ${
                drsActive ? 'drs-active' : drsAvailable ? 'drs-ready' : ''
              }`}
            >
              DRS
            </div>
            <div className="hud-rpm-text mono">{Math.round(rpm)} RPM</div>
          </div>
        </div>
      </section>

      {gameState === 'finished' && (
        <div className="hud-overlay">
          <div className="hud-modal">
            <div className="hud-modal-tag">ŠACHOVNICOVÁ VLAJKA • KONEC ZÁVODU</div>
            <h2 className="hud-modal-title">CÍLOVÉ POŘADÍ: {position}. MÍSTO</h2>

            <div className="hud-finish-summary">
              <div>
                <span>Celkový čas:</span>
                <strong className="mono">{formatTime(totalTime)}</strong>
              </div>
              <div>
                <span>Nejlepší kolo:</span>
                <strong className="mono">{formatTime(bestLapTime)}</strong>
              </div>
            </div>

            <div className="hud-finish-table">
              {standings.map((driver) => (
                <div
                  key={driver.id}
                  className={`hud-finish-row ${driver.isPlayer ? 'is-player' : ''}`}
                >
                  <span>#{driver.position}</span>
                  <span>{driver.name}</span>
                  <span className="mono">{driver.gapText}</span>
                </div>
              ))}
            </div>

            <div style={{ display: 'flex', gap: '10px', marginTop: '14px' }}>
              <button type="button" className="hud-primary-btn" onClick={onRestartRace}>
                ZÁVODIT ZNOVU
              </button>
              <button type="button" className="hud-btn" onClick={onReturnToMenu}>
                HLAVNÍ MENU
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}