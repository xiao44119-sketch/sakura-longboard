import type { BiomeId, StageId } from '../types';

export interface CircuitShapeParams {
  rx: number;
  rz: number;
  ax2: number;
  px2: number;
  az2: number;
  pz2: number;
  ax3: number;
  px3: number;
  az3: number;
  pz3: number;
  baseY: number;
  h1: number;
  py1: number;
  h2: number;
  py2: number;
  h3: number;
  py3: number;
}

export interface StageDef {
  id: StageId;
  order: number;
  biomeId: BiomeId;
  name: string;
  badge: string;
  subtitle: string;
  laps: number;
  goldTimeSec: number;
  silverTimeSec: number;
  bronzeTimeSec: number;
  accent: string;
  shape: CircuitShapeParams;
}

export const STAGE_ORDER: StageId[] = [
  'sakura_loop',
  'beach_loop',
  'canyon_loop',
  'snow_loop',
];

export const STAGE_DEFS: Record<StageId, StageDef> = {
  sakura_loop: {
    id: 'sakura_loop',
    order: 1,
    biomeId: 'sakura',
    name: '镰仓樱花海湾环',
    badge: 'Stage 1 · 🌸 樱花环道',
    subtitle: '温和爬坡回弯 → 长下坡樱花滑杆冲刺',
    laps: 2,
    goldTimeSec: 68,
    silverTimeSec: 80,
    bronzeTimeSec: 96,
    accent: '#ff6ba9',
    shape: {
      rx: 86,
      rz: 108,
      ax2: 14,
      px2: 0.4,
      az2: 12,
      pz2: 1.1,
      ax3: 5,
      px3: 0.2,
      az3: 5,
      pz3: 0.8,
      baseY: 16,
      h1: 8.5,
      py1: 1.8, // starts descending smoothly, climbs back half!
      h2: 2.8,
      py2: 0.6,
      h3: 1.2,
      py3: 0.3,
    },
  },
  beach_loop: {
    id: 'beach_loop',
    order: 2,
    biomeId: 'beach',
    name: '落日金沙栈道环',
    badge: 'Stage 2 · 🏖️ 金沙环道',
    subtitle: '连续波浪上下坡 + 侵蚀沙带跳台捷径',
    laps: 2,
    goldTimeSec: 74,
    silverTimeSec: 88,
    bronzeTimeSec: 104,
    accent: '#ff924c',
    shape: {
      rx: 96,
      rz: 112,
      ax2: 18,
      px2: 1.2,
      az2: 16,
      pz2: 0.3,
      ax3: 7,
      px3: 1.5,
      az3: 6,
      pz3: 0.5,
      baseY: 16,
      h1: 9.2,
      py1: 2.1,
      h2: 4.5, // rhythmic coastal rollers!
      py2: 0.2,
      h3: 2.2,
      py3: 1.1,
    },
  },
  canyon_loop: {
    id: 'canyon_loop',
    order: 3,
    biomeId: 'canyon',
    name: '红岩峡谷急弯环',
    badge: 'Stage 3 · 🪨 乱石环道',
    subtitle: '陡峭长上坡泵压冲顶 → 悬崖乱石极速俯冲',
    laps: 2,
    goldTimeSec: 76,
    silverTimeSec: 90,
    bronzeTimeSec: 108,
    accent: '#ef4444',
    shape: {
      rx: 92,
      rz: 122,
      ax2: 16,
      px2: 2.0,
      az2: 18,
      pz2: 1.7,
      ax3: 8,
      px3: 0.9,
      az3: 7,
      pz3: 2.1,
      baseY: 19,
      h1: 12.8, // steep dramatic canyon climb & plunge!
      py1: 1.9,
      h2: 4.2,
      py2: 1.4,
      h3: 1.8,
      py3: 0.7,
    },
  },
  snow_loop: {
    id: 'snow_loop',
    order: 4,
    biomeId: 'snow',
    name: '极光雪山冰坡环',
    badge: 'Stage 4 · ❄️ 冰雪终极环',
    subtitle: '3圈大师挑战 · 结冰弯道飘移 + 巨型跳台',
    laps: 3,
    goldTimeSec: 112,
    silverTimeSec: 132,
    bronzeTimeSec: 155,
    accent: '#38bdf8',
    shape: {
      rx: 98,
      rz: 118,
      ax2: 17,
      px2: 0.8,
      az2: 15,
      pz2: 2.2,
      ax3: 6,
      px3: 2.3,
      az3: 8,
      pz3: 0.4,
      baseY: 19,
      h1: 11.4,
      py1: 2.0,
      h2: 4.8,
      py2: 0.9,
      h3: 2.0,
      py3: 1.6,
    },
  },
};
