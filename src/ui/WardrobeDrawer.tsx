import { DECK_PRESETS, OUTFIT_PRESETS } from '../engine/types';
import { useGameStore } from '../store/gameStore';

export function WardrobeDrawer() {
  const open = useGameStore((s) => s.customizerOpen);
  const setOpen = useGameStore((s) => s.setCustomizerOpen);
  const outfitId = useGameStore((s) => s.outfitId);
  const deckId = useGameStore((s) => s.deckId);
  const setOutfitId = useGameStore((s) => s.setOutfitId);
  const setDeckId = useGameStore((s) => s.setDeckId);

  if (!open) return null;

  return (
    <div className="drawer-backdrop" onClick={() => setOpen(false)}>
      <div className="ink-card drawer-panel" onClick={(e) => e.stopPropagation()}>
        <div className="drawer-header">
          <h2>🎨 滑手穿搭 & 48" 长板涂装</h2>
          <button
            className="ink-btn"
            style={{ padding: '6px 12px' }}
            onClick={() => setOpen(false)}
          >
            ✕
          </button>
        </div>

        <div>
          <div className="score-label" style={{ marginBottom: 8 }}>
            街头穿搭 OUTFIT
          </div>
          <div className="swatch-grid">
            {OUTFIT_PRESETS.map((o) => (
              <button
                key={o.id}
                className={`ink-btn swatch-btn ${outfitId === o.id ? 'active' : ''}`}
                onClick={() => setOutfitId(o.id)}
              >
                <div className="swatch-dots">
                  <span className="swatch-dot" style={{ background: o.hoodie }} />
                  <span className="swatch-dot" style={{ background: o.scarf }} />
                  <span className="swatch-dot" style={{ background: o.shoes }} />
                </div>
                <span style={{ fontSize: 13 }}>{o.name}</span>
              </button>
            ))}
          </div>
        </div>

        <div>
          <div className="score-label" style={{ marginBottom: 8 }}>
            48 寸舞板涂装 DANCING DECK
          </div>
          <div className="swatch-grid">
            {DECK_PRESETS.map((d) => (
              <button
                key={d.id}
                className={`ink-btn swatch-btn ${deckId === d.id ? 'active' : ''}`}
                onClick={() => setDeckId(d.id)}
              >
                <div className="swatch-dots">
                  <span className="swatch-dot" style={{ background: d.baseColor }} />
                  <span className="swatch-dot" style={{ background: d.accentA }} />
                  <span className="swatch-dot" style={{ background: d.wheelColor }} />
                </div>
                <span style={{ fontSize: 13 }}>{d.name}</span>
              </button>
            ))}
          </div>
        </div>

        <div style={{ fontSize: 12, color: '#5c5470', fontWeight: 700, lineHeight: 1.5 }}>
          💡 提示：实时更换无需重启，可以直接在滑行中切 <b>侧面跟拍镜头 (C)</b> 欣赏穿搭与板面动作！
        </div>
      </div>
    </div>
  );
}
