import { useState } from 'react';
import { STAGE_DEFS, STAGE_ORDER } from '../engine/physics/StageRegistry';
import type { StageId } from '../engine/types';
import { useGameStore } from '../store/gameStore';

interface RoomModalProps {
  onJoinRoom: (
    code: string,
    nickname: string,
    mode: 'mp_race' | 'mp_battle',
    stageId: StageId
  ) => string;
  onLeaveRoom: () => void;
}

export function RoomModal({ onJoinRoom, onLeaveRoom }: RoomModalProps) {
  const open = useGameStore((s) => s.roomModalOpen);
  const setOpen = useGameStore((s) => s.setRoomModalOpen);
  const roomCode = useGameStore((s) => s.roomCode);
  const roomNickname = useGameStore((s) => s.roomNickname);
  const roomOnline = useGameStore((s) => s.roomOnline);
  const roomPeers = useGameStore((s) => s.roomPeers);
  const stageId = useGameStore((s) => s.stageId);

  const [nickname, setNickname] = useState(roomNickname || '长板社社长');
  const [inputCode, setInputCode] = useState(roomCode || '');
  const [mpMode, setMpMode] = useState<'mp_race' | 'mp_battle'>('mp_race');
  const [pickedStage, setPickedStage] = useState<StageId>(stageId);
  const [copied, setCopied] = useState(false);

  if (!open) return null;

  const handleCreate = () => {
    const gen = String(Math.floor(1000 + Math.random() * 9000));
    setInputCode(gen);
    onJoinRoom(gen, nickname, mpMode, pickedStage);
  };

  const handleJoin = () => {
    const code = inputCode.trim() || String(Math.floor(1000 + Math.random() * 9000));
    onJoinRoom(code, nickname, mpMode, pickedStage);
  };

  const handleCopyCode = () => {
    if (!roomCode) return;
    navigator.clipboard?.writeText(roomCode).catch(() => {});
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  };

  return (
    <div className="challenge-modal-backdrop" onClick={() => setOpen(false)}>
      <div
        className="ink-card room-modal-card"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="drawer-header">
          <div>
            <div className="score-label">MULTIPLAYER SYNC · 开黑联机</div>
            <h2 style={{ margin: '2px 0 0', fontSize: 21 }}>🌐 多人开黑房间</h2>
          </div>
          <button
            className="ink-btn"
            style={{ padding: '6px 12px' }}
            onClick={() => setOpen(false)}
          >
            ✕
          </button>
        </div>

        {/* Active Room Status Banner */}
        {roomCode && (
          <div className="room-active-banner">
            <div>
              <div style={{ fontSize: 11, fontWeight: 900, color: '#4b4460' }}>
                {roomOnline ? '🟢 跨网在线房间已连接' : '🟡 本地/多标签实时同步中'}
              </div>
              <div style={{ fontSize: 20, fontWeight: 900, letterSpacing: '0.1em' }}>
                房号 #{roomCode}
              </div>
            </div>
            <div style={{ display: 'flex', gap: 6 }}>
              <button className="ink-btn panel-chip" onClick={handleCopyCode}>
                {copied ? '✅ 已复制' : '📋 复制房号'}
              </button>
              <button
                className="ink-btn panel-chip"
                style={{ background: '#fee2e2' }}
                onClick={onLeaveRoom}
              >
                退出
              </button>
            </div>
          </div>
        )}

        {/* Live Peers List */}
        {roomPeers.length > 0 && (
          <div className="room-peers-list">
            <div className="score-label" style={{ marginBottom: 6 }}>
              房间内滑手 ({roomPeers.length} 人)
            </div>
            {roomPeers.map((p) => (
              <div key={p.id} className="room-peer-row">
                <span className="swatch-dot" style={{ background: p.color, width: 12, height: 12 }} />
                <span style={{ fontWeight: 800, flex: 1 }}>
                  {p.name} {p.isSelf ? '(你)' : ''}
                </span>
                <span style={{ fontSize: 12, fontWeight: 800, color: '#6b6384' }}>
                  {Math.round(p.s)}m · {p.score.toLocaleString()}分
                </span>
              </div>
            ))}
          </div>
        )}

        {/* Mode Selector: Race vs Style/Line Battle */}
        <div>
          <div className="score-label" style={{ marginBottom: 6 }}>
            开黑赛制 MATCH TYPE
          </div>
          <div className="swatch-grid">
            <button
              className={`ink-btn swatch-btn ${mpMode === 'mp_race' ? 'active' : ''}`}
              onClick={() => setMpMode('mp_race')}
            >
              <span style={{ fontSize: 14 }}>🏁 极速道具赛车</span>
              <span style={{ fontSize: 11, color: '#5b5470', fontWeight: 700 }}>
                同跑环形上下坡 · 丢道具互坑冲线
              </span>
            </button>
            <button
              className={`ink-btn swatch-btn ${mpMode === 'mp_battle' ? 'active' : ''}`}
              onClick={() => setMpMode('mp_battle')}
            >
              <span style={{ fontSize: 14 }}>✨ 90s 斗舞一条线</span>
              <span style={{ fontSize: 11, color: '#5b5470', fontWeight: 700 }}>
                比总 Flow 分 & 最强单次「一条线」
              </span>
            </button>
          </div>
        </div>

        {/* Stage Picker */}
        <div>
          <div className="score-label" style={{ marginBottom: 6 }}>
            选择环形赛道 STAGE
          </div>
          <div className="panel-biome-row">
            {STAGE_ORDER.map((sid) => {
              const st = STAGE_DEFS[sid];
              return (
                <button
                  key={sid}
                  className={`ink-btn biome-warp-btn ${pickedStage === sid ? 'primary' : ''}`}
                  onClick={() => setPickedStage(sid)}
                >
                  {st.badge}
                </button>
              );
            })}
          </div>
        </div>

        {/* Nickname + Room Code Inputs */}
        <div className="room-form-row">
          <input
            className="ink-input"
            value={nickname}
            onChange={(e) => setNickname(e.target.value)}
            placeholder="你的滑手昵称"
            maxLength={12}
          />
          <input
            className="ink-input"
            value={inputCode}
            onChange={(e) => setInputCode(e.target.value.toUpperCase())}
            placeholder="4位房间号 (如 8848)"
            maxLength={6}
          />
        </div>

        <div style={{ display: 'flex', gap: 10 }}>
          <button
            className="ink-btn primary"
            style={{ flex: 1, padding: '11px 14px', fontSize: 14 }}
            onClick={handleCreate}
          >
            🚀 创建新房间开滑
          </button>
          <button
            className="ink-btn"
            style={{ flex: 1, padding: '11px 14px', fontSize: 14, background: '#ffe066' }}
            onClick={handleJoin}
          >
            🔗 加入指定房号
          </button>
        </div>

        <div className="panel-footnote">
          💡 把 4 位房号发给朋友（或在本机新开一个浏览器标签页输入同一房号），即可实时同屏看到对方的自定义长板、招式动作与道具互殴！
        </div>
      </div>
    </div>
  );
}
