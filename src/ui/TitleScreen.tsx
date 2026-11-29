import type { GameMode } from '../engine/types';
import { useGameStore } from '../store/gameStore';

interface TitleScreenProps {
  onStart: (mode: GameMode) => void;
}

export function TitleScreen({ onStart }: TitleScreenProps) {
  const bestScore = useGameStore((s) => s.bestScore);
  const bestChallengeScore = useGameStore((s) => s.bestChallengeScore);
  const setCustomizerOpen = useGameStore((s) => s.setCustomizerOpen);

  return (
    <div className="title-overlay">
      <div />
      <div className="title-hero">
        <div className="title-kicker">
          <span>🌸 SAKURA ODYSSEY V3.0 · 4 BIOMES × 50-50 × NITRO</span>
        </div>
        <h1 className="title-main">
          SAKURA
          <br />
          DANCING
        </h1>
        <p className="title-sub">
          四大惊险地貌无缝穿梭（樱花海岸 → 落日金沙 → 乱石峡谷 → 冰雪急坡）！50-50 金属滑杆火花瀑布、40°大弯墙、巨型冲坡空翻、氮气加速撞碎乱石 + 14 招长板走板平花！
        </p>

        <div className="title-actions">
          <button className="ink-btn primary start-cta" onClick={() => onStart('cruise')}>
            ▶ 海岸大冒险
          </button>
          <button
            className="ink-btn"
            style={{ padding: '14px 20px', fontSize: 16, background: '#ffe066' }}
            onClick={() => onStart('challenge')}
          >
            ⏱️ 60秒 Flow 挑战
          </button>
          <button
            className="ink-btn"
            style={{ padding: '14px 16px', fontSize: 14 }}
            onClick={() => setCustomizerOpen(true)}
          >
            🎨 换装/板面
          </button>
        </div>

        <div className="title-hints">
          <span className="hint-chip">E 氮气喷射碎石 / 空中子弹时间 · 靠近滑杆自动 50-50</span>
          <span className="hint-chip">C 切换4种视角（含极速贴地）· X/V 空中空翻 · Q 一条线</span>
          <span className="hint-chip">TAB 随时唤醒招式表与4大地貌一键传送</span>
          {bestScore > 0 && (
            <span className="hint-chip" style={{ background: '#ff5c99' }}>
              🏆 巡航最高 {bestScore.toLocaleString()}
            </span>
          )}
          {bestChallengeScore > 0 && (
            <span className="hint-chip" style={{ background: '#f59e0b' }}>
              ⏱️ 60s最高 {bestChallengeScore.toLocaleString()}
            </span>
          )}
        </div>
      </div>
      <div />
    </div>
  );
}
