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

/**
 * V4.0 Unified Game Modes:
 * - cruise:     Endless Sakura Odyssey Free Cruise
 * - challenge:  60s Endless Flow Time-Attack
 * - time_trial: Closed-Loop Circuit Stage + Personal Best Holographic Ghost Racing!
 * - grand_prix: Closed-Loop Circuit Stage vs 3 AI NPCs + Item Combat & Placement!
 * - mp_race:    Multiplayer Synchronized Circuit Race + Item Combat!
 * - mp_battle:  Multiplayer 90s Style & Signature Dancing Line Showdown!
 */
export type GameMode =
  | 'cruise'
  | 'challenge'
  | 'time_trial'
  | 'grand_prix'
  | 'mp_race'
  | 'mp_battle';

export type ControlStyle = 'arcade' | 'pro';

export type QualityMode = 'cinema' | 'lite';

export type BiomeId = 'sakura' | 'beach' | 'canyon' | 'snow';

export type StageId = 'sakura_loop' | 'beach_loop' | 'canyon_loop' | 'snow_loop';

export type GrindStyle = '50_50' | 'boardslide';

export type PowerupKind = 'shield' | 'magnet' | 'nitro_can';

export type CombatItemKind =
  | 'sakura_missile'
  | 'drop_boulder'
  | 'sand_trap'
  | 'emp_pulse'
  | 'combat_shield';

export interface CombatItemDef {
  id: CombatItemKind;
  name: string;
  zhName: string;
  icon: string;
  color: string;
  desc: string;
}

export const COMBAT_ITEM_DEFS: Record<CombatItemKind, CombatItemDef> = {
  sakura_missile: {
    id: 'sakura_missile',
    name: 'SAKURA CYCLONE',
    zhName: '樱花追踪弹',
    icon: '🌸',
    color: '#ff5ca8',
    desc: '自动锁定前方对手并击飞翻滚',
  },
  drop_boulder: {
    id: 'drop_boulder',
    name: 'ROCK TRAP',
    zhName: '落石陷阱',
    icon: '🪨',
    color: '#d97706',
    desc: '向正后方丢出巨石拦截追兵',
  },
  sand_trap: {
    id: 'sand_trap',
    name: 'SAND SLICK',
    zhName: '流沙陷阱',
    icon: '🏖️',
    color: '#eab308',
    desc: '向后铺设强阻尼流沙带拖慢对手',
  },
  emp_pulse: {
    id: 'emp_pulse',
    name: 'EMP SHOCK',
    zhName: '电磁干扰波',
    icon: '⚡',
    color: '#22d3ee',
    desc: '震荡15m内所有对手并窃取氮气',
  },
  combat_shield: {
    id: 'combat_shield',
    name: 'AEGIS SHIELD',
    zhName: '反制樱花盾',
    icon: '🛡️',
    color: '#c084fc',
    desc: '格挡锁定袭击与乱石撞击并微加速',
  },
};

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

// === V4.0 Longboard Workshop: 4 Real 3D Deck Shapes + Griptapes + Trucks + Wheels + Rider Features ===

export type DeckShapeId = 'dancer_48' | 'freestyle_42' | 'downhill_39' | 'pintail_44';
export type GriptapeStyleId = 'clear_center' | 'full_race' | 'sakura_cutout';
export type TruckStyleId = 'silver' | 'sakura_pink' | 'stealth_gold' | 'electric_cyan';
export type WheelStyleId = 'sakura_72' | 'cyan_glow' | 'amber_race' | 'mint_slide' | 'violet_glow';

export type HeadgearId = 'cat_helmet' | 'beanie' | 'cap' | 'sakura_ribbons';
export type VisorStyleId = 'pill_eyes' | 'cyber_bar' | 'happy_arcs';
export type BackgearId = 'scarf' | 'board_pack' | 'minimal';

export interface DeckShapeDef {
  id: DeckShapeId;
  name: string;
  inches: string;
  tag: string;
  lengthM: number;
  widthM: number;
  kickHeight: number;
  dropThrough: boolean;
  pintail: boolean;
  // Real physics & scoring stat modifiers!
  speedMult: number;
  pumpMult: number;
  trickScoreMult: number;
  trickSpeedMult: number;
  statBars: { speed: number; carve: number; dance: number; air: number };
}

export const DECK_SHAPES: DeckShapeDef[] = [
  {
    id: 'dancer_48',
    name: '舞者双翘板',
    inches: '48"',
    tag: '走板稳 · Dancing +15%',
    lengthM: 1.24,
    widthM: 0.255,
    kickHeight: 0.044,
    dropThrough: false,
    pintail: false,
    speedMult: 1.0,
    pumpMult: 1.04,
    trickScoreMult: 1.15,
    trickSpeedMult: 1.0,
    statBars: { speed: 74, carve: 84, dance: 98, air: 78 },
  },
  {
    id: 'freestyle_42',
    name: '平花高翘板',
    inches: '42"',
    tag: 'Bigspin/空翻旋速 +18%',
    lengthM: 1.08,
    widthM: 0.245,
    kickHeight: 0.068,
    dropThrough: false,
    pintail: false,
    speedMult: 0.99,
    pumpMult: 1.0,
    trickScoreMult: 1.12,
    trickSpeedMult: 1.18,
    statBars: { speed: 76, carve: 82, dance: 85, air: 98 },
  },
  {
    id: 'downhill_39',
    name: '速降燕尾破风板',
    inches: '39"',
    tag: '极速 +12% · 竞速霸主',
    lengthM: 1.02,
    widthM: 0.265,
    kickHeight: 0.014,
    dropThrough: true,
    pintail: false,
    speedMult: 1.12,
    pumpMult: 0.96,
    trickScoreMult: 1.0,
    trickSpeedMult: 0.95,
    statBars: { speed: 99, carve: 88, dance: 68, air: 72 },
  },
  {
    id: 'pintail_44',
    name: '冲浪复古鱼尾板',
    inches: '44"',
    tag: 'S弯泵压爬坡 +25%',
    lengthM: 1.16,
    widthM: 0.25,
    kickHeight: 0.022,
    dropThrough: false,
    pintail: true,
    speedMult: 1.04,
    pumpMult: 1.25,
    trickScoreMult: 1.06,
    trickSpeedMult: 1.02,
    statBars: { speed: 84, carve: 99, dance: 86, air: 74 },
  },
];

export interface TruckStyleDef {
  id: TruckStyleId;
  name: string;
  hangerColor: string;
  baseColor: string;
}

export const TRUCK_STYLES: TruckStyleDef[] = [
  { id: 'silver', name: '阳极银桥', hangerColor: '#d8e2f0', baseColor: '#94a3b8' },
  { id: 'sakura_pink', name: '樱花粉桥', hangerColor: '#ff7eb6', baseColor: '#f43f5e' },
  { id: 'stealth_gold', name: '黑金竞技', hangerColor: '#222638', baseColor: '#f59e0b' },
  { id: 'electric_cyan', name: '电光青桥', hangerColor: '#22d3ee', baseColor: '#0284c7' },
];

export interface WheelStyleDef {
  id: WheelStyleId;
  name: string;
  color: string;
  radius: number;
  width: number;
  glow: boolean;
}

export const WHEEL_STYLES: WheelStyleDef[] = [
  { id: 'sakura_72', name: '72mm 樱花软轮', color: '#ff7eb6', radius: 0.036, width: 0.048, glow: false },
  { id: 'cyan_glow', name: '72mm 极光夜光轮', color: '#22f2ff', radius: 0.037, width: 0.05, glow: true },
  { id: 'amber_race', name: '76mm 速降宽胎', color: '#fb923c', radius: 0.041, width: 0.058, glow: false },
  { id: 'mint_slide', name: '66mm 漂移硬轮', color: '#34d399', radius: 0.033, width: 0.043, glow: false },
  { id: 'violet_glow', name: '70mm 赛博紫光轮', color: '#c084fc', radius: 0.036, width: 0.048, glow: true },
];

export const GRIPTAPE_STYLES: { id: GriptapeStyleId; name: string }[] = [
  { id: 'clear_center', name: '舞板中空露木' },
  { id: 'full_race', name: '全砂纸竞速' },
  { id: 'sakura_cutout', name: '樱花镂空雕花' },
];

export const HEADGEAR_OPTIONS: { id: HeadgearId; name: string }[] = [
  { id: 'cat_helmet', name: '🎧 猫耳耳机盔' },
  { id: 'beanie', name: '🧶 街头冷帽' },
  { id: 'cap', name: '🧢 反戴鸭舌帽' },
  { id: 'sakura_ribbons', name: '🎀 樱花飘带头' },
];

export const VISOR_OPTIONS: { id: VisorStyleId; name: string }[] = [
  { id: 'pill_eyes', name: '✨ 萌系胶囊眼' },
  { id: 'cyber_bar', name: '⚡ 赛博霓虹镜' },
  { id: 'happy_arcs', name: '😊 弯弯笑眼' },
];

export const BACKGEAR_OPTIONS: { id: BackgearId; name: string }[] = [
  { id: 'scarf', name: '🧣 樱花飘巾' },
  { id: 'board_pack', name: '🎒 街头潮包' },
  { id: 'minimal', name: '💨 轻装破风' },
];

export interface BoardConfig {
  shapeId: DeckShapeId;
  deckId: string;
  griptapeId: GriptapeStyleId;
  truckId: TruckStyleId;
  wheelId: WheelStyleId;
}

export interface RiderAppearance {
  outfitId: string;
  headgearId: HeadgearId;
  visorId: VisorStyleId;
  backgearId: BackgearId;
}

export interface TrickDef {
  id: TrickId;
  category: TrickCategory;
  name: string;
  zhName: string;
  keyLabel: string;
  proHint: string; // Multi-key chord / step sequence hint for Pro mode!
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
    proHint: 'A+J → D+K 节奏交替',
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
    proHint: 'A+J → D+H 回眸收步',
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
    proHint: 'A+K → D+J → A+K',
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
    proHint: 'J → K → N 三拍走步',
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
    proHint: 'A/D + L 压刃转体',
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
    proHint: 'L → U 旋身接步',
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
    proHint: 'A/D + J+K 同时按 或 J→B',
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
    proHint: 'S + Y 或 K+L 搓板',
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
    proHint: 'SPACE + G 同步抓板',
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
    proHint: 'SPACE + F 双键弹翻',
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
    proHint: 'SPACE + I 腾空抓旋',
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
    proHint: 'A/D + P 侧跳踢翻',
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
    proHint: 'W + V 俯冲空翻',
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
    proHint: 'S + X 拉尾后空翻',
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
    proHint: '按住 SPACE 平衡',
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

export const TRICK_ORDER: TrickId[] = [...DANCING_TRICKS, ...FREESTYLE_TRICKS, 'manual'];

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
  {
    id: 'cyber_midnight',
    name: '暗夜霓虹',
    hoodie: '#1e1b3a',
    hoodieAccent: '#22f2ff',
    pants: '#12131f',
    shoes: '#ff5ca8',
    scarf: '#22f2ff',
    headphones: '#0f172a',
    visorGlow: '#22f2ff',
  },
  {
    id: 'alpine_white',
    name: '极光雪行',
    hoodie: '#e0f2fe',
    hoodieAccent: '#0284c7',
    pants: '#1e293b',
    shoes: '#fb923c',
    scarf: '#38bdf8',
    headphones: '#1e3a5f',
    visorGlow: '#fef08a',
  },
];

export interface DeckPreset {
  id: string;
  name: string;
  baseColor: string;
  accentA: string;
  accentB: string;
  wheelColor: string;
  pattern: 'sakura' | 'wave' | 'sunset' | 'bamboo' | 'cyber' | 'gold_zen' | 'crimson_moon' | 'aurora';
}

export const DECK_PRESETS: DeckPreset[] = [
  {
    id: 'sakura_bloom',
    name: '落樱浮世绘',
    baseColor: '#f6d8b8',
    accentA: '#ff6b9d',
    accentB: '#3b82f6',
    wheelColor: '#ff7eb6',
    pattern: 'sakura',
  },
  {
    id: 'shonan_wave',
    name: '湘南巨浪',
    baseColor: '#e8f5ff',
    accentA: '#1d74f5',
    accentB: '#22d3ee',
    wheelColor: '#38bdf8',
    pattern: 'wave',
  },
  {
    id: 'sunset_gold',
    name: '夕阳棕榈',
    baseColor: '#251e3e',
    accentA: '#ff7b54',
    accentB: '#ffd166',
    wheelColor: '#ff924c',
    pattern: 'sunset',
  },
  {
    id: 'bamboo_mint',
    name: '竹木薄荷',
    baseColor: '#e6c99b',
    accentA: '#2ec4b6',
    accentB: '#ff5d8f',
    wheelColor: '#4de8b8',
    pattern: 'bamboo',
  },
  {
    id: 'cyber_circuit',
    name: '赛博电路',
    baseColor: '#13162b',
    accentA: '#22f2ff',
    accentB: '#ff4fb0',
    wheelColor: '#22f2ff',
    pattern: 'cyber',
  },
  {
    id: 'kintsugi_zen',
    name: '金箔枯山水',
    baseColor: '#1f1d2b',
    accentA: '#fbbf24',
    accentB: '#f8fafc',
    wheelColor: '#fbbf24',
    pattern: 'gold_zen',
  },
  {
    id: 'crimson_moon',
    name: '暗夜赤月',
    baseColor: '#241422',
    accentA: '#ef4444',
    accentB: '#fde68a',
    wheelColor: '#ef4444',
    pattern: 'crimson_moon',
  },
  {
    id: 'aurora_ice',
    name: '极光冰晶',
    baseColor: '#dbeafe',
    accentA: '#38bdf8',
    accentB: '#a855f7',
    wheelColor: '#c084fc',
    pattern: 'aurora',
  },
];

export interface InputState {
  steer: number;
  push: boolean;
  brake: boolean;
  slide: boolean;
  manual: boolean;
}
