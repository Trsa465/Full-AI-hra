import React, { useState, useCallback, useEffect } from 'react';
import RaceViewport, { CAMERA_MODES } from './components/RaceViewport';
import RaceHUD from './components/raceHUD';
import MainMenu from './components/MainMenu';
import TrackEditor, { MAPS_STORAGE_KEY } from './components/TrackEditor';

export default function App() {
  const [gameState, setGameState] = useState('menu');
  const [lightsCount, setLightsCount] = useState(0);
  const [cameraIndex, setCameraIndex] = useState(0);
  const [activeMapData, setActiveMapData] = useState(null);

  // Načtení uložených tratí při startu aplikace
  const [savedMaps, setSavedMaps] = useState(() => {
    try {
      const raw = localStorage.getItem(MAPS_STORAGE_KEY);
      const maps = raw ? JSON.parse(raw) : [];
      if (!Array.isArray(maps)) return [];

      const seenNames = new Set();
      return maps.filter((map) => {
        const name = typeof map?.name === 'string' ? map.name.trim().toLowerCase() : '';
        if (!name) return true;
        if (seenNames.has(name)) return false;
        seenNames.add(name);
        return true;
      });
    } catch {
      return [];
    }
  });

  // Automatické ukládání tratí přes useEffect do localStorage při každé změně
  useEffect(() => {
    try {
      localStorage.setItem(MAPS_STORAGE_KEY, JSON.stringify(savedMaps));
    } catch (err) {
      console.warn('Nepodařilo se uložit tratě do localStorage:', err);
    }
  }, [savedMaps]);

  const [resetSignal, setResetSignal] = useState(0);
  const [restartSignal, setRestartSignal] = useState(0);

  const [telemetry, setTelemetry] = useState({});
  const [standings, setStandings] = useState([]);
  const [trackPoints2D, setTrackPoints2D] = useState([]);
  const [carDots2D, setCarDots2D] = useState([]);

  useEffect(() => {
    if (gameState !== 'countdown') return;

    const timers = [];
    setLightsCount(0);

    for (let i = 1; i <= 5; i++) {
      const t = setTimeout(() => {
        setLightsCount(i);
      }, i * 700);
      timers.push(t);
    }

    const lightsOutDelay = 5 * 700 + 850 + Math.random() * 850;
    const goTimer = setTimeout(() => {
      setLightsCount(0);
      setGameState('racing');
    }, lightsOutDelay);
    timers.push(goTimer);

    return () => {
      timers.forEach((id) => clearTimeout(id));
    };
  }, [gameState]);

  // Spuštění závodu na vybrané trati (null = základní okruh, objekt = vlastní trať)
  const handleStartRaceOnTrack = useCallback((selectedMap = null) => {
    setActiveMapData(selectedMap);
    setRestartSignal((prev) => prev + 1);
    setGameState('countdown');
  }, []);

  const handleSaveMap = useCallback((mapPayload) => {
    setSavedMaps((prev) => [
      mapPayload,
      ...prev.filter((m) => m.name.toLowerCase() !== mapPayload.name.toLowerCase()),
    ]);
  }, []);

  const handleDeleteMap = useCallback((mapId) => {
    setSavedMaps((prev) => prev.filter((m) => m.id !== mapId));
  }, []);

  const handleOpenMapEditor = useCallback(() => {
    setGameState('editor');
  }, []);

  const handleRestartRace = useCallback(() => {
    setRestartSignal((prev) => prev + 1);
    setGameState('countdown');
  }, []);

  const handleReturnToMenu = useCallback(() => {
    setLightsCount(0);
    setGameState('menu');
  }, []);

  const handleCycleCamera = useCallback(() => {
    setCameraIndex((prev) => (prev + 1) % CAMERA_MODES.length);
  }, []);

  const handleResetCar = useCallback(() => {
    setResetSignal((prev) => prev + 1);
  }, []);

  const handleTelemetryUpdate = useCallback((stats) => {
    setTelemetry(stats.telemetry);
    setStandings(stats.standings);
    setCarDots2D(stats.carDots2D);
  }, []);

  const handlePlayerFinish = useCallback(() => {
    setGameState('finished');
  }, []);

  if (gameState === 'menu') {
    return (
      <MainMenu
        savedMaps={savedMaps}
        onSelectTrackToPlay={handleStartRaceOnTrack}
        onDeleteMap={handleDeleteMap}
        onOpenMapEditor={handleOpenMapEditor}
      />
    );
  }

  if (gameState === 'editor') {
    return (
      <TrackEditor
        savedMaps={savedMaps}
        onSaveMap={handleSaveMap}
        onDeleteMap={handleDeleteMap}
        onBackToMenu={handleReturnToMenu}
        onTestMap={handleStartRaceOnTrack}
      />
    );
  }

  return (
    <main>
      <RaceViewport
        gameState={gameState}
        cameraMode={CAMERA_MODES[cameraIndex]}
        resetSignal={resetSignal}
        restartSignal={restartSignal}
        activeMapData={activeMapData}
        onTrackReady={setTrackPoints2D}
        onTelemetryUpdate={handleTelemetryUpdate}
        onPlayerFinish={handlePlayerFinish}
        onCycleCamera={handleCycleCamera}
        onResetCar={handleResetCar}
      />

      <RaceHUD
        gameState={gameState}
        lightsCount={lightsCount}
        telemetry={telemetry}
        standings={standings}
        trackPoints2D={trackPoints2D}
        carDots2D={carDots2D}
        cameraMode={CAMERA_MODES[cameraIndex]}
        onRestartRace={handleRestartRace}
        onReturnToMenu={handleReturnToMenu}
        onCycleCamera={handleCycleCamera}
        onResetCar={handleResetCar}
      />
    </main>
  );
}