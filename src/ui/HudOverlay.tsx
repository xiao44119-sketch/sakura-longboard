import { useEffect, useRef, useState } from 'react';
import { hudBridge } from '../engine/hudBridge';
import {
  BIOME_DEFS,
  BIOME_ORDER,
  DANCING_TRICKS,
  FREESTYLE_TRICKS,
  TRICK_DEFS,
  type BiomeId,
  type CameraMode,
  type TrickId,
} from '../engine/types';
import { useGameStore } from '../store/gameStore';

interface HudOverlayProps {
  onTriggerTrick: (id: TrickId) => void;
  onTriggerLine: () => void;
  onTriggerBail: () => void;
  onActivateSkill: () => void;
  onWarpBiome: (biomeId: BiomeId) => void;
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

// Precomputed radial anime speed line rays around screen perimeter (zero runtime layout cost!)
const SPEED_RAYS = Array.from({ length: 28 }, (_, i) => {
  const angle = (i / 28) * Math.PI * 2 + (i % 2 === 0 ? 0.04 : -0.03);
  const inner = 34 + (i % 3) * 5;
  const outer = 68;
  const x1 = 50 + Math.cos(angle) * inner;
  const y1 = 50 + Math.sin(angle) * inner;
  const x2 = 50 + Math.cos(angle) * outer;
  const y2 = 50 + Math.sin(angle) * outer;
  return { x1, y1, x2, y2, w: i % 3 === 0 ? 0.55 : 0.32 };
});

/**
 * V3.0 Ultra-Clean Minimal Cinema HUD:
 * - Preserves unobstructed skater view: Top-center slim Score + Biome + 4px Nitro strip + AT MOST ONE tiny whisper tag underneath!
 * - Radial Anime Speed Lines & Bullet-Time vignette driven via direct DOM refs at 60fps (zero React re-renders).
 * - Full Trick Dock, Biome Teleport Warps & Settings stay hidden until Tab/Esc or full Brake Stop!
 */
export function HudOverlay({
  onTriggerTrick,
  onTriggerLine,
  onTriggerBail,
  onActivateSkill,
  onWarpBiome,
  onManualHold,
  onSlideHold,
  onResume,
  onReset,
}: HudOverlayProps) {
  const bestScore = useGameStore((s) => s.bestScore);
  const cameraMode = useGameStore((s) => s.cameraMode);
  const gameMode = useGameStore((s) => s.gameMode);
  const qualityMode = useGameStore((s) => s.qualityMode);
  const dockTab = useGameStore((s) => s.dockTab);
  const panelOpen = useGameStore((s) => s.panelOpen);
  const muted = useGameStore((s) => s.muted);
  const bgmEnabled = useGameStore((s) => s.bgmEnabled);
  const lastCallout = useGameStore((s) => s.lastCallout);
  const challengeResult = useGameStore((s) => s.challengeResult);

  const cycleCameraMode = useGameStore((s) => s.cycleCameraMode);
  const setGameMode = useGameStore((s) => s.setGameMode);
  const toggleQualityMode = useGameStore((s) => s.toggleQualityMode);
  const setDockTab = useGameStore((s) => s.setDockTab);
  const togglePanelOpen = useGameStore((s) => s.togglePanelOpen);
  const toggleMuted = useGameStore((s) => s.toggleMuted);
  const toggleBgm = useGameStore((s) => s.toggleBgm);
  const setCustomizerOpen = useGameStore((s) => s.setCustomizerOpen);

  const [showCallout, setShowCallout] = useState(false);

  useEffect(() => {
    if (!lastCallout) return;
    setShowCallout(true);
    const t = window.setTimeout(() => setShowCallout(false), 1500);
    return () => window.clearTimeout(t);
  }, [lastCallout]);

  // Direct DOM refs updated at 60fps without React re-renders
  const totalScoreRef = useRef<HTMLSpanElement>(null);
  const biomeRef = useRef<HTMLSpanElement>(null);
  const distanceRef = useRef<HTMLSpanElement>(null);
  const petalsRef = useRef<HTMLSpanElement>(null);
  const timerRef = useRef<HTMLSpanElement>(null);
  const nitroFillRef = useRef<HTMLDivElement>(null);
  const speedRef = useRef<HTMLSpanElement>(null);
  const stanceRef = useRef<HTMLSpanElement>(null);
  const leanDotRef = useRef<HTMLDivElement>(null);
  const nitroReadyRef = useRef<HTMLButtonElement>(null);
  const shieldChipRef = useRef<HTMLSpanElement>(null);
  const magnetChipRef = useRef<HTMLSpanElement>(null);

  const speedLinesRef = useRef<SVGSVGElement>(null);
  const bulletVignetteRef = useRef<HTMLDivElement>(null);

  const singlePillRef = useRef<HTMLDivElement>(null);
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

      if (totalScoreRef.current) {
        totalScoreRef.current.textContent = Math.round(hudBridge.totalScore).toLocaleString();
      }
      if (biomeRef.current) {
        const bDef = BIOME_DEFS[hudBridge.biomeId];
        biomeRef.current.textContent = bDef.badge;
        biomeRef.current.style.color = bDef.accent;
      }
      if (distanceRef.current) {
        distanceRef.current.textContent = `${Math.round(hudBridge.distanceM)}m`;
      }
      if (petalsRef.current) {
        petalsRef.current.textContent = `🌸 ${hudBridge.petalsCollected}`;
      }
      if (timerRef.current) {
        timerRef.current.textContent = `⏱ ${hudBridge.challengeTimeLeft.toFixed(1)}s`;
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
      if (stanceRef.current) {
        const label = hudBridge.isBailing
          ? '💥 摔倒'
          : hudBridge.isStopped
          ? '⏸ 已刹停'
          : hudBridge.nitroActive
          ? '🔥 氮气'
          : hudBridge.bulletTimeActive
          ? '⏱️ 子弹时间'
          : hudBridge.isGrinding
          ? hudBridge.grindStyle === 'boardslide'
            ? '⚡ 横板滑杆'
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
          : hudBridge.isSwitch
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

      // Anime Radial Speed Lines & Bullet-Time Vignette
      if (speedLinesRef.current) {
        speedLinesRef.current.style.opacity = (hudBridge.speedLineIntensity * 0.72).toFixed(3);
      }
      if (bulletVignetteRef.current) {
        bulletVignetteRef.current.style.opacity = hudBridge.bulletTimeActive ? '1' : '0';
      }

      // Single unified compact whisper pill right below Score!
      const hasLiveCombo = hudBridge.comboScore > 0;
      if (singlePillRef.current) {
        const visible = showCalloutRef.current || hasLiveCombo;
        singlePillRef.current.style.opacity = visible ? '1' : '0';
        singlePillRef.current.style.transform = visible ? 'translateY(0)' : 'translateY(-4px)';
      }
      if (comboInlineRef.current) {
        comboInlineRef.current.textContent = hasLiveCombo
          ? `×${hudBridge.comboMultiplier} · ${hudBridge.comboScore.toLocaleString()}`
          : '';
      }
      if (comboFillRef.current) {
        comboFillRef.current.style.width = `${(hudBridge.comboTimerNorm * 100).toFixed(1)}%`;
      }

      const p = hudBridge.beatPhase;
      if (beatLeftRef.current) {
        beatLeftRef.current.style.left = `${(p * 50).toFixed(1)}%`;
      }
      if (beatRightRef.current) {
        beatRightRef.current.style.left = `${(100 - p * 50).toFixed(1)}%`;
      }
      if (beatZoneRef.current) {
        const s = 1 + hudBridge.beatPulse * 0.22;
        beatZoneRef.current.style.transform = `scaleX(${s.toFixed(2)})`;
      }
    };
    raf = requestAnimationFrame(syncDom);
    return () => cancelAnimationFrame(raf);
  }, []);

  const visibleTricks = dockTab === 'dancing' ? DANCING_TRICKS : FREESTYLE_TRICKS;

  return (
    <div className="hud-layer">
      {/* FULLSCREEN ANIME RADIAL SPEED LINES (Nitro / Extreme Speed!) */}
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

      {/* TOP-CENTER: Slim Score + Biome + 4px Nitro Strip + Single Compact Whisper Pill Underneath */}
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
          <span className="slim-meta" ref={petalsRef}>
            🌸 0
          </span>
          <span className="slim-sep">·</span>
          <span className="slim-meta" ref={distanceRef}>
            0m
          </span>
          {gameMode === 'challenge' && (
            <>
              <span className="slim-sep">·</span>
              <span className="slim-timer" ref={timerRef}>
                ⏱ 60.0s
              </span>
            </>
          )}
          {/* Razor-thin 4px Nitro Energy Bar integrated seamlessly along bottom of Score Strip! */}
          <div className="slim-nitro-track">
            <div className="slim-nitro-fill" ref={nitroFillRef} style={{ width: '60%' }} />
          </div>
        </div>

        {/* ONLY ONE single compact trick/combo whisper pill directly under score */}
        <div className="single-trick-whisper" ref={singlePillRef} style={{ opacity: 0 }}>
          <div className="whisper-row">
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
            <span className="whisper-combo" ref={comboInlineRef} />
          </div>
          <div className="whisper-bar-track">
            <div className="whisper-bar-fill" ref={comboFillRef} />
          </div>
        </div>
      </div>

      {/* TOP-RIGHT: Minimal unobtrusive 3 icon pills */}
      <div className="top-right-mini">
        <button className="ink-btn mini-icon-btn" onClick={cycleCameraMode} title="切换4种镜头 (C)">
          {CAM_LABELS[cameraMode]}
        </button>
        <button
          className="ink-btn mini-icon-btn"
          onClick={() => setCustomizerOpen(true)}
          title="换装与长板涂装"
        >
          🎨
        </button>
        <button
          className="ink-btn mini-icon-btn"
          style={{ background: panelOpen ? '#ffe066' : undefined }}
          onClick={togglePanelOpen}
          title="招式表 / 地貌传送 / 暂停 (TAB 或 ESC)"
        >
          📋 招式 (TAB)
        </button>
      </div>

      {/* BOTTOM-LEFT: Compact Speed + Stance + Clickable Nitro/Bullet-Time Trigger + Active Powerups */}
      <div className="bottom-left-mini">
        <div className="mini-speed-pill">
          <span className="mini-speed-val" ref={speedRef}>
            44
          </span>
          <span className="mini-speed-unit">km/h</span>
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
          <span>E 氮气/子弹时间 · 滑杆自动50-50(L切横板) · C 切极速贴地视角 · TAB 招式与地貌传送</span>
        </div>
      </div>

      {/* HOTKEY-WOKEN (TAB/ESC) OR STOP-TRIGGERED FULL TRICK, BIOME WARP & CONTROLS PANEL */}
      {panelOpen && !challengeResult && (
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
                  SAKURA ODYSSEY V3.0 · BEST {bestScore.toLocaleString()}
                </div>
                <h3 style={{ margin: '2px 0 0', fontSize: 19, fontWeight: 900 }}>
                  🛹 招式动作库 · 地貌传送 & 滑行设置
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

            {/* V3.0 4-Biome Instant Teleport Row */}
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

            {/* Settings Quick Row */}
            <div className="panel-settings-row">
              <button
                className="ink-btn panel-chip"
                style={{ background: gameMode === 'challenge' ? '#ffe066' : undefined }}
                onClick={() => {
                  setGameMode(gameMode === 'cruise' ? 'challenge' : 'cruise');
                  onResume();
                }}
              >
                {gameMode === 'cruise' ? '🌊 自由巡航' : '⏱️ 60s挑战'}
              </button>
              <button className="ink-btn panel-chip" onClick={toggleQualityMode}>
                {qualityMode === 'cinema' ? '✨ 电影画质' : '⚡ 轻量模式'}
              </button>
              <button className="ink-btn panel-chip" onClick={cycleCameraMode}>
                {CAM_LABELS[cameraMode]} (C)
              </button>
              <button className="ink-btn panel-chip" onClick={toggleBgm}>
                {bgmEnabled ? '🎵 BGM 开' : '🔇 BGM 关'}
              </button>
              <button className="ink-btn panel-chip" onClick={toggleMuted}>
                {muted ? '🔇 静音' : '🔊 音效开'}
              </button>
              <button
                className="ink-btn panel-chip"
                onClick={() => {
                  onReset();
                  onResume();
                }}
              >
                ↺ 重来 (R)
              </button>
            </div>

            {/* Tabbed 14-Trick Interactive Dock + Nitro Skill */}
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
                🔥 E 氮气 / 子弹时间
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
                    <span className="trick-btn-key">{def.keyLabel}</span>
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

            <div className="panel-footnote">
              💡 <b>E</b> 地面氮气冲刺(霸体撞碎乱石)/空中子弹时间 · <b>滑杆</b>靠近自动吸附 50-50(按<b>L</b>切横板/<b>SPACE/X/V</b>飞跃起跳) · <b>C</b> 切换4种镜头含<b>极速贴地</b> · <b>S</b> 刹停唤出本面板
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
