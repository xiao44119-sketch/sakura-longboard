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
  onTriggerBail: () => void;
  onManualHold: (active: boolean) => void;
  onSlideHold: (active: boolean) => void;
  onResume: () => void;
  onReset: () => void;
}

const CAM_LABELS: Record<CameraMode, string> = {
  chase: '📷 追尾',
  side: '🎬 侧面',
  low: '👟 低机位',
};

/**
 * V2.1 Ultra-Clean Cinema HUD:
 * - Top-center slim Score pill + AT MOST ONE tiny single-line trick/combo tag right underneath!
 * - Bulky Trick Dock & Controls Modal stay hidden during active skating -> woken on Tab/Esc or full Brake Stop!
 * - Zero 60fps React re-renders (high-frequency meters write straight to DOM refs via rAF).
 */
export function HudOverlay({
  onTriggerTrick,
  onTriggerLine,
  onTriggerBail,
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
  const distanceRef = useRef<HTMLSpanElement>(null);
  const petalsRef = useRef<HTMLSpanElement>(null);
  const timerRef = useRef<HTMLSpanElement>(null);
  const speedRef = useRef<HTMLSpanElement>(null);
  const stanceRef = useRef<HTMLSpanElement>(null);
  const leanDotRef = useRef<HTMLDivElement>(null);

  const singlePillRef = useRef<HTMLDivElement>(null);
  const comboInlineRef = useRef<HTMLSpanElement>(null);
  const comboFillRef = useRef<HTMLDivElement>(null);

  const beatLeftRef = useRef<HTMLDivElement>(null);
  const beatRightRef = useRef<HTMLDivElement>(null);
  const beatZoneRef = useRef<HTMLDivElement>(null);

  // Ref mirror of showCallout so rAF knows whether a trick text is currently shown
  const showCalloutRef = useRef(false);
  showCalloutRef.current = showCallout;

  useEffect(() => {
    let raf = 0;
    const syncDom = () => {
      raf = requestAnimationFrame(syncDom);

      if (totalScoreRef.current) {
        totalScoreRef.current.textContent = Math.round(hudBridge.totalScore).toLocaleString();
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
      if (speedRef.current) {
        speedRef.current.textContent = String(Math.round(hudBridge.speedKmh));
      }
      if (stanceRef.current) {
        const label = hudBridge.isBailing
          ? '💥 摔倒'
          : hudBridge.isStopped
          ? '⏸ 已刹停'
          : hudBridge.isSliding
          ? '🧤 漂移'
          : hudBridge.isRampAir
          ? '🌊 腾空'
          : hudBridge.isSwitch
          ? 'FAKIE'
          : 'REGULAR';
        stanceRef.current.textContent = label;
        stanceRef.current.className = hudBridge.isBailing
          ? 'mini-stance bail'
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
      {/* TOP-CENTER: Slim Score Strip + Single Compact Trick Tag Right Underneath */}
      <div className="top-center-stack">
        <div className="slim-score-bar">
          <span className="slim-score-label">FLOW</span>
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
                {lastCallout.rating === 'PERFECT' && (
                  <span className="whisper-beat">✨</span>
                )}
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
        <button className="ink-btn mini-icon-btn" onClick={cycleCameraMode} title="切换镜头 (C)">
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
          title="唤醒招式面板 / 暂停 (TAB 或 ESC)"
        >
          📋 招式 (TAB)
        </button>
      </div>

      {/* BOTTOM-LEFT: Compact transparent Speed + Stance chip */}
      <div className="bottom-left-mini">
        <div className="mini-speed-pill">
          <span className="mini-speed-val" ref={speedRef}>
            42
          </span>
          <span className="mini-speed-unit">km/h</span>
          <span className="mini-stance" ref={stanceRef}>
            REGULAR
          </span>
          <div className="mini-lean-bar">
            <div className="mini-lean-dot" ref={leanDotRef} />
          </div>
        </div>
      </div>

      {/* BOTTOM-CENTER: Razor-slim Beat Pulse Bar + subtle micro hint */}
      <div className="bottom-center-mini">
        <div className="slim-beat-bar" title="112 BPM 节拍条">
          <div className="beat-center-zone" ref={beatZoneRef} />
          <div className="beat-pulse-L" ref={beatLeftRef} />
          <div className="beat-pulse-R" ref={beatRightRef} />
        </div>
        <div className="micro-hint-line">
          <span>TAB 招式表 · X/V 后/前空翻 · SHIFT 漂移 · Q 一条线 · S 刹停呼出菜单</span>
        </div>
      </div>

      {/* HOTKEY-WOKEN (TAB/ESC) OR STOP-TRIGGERED FULL TRICK & CONTROLS PANEL */}
      {panelOpen && !challengeResult && (
        <div className="control-panel-backdrop" onClick={onResume}>
          <div className="ink-card control-panel-card" onClick={(e) => e.stopPropagation()}>
            <div className="control-panel-head">
              <div>
                <div style={{ fontSize: 11, fontWeight: 900, color: '#6b6384', letterSpacing: '0.08em' }}>
                  SAKURA COAST V2.1 · BEST {bestScore.toLocaleString()}
                </div>
                <h3 style={{ margin: '2px 0 0', fontSize: 19, fontWeight: 900 }}>
                  🛹 招式动作库 & 滑行设置
                </h3>
              </div>
              <button className="ink-btn primary" style={{ padding: '8px 16px', fontSize: 13 }} onClick={onResume}>
                ▶ 继续滑行
              </button>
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

            {/* Tabbed 14-Trick Interactive Dock */}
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
                <span className="trick-btn-zh">翘板滑行</span>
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
              💡 <b>A/D</b> 压弯泵压 · <b>W</b> 蹬板 · <b>S</b> 刹车停下自动唤出本面板 · <b>X/V</b> 空中后/前空翻（落地没转完或高速狠撞护栏会触发真实摔倒翻滚！）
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
