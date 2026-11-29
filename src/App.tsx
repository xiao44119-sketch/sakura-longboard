import { useEffect, useRef } from 'react';
import { SakuraLongboardEngine } from './engine/Engine';
import { useGameStore } from './store/gameStore';
import { TitleScreen } from './ui/TitleScreen';
import { HudOverlay } from './ui/HudOverlay';
import { WardrobeDrawer } from './ui/WardrobeDrawer';
import { TouchSteerPad } from './ui/TouchSteerPad';

export function App() {
  const hostRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<SakuraLongboardEngine | null>(null);
  const started = useGameStore((s) => s.started);
  const hideAllUi = useGameStore((s) => s.hideAllUi);
  const setStarted = useGameStore((s) => s.setStarted);
  const setGameMode = useGameStore((s) => s.setGameMode);

  useEffect(() => {
    const el = hostRef.current;
    if (!el) return;
    const engine = new SakuraLongboardEngine(el);
    engineRef.current = engine;
    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  return (
    <div className="game-shell">
      <div className="canvas-host" ref={hostRef} />

      {started && !hideAllUi && (
        <TouchSteerPad
          onSteer={(v) => engineRef.current?.setTouchSteer(v)}
          onPush={(a) => engineRef.current?.setTouchPush(a)}
        />
      )}

      {!hideAllUi &&
        (!started ? (
          <TitleScreen
            onStart={(mode) => {
              setGameMode(mode);
              setStarted(true);
            }}
          />
        ) : (
          <HudOverlay
            onTriggerTrick={(id) => engineRef.current?.triggerTrick(id)}
            onTriggerLine={() => engineRef.current?.triggerSignatureLine()}
            onTriggerBail={() => engineRef.current?.triggerBail()}
            onActivateSkill={() => engineRef.current?.activateSkill()}
            onWarpBiome={(biomeId) => engineRef.current?.warpToBiome(biomeId)}
            onManualHold={(active) => engineRef.current?.setTouchManual(active)}
            onSlideHold={(active) => engineRef.current?.setTouchSlide(active)}
            onResume={() => engineRef.current?.resumeFromPause()}
            onReset={() => engineRef.current?.startNewRun()}
          />
        ))}

      {!hideAllUi && <WardrobeDrawer />}
    </div>
  );
}

export default App;
