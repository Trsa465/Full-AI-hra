import React, { useState } from 'react';
import './MainMenu.css';

export default function MainMenu({
  savedMaps = [],
  onSelectTrackToPlay,
  onOpenMapEditor,
}) {
  const [showTrackSelection, setShowTrackSelection] = useState(false);

  return (
    <div className="menu-screen">
      <div className="menu-panel">
        <div className="menu-header">
          <div className="menu-brand-row">
            <span className="menu-f1-badge">F1</span>
            <span className="menu-season-tag">GRAND PRIX 3D • ENGINE</span>
          </div>
          <h1 className="menu-title">
            {showTrackSelection ? 'VÝBĚR TRATI' : 'FORMULA RACING'}
          </h1>
          <p className="menu-subtitle">
            {showTrackSelection
              ? 'Vyber trať, na které chceš závodit.'
              : 'Okruhový závodní simulátor s fyzikálním modelem přítlaku, systémem DRS a vlastním editorem tratí.'}
          </p>
        </div>

        <nav className="menu-actions" aria-label="Hlavní nabídka">
          {showTrackSelection ? (
            <>
              <button
                type="button"
                className="track-select-back"
                onClick={() => setShowTrackSelection(false)}
              >
                ← Zpět do menu
              </button>
              <div className="track-selection-list">
                <button
                  type="button"
                  className="track-select-card primary"
                  onClick={() => onSelectTrackToPlay(null)}
                >
                  <span className="track-select-label">VÝCHOZÍ TRAŤ</span>
                  <span className="track-select-name">Základní okruh</span>
                  <span className="track-select-desc">
                    Standardní závodní okruh • 6 vozů • 3 kola
                  </span>
                  <span className="track-select-arrow">→</span>
                </button>
                {savedMaps.map((map) => (
                  <button
                    key={map.id || map.name}
                    type="button"
                    className="track-select-card"
                    onClick={() => onSelectTrackToPlay(map)}
                  >
                    <span className="track-select-label">VLASTNÍ TRAŤ</span>
                    <span className="track-select-name">{map.name}</span>
                    <span className="track-select-desc">
                      {map.trackPoints?.length || 0} bodů trati
                      {map.trackWidth ? ` • šířka ${map.trackWidth} m` : ''}
                    </span>
                    <span className="track-select-arrow">→</span>
                  </button>
                ))}
                {savedMaps.length === 0 && (
                  <p className="track-selection-empty">
                    Zatím nemáš uloženou vlastní trať. Vytvoříš ji v editoru map.
                  </p>
                )}
              </div>
            </>
          ) : (
            <>
              <button
                type="button"
                className="menu-card-btn primary"
                onClick={() => setShowTrackSelection(true)}
              >
                <div className="menu-card-accent" />
                <div className="menu-card-content">
                  <div className="menu-card-top">
                    <span className="menu-card-title">TESTOVACÍ ZÁVOD</span>
                    <span className="menu-card-pill active">HRÁT</span>
                  </div>
                  <span className="menu-card-desc">
                    Vyber výchozí nebo vlastní uloženou trať
                  </span>
                </div>
                <span className="menu-card-arrow">→</span>
              </button>

              <button
                type="button"
                className="menu-card-btn secondary"
                onClick={onOpenMapEditor}
              >
                <div className="menu-card-accent" />
                <div className="menu-card-content">
                  <div className="menu-card-top">
                    <span className="menu-card-title">EDITOR MAP</span>
                    <span className="menu-card-pill active">OTEVŘÍT</span>
                  </div>
                  <span className="menu-card-desc">
                    Kreslení trati, svodidla, okolí a knihovna 3D objektů
                  </span>
                </div>
                <span className="menu-card-arrow">→</span>
              </button>
            </>
          )}
        </nav>

        {!showTrackSelection && (
          <div className="menu-controls-box">
            <div className="menu-controls-heading">OVLÁDÁNÍ VOZU</div>
            <div className="menu-keys-grid">
              <div className="menu-key-item">
                <kbd>W</kbd> / <kbd>↑</kbd> <span>Plyn</span>
              </div>
              <div className="menu-key-item">
                <kbd>S</kbd> / <kbd>↓</kbd> <span>Brzda / Zpátečka</span>
              </div>
              <div className="menu-key-item">
                <kbd>A</kbd> <kbd>D</kbd> / <kbd>←</kbd> <kbd>→</kbd> <span>Řízení</span>
              </div>
              <div className="menu-key-item">
                <kbd>Shift</kbd> / <kbd>E</kbd> <span>DRS křídlo</span>
              </div>
              <div className="menu-key-item">
                <kbd>C</kbd> <span>Kamera</span>
              </div>
              <div className="menu-key-item">
                <kbd>R</kbd> <span>Návrat na trať</span>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}