import { useEffect, useRef, useState } from 'react';
import { hudBridge } from '../engine/hudBridge';
import {
  DANCING_TRICKS,
  FREESTYLE_TRICKS,
  TRICK_DEFS,
  type CameraMode,
  type TrickId,
} from '../engine/types';
import { useGameStore } from '../store/gameStore';

interface HudOverlayProps {
  onTriggerTrick: (id: TrickId) => void;
  onTriggerLine: () => void;
  onManualHold: (active: boolean) => void;
  onSlideHold: (active: boolean) => void;
  onReset: () => void;
}

const CAM_LABELS: Record<CameraMode, string> = {
  chase: '📷 追尾',
  side: '🎬 侧面',
  low: '👟 低机位',
};

export function HudOverlay({
  onTriggerTrick,
  onTriggerLine,
  onManualHold,
  onSlideHold,
  onReset,
}: HudOverlayProps) {
  const bestScore = useGameStore((s) => s.bestScore);
  const cameraMode = useGameStore((s) => s.cameraMode);
  const gameMode = useGameStore((s) => s.gameMode);
  const qualityMode = useGameStore((s) => s.qualityMode);
  const dockTab = useGameStore((s) => s.dockTab);
  const muted = useGameStore((s) => s.muted);
  const bgmEnabled = useGameStore((s) => s.bgmEnabled);
  const lastCallout = useGameStore((s) => s.lastCallout);
  const comboChain = useGameStore((s) => s.comboChain);
  const challengeResult = useGameStore((s) => s.challengeResult);

  const cycleCameraMode = useGameStore((s) => s.cycleCameraMode);
  const setGameMode = useGameStore((s) => s.setGameMode);
  const toggleQualityMode = useGameStore((s) => s.toggleQualityMode);
  const setDockTab = useGameStore((s) => s.setDockTab);
  const toggleMuted = useGameStore((s) => s.toggleMuted);
  const toggleBgm = useGameStore((s) => s.toggleBgm);
  const setCustomizerOpen = useGameStore((s) => s.setCustomizerOpen);

  const [showCallout, setShowCallout] = useState(false);

  useEffect(() => {
    if (!lastCallout) return;
    setShowCallout(true);
    const t = window.setTimeout(() => setShowCallout(false), 1650);
    return () => window.clearTimeout(t);
  }, [lastCallout]);

  // Direct DOM refs updated at 60fps with ZERO React reconciliations
  const totalScoreRef = useRef<HTMLDivElement>(null);
  const distanceRef = useRef<HTMLSpanElement>(null);
  const petalsRef = useRef<HTMLSpanElement>(null);
  const timerRef = useRef<HTMLDivElement>(null);
  const speedRef = useRef<HTMLSpanElement>(null);
  const stanceRef = useRef<HTMLSpanElement>(null);
  const fpsRef = useRef<HTMLSpanElement>(null);
  const leanDotRef = useRef<HTMLDivElement>(null);

  const comboBoxRef = useRef<HTMLDivElement>(null);
  const comboPtsRef = useRef<HTMLSpanElement>(null);
  const comboMultRef = useRef<HTMLSpanElement>(null);
  const comboFillRef = useRef<HTMLDivElement>(null);

  const beatLeftRef = useRef<HTMLDivElement>(null);
  const beatRightRef = useRef<HTMLDivElement>(null);
  const beatZoneRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let raf = 0;
    const syncDom = () => {
      raf = requestAnimationFrame(syncDom);

      if (totalScoreRef.current) {
        totalScoreRef.current.textContent = Math.round(hudBridge.totalScore).toLocaleString();
      }
      if (distanceRef.current) {
        distanceRef.current.textContent = `${Math.round(hudBridge.distanceM)} m`;
      }
      if (petalsRef.current) {
        petalsRef.current.textContent = `🌸 ${hudBridge.petalsCollected}`;
      }
      if (timerRef.current) {
        timerRef.current.textContent = `⏱️ ${hudBridge.challengeTimeLeft.toFixed(1)}s`;
      }
      if (speedRef.current) {
        speedRef.current.textContent = String(Math.round(hudBridge.speedKmh));
      }
      if (fpsRef.current) {
        fpsRef.current.textContent = `${hudBridge.fps} FPS`;
      }
      if (stanceRef.current) {
        const label = hudBridge.isSliding
          ? '🧤 SLIDE 漂移'
          : hudBridge.isRampAir
          ? '🌊 BIG AIR'
          : hudBridge.isSwitch
          ? 'FAKIE 反脚'
          : 'REGULAR 正脚';
        stanceRef.current.textContent = label;
        stanceRef.current.className = hudBridge.isSliding
          ? 'stance-badge slide'
          : hudBridge.isSwitch
          ? 'stance-badge switch'
          : 'stance-badge';
      }
      if (leanDotRef.current) {
        const pct = 50 + hudBridge.leanNorm * 44;
        leanDotRef.current.style.left = `${pct.toFixed(1)}%`;
      }

      if (comboBoxRef.current) {
        const active = hudBridge.comboScore > 0;
        comboBoxRef.current.style.opacity = active ? '1' : '0';
        comboBoxRef.current.style.transform = active ? 'translateY(0)' : 'translateY(-8px)';
      }
      if (comboPtsRef.current) {
        comboPtsRef.current.textContent = hudBridge.comboScore.toLocaleString();
      }
      if (comboMultRef.current) {
        comboMultRef.current.textContent = `×${hudBridge.comboMultiplier}`;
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
        const s = 1 + hudBridge.beatPulse * 0.25;
        beatZoneRef.current.style.transform = `scaleX(${s.toFixed(2)})`;
      }
    };
    raf = requestAnimationFrame(syncDom);
    return () => cancelAnimationFrame(raf);
  }, []);

  const visibleTricks = dockTab === 'dancing' ? DANCING_TRICKS : FREESTYLE_TRICKS;

  return (
    <div className="hud-layer">
      {/* Top Row: Score, Challenge Timer & Controls */}
      <div className="hud-top">
        <div className="ink-card score-panel">
          <div className="score-row">
            <span className="score-label">FLOW SCORE</span>
            <span className="score-label" ref={petalsRef}>
              🌸 0
            </span>
          </div>
          <div className="score-value" ref={totalScoreRef}>
            0
          </div>
          <div className="best-line">
            <span>BEST {bestScore.toLocaleString()}</span>
            <span ref={distanceRef}>0 m</span>
            <span ref={fpsRef}>60 FPS</span>
          </div>
        </div>

        {gameMode === 'challenge' && (
          <div className="ink-card challenge-timer-pill" ref={timerRef}>
            ⏱️ 60.0s
          </div>
        )}

        <div className="top-controls">
          <button
            className="ink-btn"
            style={{ background: gameMode === 'challenge' ? '#ffe066' : undefined }}
            onClick={() => setGameMode(gameMode === 'cruise' ? 'challenge' : 'cruise')}
            title="切换自由巡航 / 60秒限时挑战"
          >
            {gameMode === 'cruise' ? '🌊 自由巡航' : '⏱️ 60s挑战'}
          </button>
          <button className="ink-btn" onClick={cycleCameraMode} title="快捷键 C">
            {CAM_LABELS[cameraMode]} (C)
          </button>
          <button
            className="ink-btn"
            onClick={toggleQualityMode}
            title="切换选择性 HDR 电影泛光 / 轻量模式"
          >
            {qualityMode === 'cinema' ? '✨ 电影画质' : '⚡ 轻量'}
          </button>
          <button className="ink-btn" onClick={() => setCustomizerOpen(true)}>
            🎨 换装
          </button>
          <button className="ink-btn" onClick={toggleBgm}>
            {bgmEnabled ? '🎵' : '🔇🎵'}
          </button>
          <button className="ink-btn" onClick={toggleMuted} title="快捷键 M">
            {muted ? '🔇' : '🔊'}
          </button>
          <button className="ink-btn" onClick={onReset} title="快捷键 R">
            ↺
          </button>
        </div>
      </div>

      {/* Top-Center: Trick Callout & Live Combo Meter */}
      <div className="hud-center">
        {lastCallout && showCallout && (
          <div
            key={lastCallout.id}
            className={`callout-banner ${lastCallout.isSpecialBanner ? 'special-banner' : ''}`}
          >
            <div className="callout-title" style={{ color: lastCallout.color }}>
              {lastCallout.title}
            </div>
            <div className="callout-meta">
              <span>{lastCallout.zhName}</span>
              <span style={{ color: '#ff5c99' }}>+{lastCallout.points}</span>
              {lastCallout.rating !== 'NONE' && (
                <span className={`rating-pill ${lastCallout.rating}`}>
                  {lastCallout.rating === 'PERFECT' ? '✨ PERFECT BEAT' : '♪ SMOOTH'}
                </span>
              )}
            </div>
          </div>
        )}

        <div className="ink-card combo-box" ref={comboBoxRef} style={{ opacity: 0 }}>
          <div className="combo-head">
            <span className="combo-pts" ref={comboPtsRef}>
              0
            </span>
            <span className="combo-mult" ref={comboMultRef}>
              ×1
            </span>
          </div>
          <div className="combo-bar-track">
            <div className="combo-bar-fill" ref={comboFillRef} />
          </div>
          {comboChain.length > 0 && (
            <div className="combo-chain-tags">
              {comboChain.map((item, i) => (
                <span key={`${item}-${i}`} className="chain-tag">
                  {item}
                </span>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Bottom Row: Speedometer + Tabbed 12-Trick Dock + Quick Keys */}
      <div className="hud-bottom">
        <div className="ink-card telemetry-card">
          <div className="speed-display">
            <span className="speed-num" ref={speedRef}>
              42
            </span>
            <span className="speed-unit">km/h</span>
          </div>
          <div className="stance-row">
            <span className="stance-badge" ref={stanceRef}>
              REGULAR 正脚
            </span>
          </div>
          <div className="lean-track" title="左右压弯重心">
            <div className="lean-dot" ref={leanDotRef} />
          </div>
        </div>

        <div className="dock-column">
          <div className="beat-row">
            <div className="dock-tabs">
              <button
                className={`ink-btn tab-pill ${dockTab === 'dancing' ? 'active' : ''}`}
                onClick={() => setDockTab('dancing')}
              >
                🩰 走板 Dancing
              </button>
              <button
                className={`ink-btn tab-pill ${dockTab === 'freestyle' ? 'active' : ''}`}
                onClick={() => setDockTab('freestyle')}
              >
                🔥 长板平花
              </button>
              <button
                className="ink-btn tab-pill line-btn"
                onClick={onTriggerLine}
                title="快捷键 Q：自动串联社长级「一条线」"
              >
                ✨ Q 一条线
              </button>
            </div>

            <div className="beat-bar" title="在粉点汇入中央光区时按动作键，触发 PERFECT BEAT 加成">
              <div className="beat-center-zone" ref={beatZoneRef} />
              <div className="beat-pulse-L" ref={beatLeftRef} />
              <div className="beat-pulse-R" ref={beatRightRef} />
              <span className="beat-bpm-label">112 BPM FLOW</span>
            </div>
          </div>

          <div className="trick-dock">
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
              <span className="trick-btn-zh">翘板滑行</span>
            </button>
          </div>
        </div>

        <div className="ink-card controls-mini-card">
          <div>
            <b>A / D</b> 压弯泵压 · <b>W</b> 蹬板
          </div>
          <div>
            <b>SHIFT</b> 手套漂移 · <b>Q</b> 一条线
          </div>
          <div>
            <b>B/Y/G/F</b> Bigspin/圆月/抓板/小鲤鱼
          </div>
        </div>
      </div>

      {/* 60s Flow Challenge Rank Modal */}
      {challengeResult && (
        <div className="challenge-modal-backdrop">
          <div className="ink-card challenge-modal">
            <div className="rank-stamp">{challengeResult.rank}</div>
            <h2 style={{ margin: '6px 0 4px', fontSize: 24, fontWeight: 900 }}>
              60 秒樱花海岸挑战结算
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
