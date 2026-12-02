import { useEffect, useRef } from 'react';
import { SakuraLongboardEngine } from './engine/Engine';
import { useGameStore } from './store/gameStore';
import { TitleScreen } from './ui/TitleScreen';
import { HudOverlay } from './ui/HudOverlay';
import { WardrobeDrawer } from './ui/WardrobeDrawer';
import { TouchSteerPad } from './ui/TouchSteerPad';
import { RoomModal } from './ui/RoomModal';

export function App() {
  const hostRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<SakuraLongboardEngine | null>(null);
  const started = useGameStore((s) => s.started);
  const hideAllUi = useGameStore((s) => s.hideAllUi);
  const setStarted = useGameStore((s) => s.setStarted);
  const setGameMode = useGameStore((s) => s.setGameMode);
  const setStageId = useGameStore((s) => s.setStageId);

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
            onStart={(mode, stageId) => {
              if (stageId) setStageId(stageId);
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
            onUseItem={() => engineRef.current?.useCombatItem()}
            onWarpBiome={(biomeId) => engineRef.current?.warpToBiome(biomeId)}
            onSelectStage={(stageId, mode) => {
              setStageId(stageId);
              if (mode) setGameMode(mode);
              engineRef.current?.startNewRun(mode, stageId);
            }}
            onExportGhost={(stageId) => engineRef.current?.exportBestGhostCode(stageId) ?? null}
            onImportGhost={(code) =>
              engineRef.current?.importGhostCode(code) ?? { ok: false }
            }
            onManualHold={(active) => engineRef.current?.setTouchManual(active)}
            onSlideHold={(active) => engineRef.current?.setTouchSlide(active)}
            onResume={() => engineRef.current?.resumeFromPause()}
            onReset={() => engineRef.current?.startNewRun()}
          />
        ))}

      {!hideAllUi && <WardrobeDrawer />}

      {!hideAllUi && (
        <RoomModal
          onJoinRoom={(code, nickname, mode, stageId) =>
            engineRef.current?.joinMultiplayerRoom(code, nickname, mode, stageId) ?? code
          }
          onLeaveRoom={() => engineRef.current?.leaveMultiplayerRoom()}
        />
      )}
    </div>
  );
}

export default App;
