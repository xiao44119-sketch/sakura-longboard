import { useEffect, useRef, useState } from 'react';
import { hudBridge } from '../engine/hudBridge';
import { STAGE_DEFS, STAGE_ORDER } from '../engine/physics/StageRegistry';
import {
  BIOME_DEFS,
  BIOME_ORDER,
  COMBAT_ITEM_DEFS,
  DANCING_TRICKS,
  FREESTYLE_TRICKS,
  TRICK_DEFS,
  type BiomeId,
  type CameraMode,
  type GameMode,
  type StageId,
  type TrickId,
} from '../engine/types';
import { useGameStore } from '../store/gameStore';

interface HudOverlayProps {
  onTriggerTrick: (id: TrickId) => void;
  onTriggerLine: () => void;
  onTriggerBail: () => void;
  onActivateSkill: () => void;
  onUseItem: () => void;
  onWarpBiome: (biomeId: BiomeId) => void;
  onSelectStage: (stageId: StageId, mode?: GameMode) => void;
  onExportGhost: (stageId: StageId) => string | null;
  onImportGhost: (code: string) => { ok: boolean; stageId?: StageId; timeSec?: number };
  onManualHold: (active: boolean) => void;
  onSlideHold: (active: boolean) => void;
  onResume: () => void;
  onReset: () => void;
}

const CAM_LABELS: Record<CameraMode, string> = {
  chase: '📷 追尾',
  side: '🎬 侧面',
  low: '👟 低机位',
  extreme: '🎢 极速',
};

const SPEED_RAYS = Array.from({ length: 28 }, (_, i) => {
  const angle = (i / 28) * Math.PI * 2 + (i % 2 === 0 ? 0.04 : -0.03);
  const inner = 34 + (i % 3) * 5;
  const outer = 68;
  return {
    x1: 50 + Math.cos(angle) * inner,
    y1: 50 + Math.sin(angle) * inner,
    x2: 50 + Math.cos(angle) * outer,
    y2: 50 + Math.sin(angle) * outer,
    w: i % 3 === 0 ? 0.55 : 0.32,
  };
});

function fmtTime(sec: number): string {
  const m = Math.floor(sec / 60);
  const r = sec - m * 60;
  return `${String(m).padStart(2, '0')}:${r.toFixed(2).padStart(5, '0')}`;
}

export function HudOverlay({
  onTriggerTrick,
  onTriggerLine,
  onTriggerBail,
  onActivateSkill,
  onUseItem,
  onWarpBiome,
  onSelectStage,
  onExportGhost,
  onImportGhost,
  onManualHold,
  onSlideHold,
  onResume,
  onReset,
}: HudOverlayProps) {
  const bestScore = useGameStore((s) => s.bestScore);
  const cameraMode = useGameStore((s) => s.cameraMode);
  const gameMode = useGameStore((s) => s.gameMode);
  const stageId = useGameStore((s) => s.stageId);
  const controlStyle = useGameStore((s) => s.controlStyle);
  const qualityMode = useGameStore((s) => s.qualityMode);
  const dockTab = useGameStore((s) => s.dockTab);
  const panelOpen = useGameStore((s) => s.panelOpen);
  const muted = useGameStore((s) => s.muted);
  const bgmEnabled = useGameStore((s) => s.bgmEnabled);
  const roomCode = useGameStore((s) => s.roomCode);
  const roomPeers = useGameStore((s) => s.roomPeers);
  const lastCallout = useGameStore((s) => s.lastCallout);
  const challengeResult = useGameStore((s) => s.challengeResult);
  const raceResult = useGameStore((s) => s.raceResult);

  const cycleCameraMode = useGameStore((s) => s.cycleCameraMode);
  const setGameMode = useGameStore((s) => s.setGameMode);
  const toggleControlStyle = useGameStore((s) => s.toggleControlStyle);
  const toggleQualityMode = useGameStore((s) => s.toggleQualityMode);
  const setDockTab = useGameStore((s) => s.setDockTab);
  const togglePanelOpen = useGameStore((s) => s.togglePanelOpen);
  const toggleMuted = useGameStore((s) => s.toggleMuted);
  const toggleBgm = useGameStore((s) => s.toggleBgm);
  const setCustomizerOpen = useGameStore((s) => s.setCustomizerOpen);
  const setRoomModalOpen = useGameStore((s) => s.setRoomModalOpen);

  const [showCallout, setShowCallout] = useState(false);
  const [ghostCopyMsg, setGhostCopyMsg] = useState('');
  const [ghostImportStr, setGhostImportStr] = useState('');

  useEffect(() => {
    if (!lastCallout) return;
    setShowCallout(true);
    const t = window.setTimeout(() => setShowCallout(false), 1500);
    return () => window.clearTimeout(t);
  }, [lastCallout]);

  // Direct DOM refs updated at 60fps with ZERO React re-renders
  const totalScoreRef = useRef<HTMLSpanElement>(null);
  const biomeRef = useRef<HTMLSpanElement>(null);
  const metaMidRef = useRef<HTMLSpanElement>(null);
  const metaRightRef = useRef<HTMLSpanElement>(null);
  const timerRef = useRef<HTMLSpanElement>(null);
  const nitroFillRef = useRef<HTMLDivElement>(null);
  const speedRef = useRef<HTMLSpanElement>(null);
  const gradeRef = useRef<HTMLSpanElement>(null);
  const stanceRef = useRef<HTMLSpanElement>(null);
  const leanDotRef = useRef<HTMLDivElement>(null);
  const nitroReadyRef = useRef<HTMLButtonElement>(null);
  const itemBtnRef = useRef<HTMLButtonElement>(null);
  const shieldChipRef = useRef<HTMLSpanElement>(null);
  const magnetChipRef = useRef<HTMLSpanElement>(null);
  const raceProgressBarRef = useRef<HTMLDivElement>(null);

  const speedLinesRef = useRef<SVGSVGElement>(null);
  const bulletVignetteRef = useRef<HTMLDivElement>(null);

  const singlePillRef = useRef<HTMLDivElement>(null);
  const whisperLiveTextRef = useRef<HTMLSpanElement>(null);
  const whisperCalloutWrapRef = useRef<HTMLSpanElement>(null);
  const comboInlineRef = useRef<HTMLSpanElement>(null);
  const comboFillRef = useRef<HTMLDivElement>(null);

  const beatLeftRef = useRef<HTMLDivElement>(null);
  const beatRightRef = useRef<HTMLDivElement>(null);
  const beatZoneRef = useRef<HTMLDivElement>(null);

  const showCalloutRef = useRef(false);
  showCalloutRef.current = showCallout;

  useEffect(() => {
    let raf = 0;
    const syncDom = () => {
      raf = requestAnimationFrame(syncDom);
      const gm = hudBridge.gameMode;
      const isRace = gm === 'time_trial' || gm === 'grand_prix' || gm === 'mp_race';

      if (biomeRef.current) {
        if (hudBridge.isCircuit) {
          const st = STAGE_DEFS[hudBridge.stageId];
          biomeRef.current.textContent =
            gm === 'mp_battle' ? `✨ 斗舞` : `🏁 L${hudBridge.currentLap}/${hudBridge.totalLaps}`;
          biomeRef.current.style.color = st.accent;
        } else {
          const bDef = BIOME_DEFS[hudBridge.biomeId];
          biomeRef.current.textContent = bDef.badge;
          biomeRef.current.style.color = bDef.accent;
        }
      }

      if (totalScoreRef.current) {
        if (isRace) {
          totalScoreRef.current.textContent = fmtTime(hudBridge.raceElapsedSec);
        } else {
          totalScoreRef.current.textContent = Math.round(hudBridge.totalScore).toLocaleString();
        }
      }

      if (metaMidRef.current) {
        if (gm === 'time_trial' && hudBridge.ghostActive) {
          const d = hudBridge.ghostDeltaSec;
          metaMidRef.current.textContent = `👻 ${d <= 0 ? '' : '+'}${d.toFixed(2)}s`;
          metaMidRef.current.style.color = d <= 0 ? '#16a34a' : '#ef4444';
        } else if (gm === 'grand_prix' || gm === 'mp_race') {
          const ord =
            hudBridge.raceRank === 1
              ? '🥇 1st'
              : hudBridge.raceRank === 2
              ? '🥈 2nd'
              : hudBridge.raceRank === 3
              ? '🥉 3rd'
              : `${hudBridge.raceRank}th`;
          metaMidRef.current.textContent = `${ord}/${hudBridge.totalRacers}`;
          metaMidRef.current.style.color = hudBridge.raceRank === 1 ? '#d97706' : '#4b4460';
        } else if (gm === 'mp_battle') {
          metaMidRef.current.textContent = `最强一条线 ${hudBridge.bestLineScore.toLocaleString()}`;
          metaMidRef.current.style.color = '#ff5ca8';
        } else {
          metaMidRef.current.textContent = `🌸 ${hudBridge.petalsCollected}`;
          metaMidRef.current.style.color = '#4b4460';
        }
      }

      if (metaRightRef.current) {
        if (isRace) {
          metaRightRef.current.textContent = `${Math.round(hudBridge.totalScore).toLocaleString()}分`;
        } else {
          metaRightRef.current.textContent = `${Math.round(hudBridge.distanceM)}m`;
        }
      }

      if (timerRef.current) {
        timerRef.current.textContent = `⏱ ${hudBridge.challengeTimeLeft.toFixed(1)}s`;
      }

      // Live Micro Race Progress Pins (Player + Ghost / NPCs / Multiplayer Friends)
      if (raceProgressBarRef.current) {
        if (isRace && hudBridge.racerPins.length > 0) {
          raceProgressBarRef.current.style.display = 'block';
          const pins = hudBridge.racerPins;
          while (raceProgressBarRef.current.children.length < pins.length) {
            const dot = document.createElement('div');
            dot.className = 'race-pin-dot';
            raceProgressBarRef.current.appendChild(dot);
          }
          for (let i = 0; i < raceProgressBarRef.current.children.length; i++) {
            const el = raceProgressBarRef.current.children[i] as HTMLDivElement;
            if (i < pins.length) {
              const pin = pins[i];
              el.style.display = 'block';
              el.style.left = `${(pin.progressNorm * 100).toFixed(1)}%`;
              el.style.background = pin.color;
              el.style.width = pin.isPlayer ? '9px' : '7px';
              el.style.height = pin.isPlayer ? '9px' : '7px';
              el.style.zIndex = pin.isPlayer ? '3' : '2';
            } else {
              el.style.display = 'none';
            }
          }
        } else {
          raceProgressBarRef.current.style.display = 'none';
        }
      }

      if (nitroFillRef.current) {
        nitroFillRef.current.style.width = `${hudBridge.nitroEnergy.toFixed(1)}%`;
        nitroFillRef.current.className = hudBridge.nitroActive
          ? 'slim-nitro-fill burning'
          : hudBridge.nitroEnergy >= 28
          ? 'slim-nitro-fill ready'
          : 'slim-nitro-fill';
      }

      if (speedRef.current) {
        speedRef.current.textContent = String(Math.round(hudBridge.speedKmh));
      }

      // Real Uphill / Downhill Grade indicator
      if (gradeRef.current) {
        const g = hudBridge.gradePct;
        if (Math.abs(g) >= 1.5) {
          gradeRef.current.style.display = 'inline';
          gradeRef.current.textContent =
            g > 0 ? `↗+${Math.round(g)}%` : `↘${Math.round(g)}%`;
          gradeRef.current.style.color = g > 0 ? '#ef4444' : '#0284c7';
        } else {
          gradeRef.current.style.display = 'none';
        }
      }

      if (stanceRef.current) {
        const label = hudBridge.isBailing
          ? '💥 摔倒'
          : hudBridge.isStopped
          ? '⏸ 刹停'
          : hudBridge.nitroActive
          ? '🔥 氮气'
          : hudBridge.bulletTimeActive
          ? '⏱️ 慢镜'
          : hudBridge.isGrinding
          ? hudBridge.grindStyle === 'boardslide'
            ? '⚡ 横板'
            : '⚡ 50-50'
          : hudBridge.isWallCarving
          ? '🧱 弯墙'
          : hudBridge.isSliding
          ? '🧤 漂移'
          : hudBridge.isRampAir
          ? '🚀 腾空'
          : hudBridge.onSand
          ? '🏖️ 沙地'
          : hudBridge.onIce
          ? '❄️ 冰面'
          : hudBridge.controlStyle === 'pro'
          ? '🎯 PRO'
          : hudBridge.isSwitch
          ? 'FAKIE'
          : 'REGULAR';
        stanceRef.current.textContent = label;
        stanceRef.current.className = hudBridge.isBailing
          ? 'mini-stance bail'
          : hudBridge.nitroActive
          ? 'mini-stance nitro'
          : hudBridge.isGrinding || hudBridge.bulletTimeActive
          ? 'mini-stance grind'
          : hudBridge.isSliding
          ? 'mini-stance slide'
          : hudBridge.isSwitch || hudBridge.controlStyle === 'pro'
          ? 'mini-stance switch'
          : 'mini-stance';
      }

      if (leanDotRef.current) {
        const pct = 50 + hudBridge.leanNorm * 44;
        leanDotRef.current.style.left = `${pct.toFixed(1)}%`;
      }

      if (nitroReadyRef.current) {
        const canFire = hudBridge.nitroEnergy >= (hudBridge.isRampAir ? 20 : 28);
        nitroReadyRef.current.style.opacity = canFire || hudBridge.nitroActive ? '1' : '0.45';
        nitroReadyRef.current.textContent = hudBridge.isRampAir
          ? '⏱️ E 慢镜'
          : hudBridge.nitroActive
          ? '🔥 喷射中'
          : '🔥 E 氮气';
        nitroReadyRef.current.className = hudBridge.nitroActive
          ? 'ink-btn mini-nitro-btn active'
          : canFire
          ? 'ink-btn mini-nitro-btn ready'
          : 'ink-btn mini-nitro-btn';
      }

      // Held Combat Item Button (only shown when holding an item in Grand Prix / MP Race!)
      if (itemBtnRef.current) {
        if (hudBridge.heldItem) {
          const def = COMBAT_ITEM_DEFS[hudBridge.heldItem];
          itemBtnRef.current.style.display = 'inline-flex';
          itemBtnRef.current.textContent = `${def.icon} ${def.zhName} [T]`;
          itemBtnRef.current.style.borderColor = def.color;
        } else {
          itemBtnRef.current.style.display = 'none';
        }
      }

      if (shieldChipRef.current) {
        shieldChipRef.current.style.display = hudBridge.hasShield ? 'inline-flex' : 'none';
      }
      if (magnetChipRef.current) {
        if (hudBridge.magnetLeft > 0.05) {
          magnetChipRef.current.style.display = 'inline-flex';
          magnetChipRef.current.textContent = `🧲 ${hudBridge.magnetLeft.toFixed(0)}s`;
        } else {
          magnetChipRef.current.style.display = 'none';
        }
      }

      if (speedLinesRef.current) {
        speedLinesRef.current.style.opacity = (hudBridge.speedLineIntensity * 0.72).toFixed(3);
      }
      if (bulletVignetteRef.current) {
        bulletVignetteRef.current.style.opacity = hudBridge.bulletTimeActive ? '1' : '0';
      }

      // SINGLE ultra-compact whisper pill right below Score!
      // Priority: Incoming Threat Alert -> Live Pro Multi-Key Step Cue -> Trick Callout / Live Flow Combo
      const hasThreat = hudBridge.incomingThreat;
      const hasProPrompt = Boolean(hudBridge.proPromptText);
      const hasLiveCombo = hudBridge.comboScore > 0;
      if (singlePillRef.current) {
        const visible = hasThreat || hasProPrompt || showCalloutRef.current || hasLiveCombo;
        singlePillRef.current.style.opacity = visible ? '1' : '0';
        singlePillRef.current.style.transform = visible ? 'translateY(0)' : 'translateY(-4px)';
        singlePillRef.current.style.borderColor = hasThreat
          ? '#ef4444'
          : hasProPrompt
          ? '#fbbf24'
          : 'rgba(255, 255, 255, 0.22)';
      }
      if (whisperLiveTextRef.current) {
        if (hasThreat) {
          whisperLiveTextRef.current.style.display = 'inline';
          whisperLiveTextRef.current.textContent = hudBridge.incomingThreatLabel;
          whisperLiveTextRef.current.style.color = '#fca5a5';
        } else if (hasProPrompt) {
          whisperLiveTextRef.current.style.display = 'inline';
          whisperLiveTextRef.current.textContent = hudBridge.proPromptText;
          whisperLiveTextRef.current.style.color = '#fde047';
        } else {
          whisperLiveTextRef.current.style.display = 'none';
        }
      }
      if (whisperCalloutWrapRef.current) {
        whisperCalloutWrapRef.current.style.display =
          hasThreat || hasProPrompt ? 'none' : 'inline-flex';
      }
      if (comboInlineRef.current) {
        comboInlineRef.current.textContent =
          !hasThreat && !hasProPrompt && hasLiveCombo
            ? `×${hudBridge.comboMultiplier} · ${hudBridge.comboScore.toLocaleString()}`
            : '';
      }
      if (comboFillRef.current) {
        const pct = hasProPrompt
          ? hudBridge.proPromptProgress * 100
          : hudBridge.comboTimerNorm * 100;
        comboFillRef.current.style.width = `${pct.toFixed(1)}%`;
      }

      const p = hudBridge.beatPhase;
      if (beatLeftRef.current) beatLeftRef.current.style.left = `${(p * 50).toFixed(1)}%`;
      if (beatRightRef.current) beatRightRef.current.style.left = `${(100 - p * 50).toFixed(1)}%`;
      if (beatZoneRef.current) {
        const s = 1 + hudBridge.beatPulse * 0.22;
        beatZoneRef.current.style.transform = `scaleX(${s.toFixed(2)})`;
      }
    };
    raf = requestAnimationFrame(syncDom);
    return () => cancelAnimationFrame(raf);
  }, []);

  const visibleTricks = dockTab === 'dancing' ? DANCING_TRICKS : FREESTYLE_TRICKS;

  const handleNextStage = () => {
    const idx = STAGE_ORDER.indexOf(stageId);
    const next = STAGE_ORDER[(idx + 1) % STAGE_ORDER.length];
    onSelectStage(next, gameMode);
  };

  return (
    <div className="hud-layer">
      {/* FULLSCREEN ANIME RADIAL SPEED LINES */}
      <svg
        ref={speedLinesRef}
        className="speed-lines-overlay"
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        style={{ opacity: 0 }}
      >
        {SPEED_RAYS.map((r, i) => (
          <line
            key={i}
            x1={r.x1}
            y1={r.y1}
            x2={r.x2}
            y2={r.y2}
            stroke={i % 2 === 0 ? '#ffffff' : '#bae6fd'}
            strokeWidth={r.w}
            strokeLinecap="round"
          />
        ))}
      </svg>

      {/* SUBTLE AIR BULLET-TIME SLOW-MO VIGNETTE */}
      <div ref={bulletVignetteRef} className="bullet-vignette" style={{ opacity: 0 }} />

      {/* TOP-CENTER: Slim Score/Lap/Timer Bar + Micro Race Pins + SINGLE Compact Whisper Pill */}
      <div className="top-center-stack">
        <div className="slim-score-bar">
          <span className="slim-biome-badge" ref={biomeRef}>
            🌸 樱花海岸
          </span>
          <span className="slim-sep">·</span>
          <span className="slim-score-num" ref={totalScoreRef}>
            0
          </span>
          <span className="slim-sep">·</span>
          <span className="slim-meta" ref={metaMidRef}>
            🌸 0
          </span>
          <span className="slim-sep">·</span>
          <span className="slim-meta" ref={metaRightRef}>
            0m
          </span>
          {(gameMode === 'challenge' || gameMode === 'mp_battle') && (
            <>
              <span className="slim-sep">·</span>
              <span className="slim-timer" ref={timerRef}>
                ⏱ 60.0s
              </span>
            </>
          )}
          <div className="slim-nitro-track">
            <div className="slim-nitro-fill" ref={nitroFillRef} style={{ width: '60%' }} />
          </div>
        </div>

        {/* Ultra-slim Race Progress Pin Track (only in Circuit Races!) */}
        <div
          className="race-progress-strip"
          ref={raceProgressBarRef}
          style={{ display: 'none' }}
        />

        {/* ONLY ONE single compact whisper pill directly under score */}
        <div className="single-trick-whisper" ref={singlePillRef} style={{ opacity: 0 }}>
          <div className="whisper-row">
            <span
              className="whisper-name"
              ref={whisperLiveTextRef}
              style={{ display: 'none' }}
            />
            <span
              ref={whisperCalloutWrapRef}
              style={{ display: 'inline-flex', alignItems: 'baseline', gap: 6 }}
            >
              {lastCallout && showCallout ? (
                <>
                  <span className="whisper-name" style={{ color: lastCallout.color }}>
                    {lastCallout.zhName}
                  </span>
                  {lastCallout.points > 0 && (
                    <span className="whisper-pts">+{lastCallout.points}</span>
                  )}
                  {lastCallout.rating === 'PERFECT' && <span className="whisper-beat">✨</span>}
                </>
              ) : (
                <span className="whisper-name" style={{ color: '#ff6ba9' }}>
                  FLOW 连招
                </span>
              )}
            </span>
            <span className="whisper-combo" ref={comboInlineRef} />
          </div>
          <div className="whisper-bar-track">
            <div className="whisper-bar-fill" ref={comboFillRef} />
          </div>
        </div>
      </div>

      {/* TOP-LEFT: Active Multiplayer Room Pill (100% zero overlap with center score strip!) */}
      {roomCode && (
        <div className="top-left-mini">
          <button
            className="ink-btn mini-icon-btn"
            style={{ background: '#c7f9ff' }}
            onClick={() => setRoomModalOpen(true)}
            title="联机房间状态"
          >
            🌐 #{roomCode} ({roomPeers.length || 1})
          </button>
        </div>
      )}

      {/* TOP-RIGHT: Minimal unobtrusive icon pills */}
      <div className="top-right-mini">
        <button className="ink-btn mini-icon-btn" onClick={cycleCameraMode} title="切换4种镜头 (C)">
          {CAM_LABELS[cameraMode]}
        </button>
        <button
          className="ink-btn mini-icon-btn"
          onClick={() => setCustomizerOpen(true)}
          title="长板工坊 & 滑手定制"
        >
          🛹
        </button>
        <button
          className="ink-btn mini-icon-btn"
          style={{ background: panelOpen ? '#ffe066' : undefined }}
          onClick={togglePanelOpen}
          title="招式表 / 选关 / 操控流派 / 暂停 (TAB 或 ESC)"
        >
          📋 菜单 (TAB)
        </button>
      </div>

      {/* BOTTOM-LEFT: Compact Speed + Grade + Stance + Nitro + Held Combat Item */}
      <div className="bottom-left-mini">
        <div className="mini-speed-pill">
          <span className="mini-speed-val" ref={speedRef}>
            44
          </span>
          <span className="mini-speed-unit">km/h</span>
          <span className="mini-grade" ref={gradeRef} style={{ display: 'none' }} />
          <span className="mini-stance" ref={stanceRef}>
            REGULAR
          </span>
          <div className="mini-lean-bar">
            <div className="mini-lean-dot" ref={leanDotRef} />
          </div>
        </div>

        <button
          ref={nitroReadyRef}
          className="ink-btn mini-nitro-btn ready"
          onClick={onActivateSkill}
          title="地面按E氮气喷射 / 空中按E子弹时间慢动作"
        >
          🔥 E 氮气
        </button>

        <button
          ref={itemBtnRef}
          className="ink-btn mini-item-btn"
          style={{ display: 'none' }}
          onClick={onUseItem}
          title="右键 或 T 释放竞速道具"
        />

        <span ref={shieldChipRef} className="mini-powerup-chip shield" style={{ display: 'none' }}>
          🛡️ 护盾
        </span>
        <span ref={magnetChipRef} className="mini-powerup-chip magnet" style={{ display: 'none' }}>
          🧲 8s
        </span>
      </div>

      {/* BOTTOM-CENTER: Razor-slim Beat Pulse Bar + subtle micro hint */}
      <div className="bottom-center-mini">
        <div className="slim-beat-bar" title="112 BPM 节拍条">
          <div className="beat-center-zone" ref={beatZoneRef} />
          <div className="beat-pulse-L" ref={beatLeftRef} />
          <div className="beat-pulse-R" ref={beatRightRef} />
        </div>
        <div className="micro-hint-line">
          <span>
            {controlStyle === 'pro'
              ? '🎯 硬核流：J→K 交叉步 · A/D+J+K 搓Bigspin · SPACE+F 小鲤鱼 · 右键/T 放道具 · TAB 菜单'
              : '⚡ 爽玩流：E 氮气/慢镜 · 右键/T 放道具 · 滑杆自动50-50 · C 切极速视角 · TAB 选关/切换硬核'}
          </span>
        </div>
      </div>

      {/* HOTKEY-WOKEN (TAB/ESC) OR STOP-TRIGGERED FULL CONTROL, STAGE & PRO COMBO PANEL */}
      {panelOpen && !challengeResult && !raceResult && (
        <div className="control-panel-backdrop" onClick={onResume}>
          <div className="ink-card control-panel-card" onClick={(e) => e.stopPropagation()}>
            <div className="control-panel-head">
              <div>
                <div
                  style={{
                    fontSize: 11,
                    fontWeight: 900,
                    color: '#6b6384',
                    letterSpacing: '0.08em',
                  }}
                >
                  SAKURA ODYSSEY V4.0 · BEST {bestScore.toLocaleString()}
                </div>
                <h3 style={{ margin: '2px 0 0', fontSize: 18, fontWeight: 900 }}>
                  🛹 选关闯关 · 招式流派 & 联机设置
                </h3>
              </div>
              <button
                className="ink-btn primary"
                style={{ padding: '8px 16px', fontSize: 13 }}
                onClick={onResume}
              >
                ▶ 继续滑行
              </button>
            </div>

            {/* V4.0 Stage & Mode Quick Switcher */}
            <div className="panel-biome-row">
              <span className="panel-row-label">🏁 环形闯关</span>
              {STAGE_ORDER.map((sid) => {
                const st = STAGE_DEFS[sid];
                return (
                  <button
                    key={sid}
                    className={`ink-btn biome-warp-btn ${
                      gameMode !== 'cruise' && gameMode !== 'challenge' && stageId === sid
                        ? 'primary'
                        : ''
                    }`}
                    onClick={() => {
                      const targetMode =
                        gameMode === 'cruise' || gameMode === 'challenge'
                          ? 'grand_prix'
                          : gameMode;
                      onSelectStage(sid, targetMode);
                      onResume();
                    }}
                  >
                    {st.badge}
                  </button>
                );
              })}
            </div>

            {/* Settings & Mode Row */}
            <div className="panel-settings-row">
              <button
                className="ink-btn panel-chip"
                style={{
                  background: controlStyle === 'pro' ? '#fde047' : '#d8fcff',
                }}
                onClick={toggleControlStyle}
              >
                {controlStyle === 'pro' ? '🎯 硬核搓招 (×1.6分)' : '⚡ 爽玩流 (一键)'}
              </button>
              <button
                className="ink-btn panel-chip"
                style={{ background: gameMode === 'time_trial' ? '#e0f2fe' : undefined }}
                onClick={() => {
                  onSelectStage(stageId, 'time_trial');
                  onResume();
                }}
              >
                👻 影子计时
              </button>
              <button
                className="ink-btn panel-chip"
                style={{ background: gameMode === 'grand_prix' ? '#ffe066' : undefined }}
                onClick={() => {
                  onSelectStage(stageId, 'grand_prix');
                  onResume();
                }}
              >
                🏆 NPC道具赛
              </button>
              <button
                className="ink-btn panel-chip"
                style={{ background: '#c7f9ff' }}
                onClick={() => {
                  onResume();
                  setRoomModalOpen(true);
                }}
              >
                🌐 开黑联机
              </button>
              <button
                className="ink-btn panel-chip"
                onClick={() => {
                  setGameMode('cruise');
                  onResume();
                }}
              >
                🌸 无尽巡航
              </button>
              <button className="ink-btn panel-chip" onClick={toggleQualityMode}>
                {qualityMode === 'cinema' ? '✨ 电影画质' : '⚡ 轻量'}
              </button>
              <button className="ink-btn panel-chip" onClick={toggleBgm}>
                {bgmEnabled ? '🎵 BGM开' : '🔇 BGM关'}
              </button>
              <button className="ink-btn panel-chip" onClick={toggleMuted}>
                {muted ? '🔇 静音' : '🔊 音效'}
              </button>
              <button
                className="ink-btn panel-chip"
                onClick={() => {
                  onReset();
                  onResume();
                }}
              >
                ↺ 重来(R)
              </button>
            </div>

            {/* Endless Mode Biome Warp Row */}
            {(gameMode === 'cruise' || gameMode === 'challenge') && (
              <div className="panel-biome-row">
                <span className="panel-row-label">🗺️ 地貌传送</span>
                {BIOME_ORDER.map((bid) => {
                  const def = BIOME_DEFS[bid];
                  return (
                    <button
                      key={bid}
                      className="ink-btn biome-warp-btn"
                      style={{ borderColor: def.accent }}
                      onClick={() => onWarpBiome(bid)}
                    >
                      {def.badge}
                    </button>
                  );
                })}
              </div>
            )}

            {/* Tabbed 14-Trick Interactive Dock (shows Pro multi-key formulas when Pro mode is ON!) */}
            <div className="panel-tabs-row">
              <button
                className={`ink-btn tab-pill ${dockTab === 'dancing' ? 'active' : ''}`}
                onClick={() => setDockTab('dancing')}
              >
                🩰 走板 Dancing (6招)
              </button>
              <button
                className={`ink-btn tab-pill ${dockTab === 'freestyle' ? 'active' : ''}`}
                onClick={() => setDockTab('freestyle')}
              >
                🔥 平花 & 空翻 (8招)
              </button>
              <button className="ink-btn tab-pill line-btn" onClick={onTriggerLine}>
                ✨ Q 一键一条线
              </button>
              <button className="ink-btn tab-pill nitro-pill" onClick={onActivateSkill}>
                🔥 E 氮气/慢镜
              </button>
            </div>

            <div className="panel-trick-grid">
              {visibleTricks.map((id) => {
                const def = TRICK_DEFS[id];
                return (
                  <button
                    key={id}
                    className="ink-btn trick-btn"
                    onClick={() => onTriggerTrick(id)}
                  >
                    <span className="trick-btn-key">
                      {controlStyle === 'pro' ? def.proHint : def.keyLabel}
                    </span>
                    <span className="trick-btn-zh">{def.zhName}</span>
                  </button>
                );
              })}
              <button
                className="ink-btn trick-btn accent-slide"
                onMouseDown={() => onSlideHold(true)}
                onMouseUp={() => onSlideHold(false)}
                onMouseLeave={() => onSlideHold(false)}
                onTouchStart={() => onSlideHold(true)}
                onTouchEnd={() => onSlideHold(false)}
              >
                <span className="trick-btn-key">SHIFT</span>
                <span className="trick-btn-zh">科尔曼漂移</span>
              </button>
              <button
                className="ink-btn trick-btn accent-manual"
                onMouseDown={() => onManualHold(true)}
                onMouseUp={() => onManualHold(false)}
                onMouseLeave={() => onManualHold(false)}
                onTouchStart={() => onManualHold(true)}
                onTouchEnd={() => onManualHold(false)}
              >
                <span className="trick-btn-key">SPACE</span>
                <span className="trick-btn-zh">翘板 / 跳杆</span>
              </button>
              <button
                className="ink-btn trick-btn"
                style={{ background: '#fee2e2' }}
                onClick={onTriggerBail}
              >
                <span className="trick-btn-key">Z</span>
                <span className="trick-btn-zh">💥 翻车摔倒</span>
              </button>
            </div>

            {/* Quick Ghost Import Row */}
            <div className="ghost-import-row">
              <input
                className="ink-input"
                style={{ fontSize: 11.5, padding: '5px 9px' }}
                value={ghostImportStr}
                onChange={(e) => setGhostImportStr(e.target.value)}
                placeholder="粘贴好友影子挑战码 (SKG4:...) 直接和 TA 的虚影赛跑"
              />
              <button
                className="ink-btn panel-chip"
                onClick={() => {
                  const res = onImportGhost(ghostImportStr);
                  setGhostCopyMsg(res.ok ? '✅ 已加载好友影子!' : '❌ 挑战码无效');
                  if (res.ok) onResume();
                }}
              >
                👻 挑战影子
              </button>
              {ghostCopyMsg && (
                <span style={{ fontSize: 11, fontWeight: 800, color: '#ff5c99' }}>
                  {ghostCopyMsg}
                </span>
              )}
            </div>
          </div>
        </div>
      )}

      {/* V4.0 CIRCUIT RACE / GHOST TIME TRIAL / NPC GRAND PRIX / MP STYLE BATTLE FINISH MODAL */}
      {raceResult && (
        <div className="challenge-modal-backdrop">
          <div className="ink-card challenge-modal race-finish-modal">
            <div className="rank-stamp">
              {raceResult.mode === 'grand_prix' ||
              raceResult.mode === 'mp_race' ||
              raceResult.mode === 'mp_battle'
                ? `#${raceResult.rank}`
                : raceResult.medal === 'GOLD'
                ? '🥇'
                : raceResult.medal === 'SILVER'
                ? '🥈'
                : raceResult.medal === 'BRONZE'
                ? '🥉'
                : '🏁'}
            </div>
            <h2 style={{ margin: '6px 0 2px', fontSize: 22, fontWeight: 900 }}>
              {raceResult.stageName}
            </h2>
            {raceResult.mode === 'mp_battle' ? (
              <div style={{ fontSize: 30, fontWeight: 900, color: '#ff5c99', margin: '6px 0 10px' }}>
                {raceResult.totalScore.toLocaleString()} pts
                <div style={{ fontSize: 13, color: '#5b5470' }}>
                  ✨ 最强单次一条线：{raceResult.bestLineScore.toLocaleString()} pts
                </div>
              </div>
            ) : (
              <div style={{ fontSize: 34, fontWeight: 900, color: '#ff5c99', margin: '4px 0 8px' }}>
                {fmtTime(raceResult.timeSec)}
                {raceResult.isNewPb && (
                  <span className="pb-pill" style={{ marginLeft: 8, verticalAlign: 'middle' }}>
                    🎉 新纪录 · 已生成虚影!
                  </span>
                )}
              </div>
            )}

            {/* Podium Standings Table */}
            {raceResult.standings.length > 0 && (
              <div className="standings-list">
                {raceResult.standings.map((row, idx) => (
                  <div
                    key={row.id}
                    className={`standings-row ${row.isPlayer ? 'me' : ''}`}
                  >
                    <span className="standings-pos">
                      {idx === 0 ? '🥇' : idx === 1 ? '🥈' : idx === 2 ? '🥉' : `#${idx + 1}`}
                    </span>
                    <span className="swatch-dot" style={{ background: row.color, width: 11, height: 11 }} />
                    <span style={{ flex: 1, textAlign: 'left', fontWeight: 800 }}>
                      {row.name}
                    </span>
                    <span style={{ fontWeight: 900, fontVariantNumeric: 'tabular-nums' }}>
                      {raceResult.mode === 'mp_battle'
                        ? `${(row.score ?? 0).toLocaleString()}分 (线 ${(row.bestLineScore ?? 0).toLocaleString()})`
                        : row.finishTimeSec
                        ? fmtTime(row.finishTimeSec)
                        : '--'}
                    </span>
                  </div>
                ))}
              </div>
            )}

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, justifyContent: 'center', marginTop: 14 }}>
              <button className="ink-btn primary" style={{ padding: '10px 18px' }} onClick={onReset}>
                {raceResult.mode === 'time_trial' ? '👻 挑战自己的虚影' : '↺ 再跑一局'}
              </button>
              <button
                className="ink-btn"
                style={{ padding: '10px 16px', background: '#ffe066' }}
                onClick={handleNextStage}
              >
                ▶ 下一关赛道
              </button>
              {raceResult.mode === 'time_trial' && (
                <button
                  className="ink-btn"
                  style={{ padding: '10px 14px' }}
                  onClick={() => {
                    const code = onExportGhost(raceResult.stageId);
                    if (code) {
                      navigator.clipboard?.writeText(code).catch(() => {});
                      setGhostCopyMsg('✅ 影子码已复制!');
                    }
                  }}
                >
                  {ghostCopyMsg || '📋 复制影子挑战码'}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 60s Flow Challenge Rank Modal */}
      {challengeResult && (
        <div className="challenge-modal-backdrop">
          <div className="ink-card challenge-modal">
            <div className="rank-stamp">{challengeResult.rank}</div>
            <h2 style={{ margin: '6px 0 4px', fontSize: 24, fontWeight: 900 }}>
              60 秒海岸大冒险挑战结算
            </h2>
            <div style={{ fontSize: 38, fontWeight: 900, color: '#ff5c99', marginBottom: 14 }}>
              {challengeResult.score.toLocaleString()} pts
            </div>
            <div className="challenge-stats-grid">
              <div>
                <span>最高倍率</span>
                <b>×{challengeResult.bestMultiplier}</b>
              </div>
              <div>
                <span>樱花花瓣</span>
                <b>🌸 {challengeResult.petalsCollected}</b>
              </div>
              <div>
                <span>达成一条线</span>
                <b>✨ {challengeResult.linesCompleted}</b>
              </div>
              <div>
                <span>滑行距离</span>
                <b>{challengeResult.distanceM} m</b>
              </div>
            </div>
            <div style={{ display: 'flex', gap: 10, justifyContent: 'center', marginTop: 18 }}>
              <button className="ink-btn primary" style={{ padding: '12px 24px' }} onClick={onReset}>
                ↺ 再挑战一局
              </button>
              <button
                className="ink-btn"
                style={{ padding: '12px 20px' }}
                onClick={() => setGameMode('cruise')}
              >
                🌊 切自由巡航
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
