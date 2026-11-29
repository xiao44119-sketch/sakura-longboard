export type TrickCategory = 'dancing' | 'freestyle' | 'balance';

export type TrickId =
  | 'cross_step'
  | 'look_back'
  | 'peter_pan'
  | 'walk_the_dog'
  | 'pivot_180'
  | 'pirouette'
  | 'bigspin'
  | 'moonwalk_360'
  | 'aero_grab'
  | 'finger_flip'
  | 'tiger_claw'
  | 'ghostride_kickflip'
  | 'frontflip'
  | 'backflip'
  | 'manual';

export type BeatRating = 'PERFECT' | 'SMOOTH' | 'NONE';

export type CameraMode = 'chase' | 'side' | 'low' | 'extreme';

export type GameMode = 'cruise' | 'challenge';

export type QualityMode = 'cinema' | 'lite';

export type BiomeId = 'sakura' | 'beach' | 'canyon' | 'snow';

export type GrindStyle = '50_50' | 'boardslide';

export type PowerupKind = 'shield' | 'magnet' | 'nitro_can';

export interface BiomeDef {
  id: BiomeId;
  name: string;
  badge: string;
  accent: string;
}

export const BIOME_ORDER: BiomeId[] = ['sakura', 'beach', 'canyon', 'snow'];

export const BIOME_DEFS: Record<BiomeId, BiomeDef> = {
  sakura: { id: 'sakura', name: '镰仓樱花海岸', badge: '🌸 樱花海岸', accent: '#ff6ba9' },
  beach: { id: 'beach', name: '落日金沙栈道', badge: '🏖️ 落日金沙', accent: '#ff924c' },
  canyon: { id: 'canyon', name: '悬崖乱石急坡', badge: '🪨 乱石峡谷', accent: '#ef4444' },
  snow: { id: 'snow', name: '雪山海湾冰坡', badge: '❄️ 冰雪急坡', accent: '#38bdf8' },
};

export interface TrickDef {
  id: TrickId;
  category: TrickCategory;
  name: string;
  zhName: string;
  keyLabel: string;
  duration: number;
  baseScore: number;
  flipsStance: boolean;
  isHold?: boolean;
  airFriendly?: boolean;
  color: string;
}

export const TRICK_DEFS: Record<TrickId, TrickDef> = {
  cross_step: {
    id: 'cross_step',
    category: 'dancing',
    name: 'CROSS STEP',
    zhName: '交叉步',
    keyLabel: 'J / 1',
    duration: 0.9,
    baseScore: 220,
    flipsStance: false,
    color: '#ff6ba9',
  },
  look_back: {
    id: 'look_back',
    category: 'dancing',
    name: 'LOOK BACK',
    zhName: '回眸步',
    keyLabel: 'H / 7',
    duration: 0.98,
    baseScore: 280,
    flipsStance: false,
    color: '#ff85b3',
  },
  peter_pan: {
    id: 'peter_pan',
    category: 'dancing',
    name: 'PETER PAN',
    zhName: '彼得潘',
    keyLabel: 'K / 2',
    duration: 1.02,
    baseScore: 260,
    flipsStance: false,
    color: '#ff96c5',
  },
  walk_the_dog: {
    id: 'walk_the_dog',
    category: 'dancing',
    name: 'WALK THE DOG',
    zhName: '遛狗步',
    keyLabel: 'N / 8',
    duration: 1.06,
    baseScore: 300,
    flipsStance: false,
    color: '#fb7185',
  },
  pivot_180: {
    id: 'pivot_180',
    category: 'dancing',
    name: 'G-TURN 180°',
    zhName: '翘板转体',
    keyLabel: 'L / 3',
    duration: 0.78,
    baseScore: 320,
    flipsStance: true,
    color: '#38bdf8',
  },
  pirouette: {
    id: 'pirouette',
    category: 'dancing',
    name: 'PIROUETTE 360°',
    zhName: '华尔兹转圈',
    keyLabel: 'U / 4',
    duration: 0.94,
    baseScore: 400,
    flipsStance: false,
    color: '#c084fc',
  },
  bigspin: {
    id: 'bigspin',
    category: 'freestyle',
    name: 'BIGSPIN 360°',
    zhName: 'Bigspin 大旋板',
    keyLabel: 'B / 9',
    duration: 0.94,
    baseScore: 540,
    flipsStance: true,
    airFriendly: true,
    color: '#06b6d4',
  },
  moonwalk_360: {
    id: 'moonwalk_360',
    category: 'freestyle',
    name: 'NO-COMPLY 360°',
    zhName: '圆月旋板',
    keyLabel: 'Y / 0',
    duration: 0.98,
    baseScore: 500,
    flipsStance: false,
    color: '#a855f7',
  },
  aero_grab: {
    id: 'aero_grab',
    category: 'freestyle',
    name: 'AERO GRAB',
    zhName: '手抓板',
    keyLabel: 'G',
    duration: 0.88,
    baseScore: 460,
    flipsStance: false,
    airFriendly: true,
    color: '#3b82f6',
  },
  finger_flip: {
    id: 'finger_flip',
    category: 'freestyle',
    name: 'KOI FINGER FLIP',
    zhName: '小鲤鱼',
    keyLabel: 'F',
    duration: 0.96,
    baseScore: 560,
    flipsStance: false,
    airFriendly: true,
    color: '#f97316',
  },
  tiger_claw: {
    id: 'tiger_claw',
    category: 'freestyle',
    name: 'TIGER CLAW',
    zhName: '虎爪抓板',
    keyLabel: 'I / 5',
    duration: 1.06,
    baseScore: 520,
    flipsStance: false,
    airFriendly: true,
    color: '#f59e0b',
  },
  ghostride_kickflip: {
    id: 'ghostride_kickflip',
    category: 'freestyle',
    name: 'GHOSTRIDE FLIP',
    zhName: '鬼步踢翻',
    keyLabel: 'P / 6',
    duration: 1.12,
    baseScore: 580,
    flipsStance: false,
    color: '#10b981',
  },
  frontflip: {
    id: 'frontflip',
    category: 'freestyle',
    name: 'FRONTFLIP',
    zhName: '前空翻',
    keyLabel: 'V',
    duration: 1.12,
    baseScore: 680,
    flipsStance: false,
    airFriendly: true,
    color: '#ec4899',
  },
  backflip: {
    id: 'backflip',
    category: 'freestyle',
    name: 'BACKFLIP',
    zhName: '后空翻',
    keyLabel: 'X',
    duration: 1.16,
    baseScore: 720,
    flipsStance: false,
    airFriendly: true,
    color: '#8b5cf6',
  },
  manual: {
    id: 'manual',
    category: 'balance',
    name: 'NOSE MANUAL',
    zhName: '翘板滑行',
    keyLabel: 'SPACE',
    duration: 0.6,
    baseScore: 160,
    flipsStance: false,
    isHold: true,
    color: '#eab308',
  },
};

export const DANCING_TRICKS: TrickId[] = [
  'cross_step',
  'look_back',
  'peter_pan',
  'walk_the_dog',
  'pivot_180',
  'pirouette',
];

export const FREESTYLE_TRICKS: TrickId[] = [
  'bigspin',
  'moonwalk_360',
  'aero_grab',
  'finger_flip',
  'tiger_claw',
  'ghostride_kickflip',
  'frontflip',
  'backflip',
];

export const TRICK_ORDER: TrickId[] = [
  ...DANCING_TRICKS,
  ...FREESTYLE_TRICKS,
  'manual',
];

export const SIGNATURE_LINE_SEQUENCE: TrickId[] = [
  'cross_step',
  'look_back',
  'peter_pan',
  'pivot_180',
  'bigspin',
  'finger_flip',
];

export interface OutfitPreset {
  id: string;
  name: string;
  hoodie: string;
  hoodieAccent: string;
  pants: string;
  shoes: string;
  scarf: string;
  headphones: string;
  visorGlow: string;
}

export const OUTFIT_PRESETS: OutfitPreset[] = [
  {
    id: 'kamakura_blue',
    name: '镰仓海风',
    hoodie: '#2d6cdf',
    hoodieAccent: '#f8fafc',
    pants: '#1e2b45',
    shoes: '#ff5d8f',
    scarf: '#ff7eb6',
    headphones: '#182132',
    visorGlow: '#ffe57f',
  },
  {
    id: 'sakura_cream',
    name: '樱花奶白',
    hoodie: '#fff4f7',
    hoodieAccent: '#ff75a0',
    pants: '#3b4a6b',
    shoes: '#38bdf8',
    scarf: '#ff4f87',
    headphones: '#ff75a0',
    visorGlow: '#7ef9ff',
  },
  {
    id: 'sunset_coral',
    name: '落日橘汽',
    hoodie: '#ff6b4a',
    hoodieAccent: '#fff0d6',
    pants: '#22273b',
    shoes: '#ffd166',
    scarf: '#38d9a9',
    headphones: '#1b2030',
    visorGlow: '#fff3a1',
  },
  {
    id: 'matcha_street',
    name: '抹茶街头',
    hoodie: '#38b28b',
    hoodieAccent: '#f7fce8',
    pants: '#232b2f',
    shoes: '#ff7597',
    scarf: '#ffd166',
    headphones: '#1e2729',
    visorGlow: '#ffb3d1',
  },
];

export interface DeckPreset {
  id: string;
  name: string;
  baseColor: string;
  accentA: string;
  accentB: string;
  wheelColor: string;
}

export const DECK_PRESETS: DeckPreset[] = [
  {
    id: 'sakura_bloom',
    name: '落樱舞者',
    baseColor: '#f6d8b8',
    accentA: '#ff6b9d',
    accentB: '#3b82f6',
    wheelColor: '#ff7eb6',
  },
  {
    id: 'shonan_wave',
    name: '湘南海浪',
    baseColor: '#e8f5ff',
    accentA: '#1d74f5',
    accentB: '#22d3ee',
    wheelColor: '#38bdf8',
  },
  {
    id: 'sunset_gold',
    name: '夕阳公路',
    baseColor: '#251e3e',
    accentA: '#ff7b54',
    accentB: '#ffd166',
    wheelColor: '#ff924c',
  },
  {
    id: 'bamboo_mint',
    name: '竹木薄荷',
    baseColor: '#e6c99b',
    accentA: '#2ec4b6',
    accentB: '#ff5d8f',
    wheelColor: '#4de8b8',
  },
];

export interface InputState {
  steer: number;
  push: boolean;
  brake: boolean;
  slide: boolean;
  manual: boolean;
}
