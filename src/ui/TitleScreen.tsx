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
          <span>🌸 SAKURA COAST V2 · 112 BPM LONGBOARD FLOW</span>
        </div>
        <h1 className="title-main">
          SAKURA
          <br />
          DANCING
        </h1>
        <p className="title-sub">
          沿着镰仓樱花海岸长坡一路压弯巡航！12 招流行长板 Dancing 走步与平花神招（回眸/遛狗/Fakie Bigspin/圆月/手抓板/小鲤鱼/鬼步）+ 科尔曼手套漂移 + 海滨跳台大飞跃。
        </p>

        <div className="title-actions">
          <button className="ink-btn primary start-cta" onClick={() => onStart('cruise')}>
            ▶ 自由巡航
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
          <span className="hint-chip">A/D 或滑屏压弯 · SHIFT 科尔曼手套漂移</span>
          <span className="hint-chip">Q 一键社长级「一条线」连招</span>
          <span className="hint-chip">B Bigspin · Y 圆月 · G 手抓板 · F 小鲤鱼</span>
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
