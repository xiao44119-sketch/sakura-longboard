import { useState } from 'react';
import {
  BACKGEAR_OPTIONS,
  DECK_PRESETS,
  DECK_SHAPES,
  GRIPTAPE_STYLES,
  HEADGEAR_OPTIONS,
  OUTFIT_PRESETS,
  TRUCK_STYLES,
  VISOR_OPTIONS,
  WHEEL_STYLES,
} from '../engine/types';
import { useGameStore } from '../store/gameStore';

export function WardrobeDrawer() {
  const open = useGameStore((s) => s.customizerOpen);
  const setOpen = useGameStore((s) => s.setCustomizerOpen);
  const boardConfig = useGameStore((s) => s.boardConfig);
  const riderAppearance = useGameStore((s) => s.riderAppearance);
  const updateBoardConfig = useGameStore((s) => s.updateBoardConfig);
  const updateRiderAppearance = useGameStore((s) => s.updateRiderAppearance);

  const [tab, setTab] = useState<'board' | 'rider'>('board');

  if (!open) return null;

  const activeShape =
    DECK_SHAPES.find((s) => s.id === boardConfig.shapeId) ?? DECK_SHAPES[0];

  return (
    <div className="drawer-backdrop" onClick={() => setOpen(false)}>
      <div className="ink-card drawer-panel workshop-drawer" onClick={(e) => e.stopPropagation()}>
        <div className="drawer-header">
          <h2>🛹 长板工坊 & 滑手定制</h2>
          <button
            className="ink-btn"
            style={{ padding: '6px 12px' }}
            onClick={() => setOpen(false)}
          >
            ✕
          </button>
        </div>

        {/* Main Focus Tabs: Longboard Hardware (Primary) vs Rider Features */}
        <div className="panel-tabs-row">
          <button
            className={`ink-btn tab-pill ${tab === 'board' ? 'active' : ''}`}
            style={{ flex: 1 }}
            onClick={() => setTab('board')}
          >
            🛹 长板配置（核心）
          </button>
          <button
            className={`ink-btn tab-pill ${tab === 'rider' ? 'active' : ''}`}
            style={{ flex: 1 }}
            onClick={() => setTab('rider')}
          >
            🧢 滑手特征穿搭
          </button>
        </div>

        {tab === 'board' ? (
          <>
            {/* 1. 4 Real 3D Deck Shapes with Live Physics Stats! */}
            <div>
              <div className="score-label" style={{ marginBottom: 6 }}>
                1. 板型轮廓 DECK SHAPE（真 3D 形变 + 手感属性）
              </div>
              <div className="swatch-grid">
                {DECK_SHAPES.map((s) => (
                  <button
                    key={s.id}
                    className={`ink-btn swatch-btn ${boardConfig.shapeId === s.id ? 'active' : ''}`}
                    onClick={() => updateBoardConfig({ shapeId: s.id })}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', width: '100%' }}>
                      <span style={{ fontSize: 13 }}>{s.name}</span>
                      <span className="trick-btn-key">{s.inches}</span>
                    </div>
                    <span style={{ fontSize: 10.5, color: '#5b5470', fontWeight: 700 }}>
                      {s.tag}
                    </span>
                  </button>
                ))}
              </div>

              {/* Stat Bars for Active Board Shape */}
              <div className="board-stats-card">
                {(
                  [
                    ['极速冲刺', activeShape.statBars.speed, '#22d3ee'],
                    ['压弯泵压', activeShape.statBars.carve, '#34d399'],
                    ['走板稳度', activeShape.statBars.dance, '#ff6ba9'],
                    ['平花空翻', activeShape.statBars.air, '#f59e0b'],
                  ] as const
                ).map(([label, val, col]) => (
                  <div key={label} className="stat-bar-row">
                    <span>{label}</span>
                    <div className="stat-bar-track">
                      <div
                        className="stat-bar-fill"
                        style={{ width: `${val}%`, background: col }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* 2. 8 Hand-Painted Deck Art Graphics */}
            <div>
              <div className="score-label" style={{ marginBottom: 6 }}>
                2. 板面艺术涂装 ARTWORK (8款)
              </div>
              <div className="swatch-grid">
                {DECK_PRESETS.map((d) => (
                  <button
                    key={d.id}
                    className={`ink-btn swatch-btn ${boardConfig.deckId === d.id ? 'active' : ''}`}
                    onClick={() => updateBoardConfig({ deckId: d.id })}
                  >
                    <div className="swatch-dots">
                      <span className="swatch-dot" style={{ background: d.baseColor }} />
                      <span className="swatch-dot" style={{ background: d.accentA }} />
                      <span className="swatch-dot" style={{ background: d.accentB }} />
                    </div>
                    <span style={{ fontSize: 12.5 }}>{d.name}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* 3. Griptape Cutout Style */}
            <div>
              <div className="score-label" style={{ marginBottom: 6 }}>
                3. 砂纸贴法 GRIPTAPE
              </div>
              <div className="panel-settings-row">
                {GRIPTAPE_STYLES.map((g) => (
                  <button
                    key={g.id}
                    className={`ink-btn panel-chip ${boardConfig.griptapeId === g.id ? 'primary' : ''}`}
                    onClick={() => updateBoardConfig({ griptapeId: g.id })}
                  >
                    {g.name}
                  </button>
                ))}
              </div>
            </div>

            {/* 4. Reverse-Kingpin Trucks */}
            <div>
              <div className="score-label" style={{ marginBottom: 6 }}>
                4. 支架桥 TRUCKS
              </div>
              <div className="panel-settings-row">
                {TRUCK_STYLES.map((tr) => (
                  <button
                    key={tr.id}
                    className={`ink-btn panel-chip ${boardConfig.truckId === tr.id ? 'primary' : ''}`}
                    onClick={() => updateBoardConfig({ truckId: tr.id })}
                  >
                    <span
                      className="swatch-dot"
                      style={{ background: tr.hangerColor, width: 12, height: 12 }}
                    />
                    {tr.name}
                  </button>
                ))}
              </div>
            </div>

            {/* 5. Wheels (including Glowing Night Wheels!) */}
            <div>
              <div className="score-label" style={{ marginBottom: 6 }}>
                5. 长板轮组 WHEELS（含夜光发光轮 ✨）
              </div>
              <div className="panel-settings-row">
                {WHEEL_STYLES.map((w) => (
                  <button
                    key={w.id}
                    className={`ink-btn panel-chip ${boardConfig.wheelId === w.id ? 'primary' : ''}`}
                    onClick={() => updateBoardConfig({ wheelId: w.id })}
                  >
                    <span
                      className="swatch-dot"
                      style={{
                        background: w.color,
                        width: 12,
                        height: 12,
                        boxShadow: w.glow ? `0 0 8px ${w.color}` : undefined,
                      }}
                    />
                    {w.name}
                  </button>
                ))}
              </div>
            </div>
          </>
        ) : (
          <>
            {/* Rider Features Tab */}
            <div>
              <div className="score-label" style={{ marginBottom: 6 }}>
                街头穿搭配色 OUTFIT (6款)
              </div>
              <div className="swatch-grid">
                {OUTFIT_PRESETS.map((o) => (
                  <button
                    key={o.id}
                    className={`ink-btn swatch-btn ${riderAppearance.outfitId === o.id ? 'active' : ''}`}
                    onClick={() => updateRiderAppearance({ outfitId: o.id })}
                  >
                    <div className="swatch-dots">
                      <span className="swatch-dot" style={{ background: o.hoodie }} />
                      <span className="swatch-dot" style={{ background: o.scarf }} />
                      <span className="swatch-dot" style={{ background: o.shoes }} />
                    </div>
                    <span style={{ fontSize: 12.5 }}>{o.name}</span>
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="score-label" style={{ marginBottom: 6 }}>
                头饰与发型 HEADGEAR
              </div>
              <div className="swatch-grid">
                {HEADGEAR_OPTIONS.map((h) => (
                  <button
                    key={h.id}
                    className={`ink-btn panel-chip ${riderAppearance.headgearId === h.id ? 'primary' : ''}`}
                    onClick={() => updateRiderAppearance({ headgearId: h.id })}
                  >
                    {h.name}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="score-label" style={{ marginBottom: 6 }}>
                护目镜 / 眼部表情 VISOR
              </div>
              <div className="panel-settings-row">
                {VISOR_OPTIONS.map((v) => (
                  <button
                    key={v.id}
                    className={`ink-btn panel-chip ${riderAppearance.visorId === v.id ? 'primary' : ''}`}
                    onClick={() => updateRiderAppearance({ visorId: v.id })}
                  >
                    {v.name}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="score-label" style={{ marginBottom: 6 }}>
                背饰风格 BACKGEAR
              </div>
              <div className="panel-settings-row">
                {BACKGEAR_OPTIONS.map((b) => (
                  <button
                    key={b.id}
                    className={`ink-btn panel-chip ${riderAppearance.backgearId === b.id ? 'primary' : ''}`}
                    onClick={() => updateRiderAppearance({ backgearId: b.id })}
                  >
                    {b.name}
                  </button>
                ))}
              </div>
            </div>
          </>
        )}

        <div style={{ fontSize: 11.5, color: '#5c5470', fontWeight: 700, lineHeight: 1.5 }}>
          💡 提示：所有长板板型、夜光轮、头饰实时生效，多人开黑时好友也会直接看到你的专属长板！
        </div>
      </div>
    </div>
  );
}
