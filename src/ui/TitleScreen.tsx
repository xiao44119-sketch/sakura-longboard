import { STAGE_DEFS, STAGE_ORDER } from '../engine/physics/StageRegistry';
import type { GameMode, StageId } from '../engine/types';
import { useGameStore } from '../store/gameStore';

interface TitleScreenProps {
  onStart: (mode: GameMode, stageId?: StageId) => void;
}

function fmtSec(sec: number): string {
  const m = Math.floor(sec / 60);
  const r = sec - m * 60;
  return `${String(m).padStart(2, '0')}:${r.toFixed(2).padStart(5, '0')}`;
}

export function TitleScreen({ onStart }: TitleScreenProps) {
  const bestScore = useGameStore((s) => s.bestScore);
  const stageId = useGameStore((s) => s.stageId);
  const stageBestTimes = useGameStore((s) => s.stageBestTimes);
  const controlStyle = useGameStore((s) => s.controlStyle);

  const setStageId = useGameStore((s) => s.setStageId);
  const setControlStyle = useGameStore((s) => s.setControlStyle);
  const setCustomizerOpen = useGameStore((s) => s.setCustomizerOpen);
  const setRoomModalOpen = useGameStore((s) => s.setRoomModalOpen);

  const activeStage = STAGE_DEFS[stageId];
  const stagePb = stageBestTimes[stageId];

  return (
    <div className="title-overlay">
      <div />
      <div className="title-hero title-hero-v4">
        <div className="title-kicker">
          <span>🛹 SAKURA ODYSSEY V4.0 · 环形闯关 × 影子赛跑 × 道具乱斗 × 硬核搓招</span>
        </div>
        <h1 className="title-main">
          SAKURA
          <br />
          DANCING
        </h1>

        {/* Dual Control Style Switcher: Arcade Thrill vs Pro Multi-Key Combos */}
        <div className="style-toggle-bar">
          <button
            className={`ink-btn style-pill ${controlStyle === 'arcade' ? 'active-arcade' : ''}`}
            onClick={() => setControlStyle('arcade')}
          >
            ⚡ 爽玩冲刺流（一键丝滑）
          </button>
          <button
            className={`ink-btn style-pill ${controlStyle === 'pro' ? 'active-pro' : ''}`}
            onClick={() => setControlStyle('pro')}
          >
            🎯 硬核搓招流（多键×1.6分）
          </button>
        </div>

        {/* 4 Closed-Loop Circuit Stage Picker */}
        <div className="ink-card stage-picker-card">
          <div className="stage-picker-head">
            <span className="score-label">🏁 环形闯关赛道（真上下坡 · 圈数计时）</span>
            {stagePb !== undefined && (
              <span className="pb-pill">👻 PB {fmtSec(stagePb)}</span>
            )}
          </div>
          <div className="stage-pills-row">
            {STAGE_ORDER.map((sid) => {
              const st = STAGE_DEFS[sid];
              const pb = stageBestTimes[sid];
              return (
                <button
                  key={sid}
                  className={`ink-btn stage-chip ${stageId === sid ? 'selected' : ''}`}
                  style={{ borderColor: stageId === sid ? st.accent : undefined }}
                  onClick={() => setStageId(sid)}
                >
                  <span>{st.badge}</span>
                  {pb !== undefined && <span className="stage-chip-pb">{fmtSec(pb)}</span>}
                </button>
              );
            })}
          </div>
          <div className="stage-sub-desc">
            <b>{activeStage.name}</b> ({activeStage.laps}圈) · {activeStage.subtitle}
          </div>

          <div className="stage-launch-row">
            <button
              className="ink-btn primary stage-go-btn"
              onClick={() => onStart('time_trial', stageId)}
            >
              👻 计时 & 影子赛跑
            </button>
            <button
              className="ink-btn stage-go-btn"
              style={{ background: '#ffe066' }}
              onClick={() => onStart('grand_prix', stageId)}
            >
              🏆 NPC 道具争名次
            </button>
          </div>
        </div>

        {/* Secondary Modes & Longboard Workshop */}
        <div className="title-actions" style={{ marginTop: 12 }}>
          <button
            className="ink-btn"
            style={{ padding: '11px 16px', fontSize: 14, background: '#c7f9ff' }}
            onClick={() => setRoomModalOpen(true)}
          >
            🌐 多人开黑（竞速 / 斗舞一条线）
          </button>
          <button
            className="ink-btn"
            style={{ padding: '11px 15px', fontSize: 14, background: '#ffe8f3' }}
            onClick={() => setCustomizerOpen(true)}
          >
            🛹 长板工坊（4板型/夜光轮）
          </button>
          <button
            className="ink-btn"
            style={{ padding: '11px 14px', fontSize: 13.5 }}
            onClick={() => onStart('cruise')}
          >
            🌸 无尽巡航
          </button>
          <button
            className="ink-btn"
            style={{ padding: '11px 14px', fontSize: 13.5 }}
            onClick={() => onStart('challenge')}
          >
            ⏱️ 60s 挑战
          </button>
        </div>

        <div className="title-hints">
          <span className="hint-chip">上坡靠 A/D 泵压 / W 蹬板 / E 氮气冲顶 · 右键/T 放竞速道具</span>
          <span className="hint-chip">硬核流：J→K 交叉步 · A/D+J+K 搓 Bigspin · SPACE+F 小鲤鱼</span>
          {bestScore > 0 && (
            <span className="hint-chip" style={{ background: '#ff5c99' }}>
              🏆 巡航最高 {bestScore.toLocaleString()}
            </span>
          )}
        </div>
      </div>
      <div />
    </div>
  );
}
