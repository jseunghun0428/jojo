import type { Role } from './unit-classes.ts'

export const BASE_MORALE = 100
const LEGACY_BASE_MORALE = 50
export const moraleBands = [
  { min: 81, name: '사기충천', dealt: 10, taken: -5 },
  { min: 61, name: '고양', dealt: 5, taken: 0 },
  { min: 41, name: '평정', dealt: 0, taken: 0 },
  { min: 21, name: '저하', dealt: -5, taken: 0 },
  { min: 0, name: '붕괴', dealt: -10, taken: 5 },
]
export function moraleBand(value = LEGACY_BASE_MORALE) {
  return moraleBands.find(band => value >= band.min)!
}

export const sevenClasses = {
  shield: { name: '방패병', role: 'shieldInfantry', attack: 15, defense: 14, move: 2, range: 1, initiative: 0 },
  spear: { name: '창병', role: 'pikeman', attack: 16, defense: 7, move: 3, range: 1, initiative: 10 },
  cavalry: { name: '기병', role: 'lightCavalry', attack: 18, defense: 5, move: 4, range: 1, initiative: 20 },
  crossbow: { name: '노병', role: 'crossbowman', attack: 15, defense: 4, move: 2, range: 2, initiative: 0 },
} as const
export type SevenClass = keyof typeof sevenClasses
export type SevenLoadout = { traits: [string | null, string | null]; arts: [string | null, string | null] }
export type SevenEffectKind = 'attack' | 'defense' | 'guard' | 'move' | 'pin' | 'immune' | 'counter' | 'confusion' | 'noCounter' | 'mark' | 'link' | 'protect' | 'strategyDamage' | 'silence' | 'burn'
export const SEVEN_EFFECT_TURNS = 2
export type SevenEffect = { kind: SevenEffectKind; value: number; until: number; source: string }
export type SevenState = {
  ranked?: boolean
  loadout: SevenLoadout; cooldowns: Record<string, number>; effects: SevenEffect[]; turn: number; begunRound: number
  healed: number; survived: boolean; moved: number; lastArt?: string; lastSchool?: string; lastTarget?: string
  moraleLosses?: number; previousCell?: {x:number;y:number}
  charged?: boolean; hurt?: boolean; daily: Record<string, number>; pinImmuneUntil: number
  statusImmuneUntil?: Partial<Record<'confusion' | 'pin' | 'silence', number>>
}
type Passive = { description: string; attack?: number; guard?: number; condition?: string; aura?: number; flag?: string }
export const passiveRules: Record<string, Passive> = {
  leader: { description: '자신이나 인접 아군이 적을 격파하면 주변 아군 사기 +8. 하루 1회.', flag: 'leader' },
  benevolent: { description: '병력 절반 이하인 인접 아군이 받는 피해 10% 감소.', flag: 'benevolent' },
  terror: { description: '적 격파 시 주변 적의 사기 -10.', flag: 'terror' },
  morale: { description: '사기가 자신보다 낮은 적에게 피해 +15%.', attack: 15, condition: 'morale' },
  support: { description: '자신이 부여하는 공격·방어 강화 효과 +20%.', flag: 'support' },
  supply: { description: '인접 아군이 받는 회복량 +15%. 동일 효과 중첩 불가.', flag: 'supply' },
  stillGuard: { description: '이동하지 않은 상태에서 받는 피해 15% 감소.', guard: 15, condition: 'still' },
  discipline: { description: '병력 절반 이상일 때 저지 면역.', flag: 'discipline' },
  waterGuard: { description: '강가·다리·관문에서 받는 피해 15% 감소.', guard: 15, condition: 'waterGate' },
  fort: { description: '성벽·성문·병영에서 자신과 인접 아군의 피해 10% 감소.', flag: 'fort' },
  captainGuard: { description: '인접한 다른 총대장이 받는 피해 30% 대신 부담.', flag: 'captainGuard' },
  immortal: { description: '전투당 한 번 치명상에서 병력 1로 생존.', flag: 'immortal' },
  rear: { description: '인접 아군의 차례 시작 시 저지 해제. 하루 1회.', flag: 'rear' },
  woundedGuard: { description: '병력 절반 이하일 때 받는 피해 15% 감소.', guard: 15, condition: 'wounded' },
  mighty: { description: '병력이 절반 이상인 적에게 물리 공격 피해 +15%.', attack: 15, condition: 'healthyTargetPhysical' },
  surrounded: { description: '인접 적 하나당 피해 +5%. 최대 +15%.', flag: 'surrounded' },
  brave: { description: '인접 적이 둘 이상이면 받는 피해 15% 감소. 저지 지속 1차례 감소.', flag: 'brave' },
  momentum: { description: '이동한 칸마다 물리 피해 +4%. 최대 +16%.', flag: 'momentum' },
  revenge: { description: '인접 아군 피격 시 사거리 내 공격자에게 약한 보복 공격. 하루 1회.', flag: 'revenge' },
  wounded: { description: '병력 절반 이하일 때 피해 +15%, 받는 피해 10% 감소.', attack: 15, guard: 10, condition: 'wounded' },
  hurt: { description: '피격 후 다음 직접 공격 피해 +15%. 중첩 불가.', attack: 15, condition: 'hurt' },
  isolatedTarget: { description: '다른 적과 인접하지 않은 대상에게 피해 +15%.', attack: 15, condition: 'isolatedTarget' },
  breakGuard: { description: '방어 강화 상태인 적에게 피해 +15%.', attack: 15, condition: 'buffedTarget' },
  agile: { description: '공격 전법 사용 후 안전한 인접 빈칸으로 1칸 자동 이탈.', flag: 'agile' },
  terrain: { description: '숲·산지 이동 비용 -1. 최소 1.', flag: 'terrain' },
  rescue: { description: '병력 절반 이하인 아군과 인접하면 피해 +15%.', attack: 15, condition: 'woundedAlly' },
  nightRaid: { description: '전투 첫 공격 또는 물가에서 시작한 공격 피해 +15%. 중첩 불가.', attack: 15, condition: 'firstOrWater' },
  force: { description: '무력이 자신보다 낮은 적에게 물리 공격 피해 +15%.', attack: 15, condition: 'force' },
  firstDay: { description: '그날 아군 최초의 직접 공격 피해 +15%.', attack: 15, condition: 'firstDay' },
  alone: { description: '인접 아군 없이 공격하면 피해 +15%.', attack: 15, condition: 'alone' },
  hybrid: { description: '물리·책략 공격을 번갈아 하면 피해 +15%.', flag: 'hybrid' },
  movingShot: { description: '2칸 이상 이동한 차례의 사격 피해 +15%.', attack: 15, condition: 'movingShot' },
  stillShot: { description: '이동하지 않은 차례의 사격 피해 +15%.', attack: 15, condition: 'stillShot' },
  farShot: { description: '거리 2칸 이상인 적에게 사격 피해 +15%.', attack: 15, condition: 'farShot' },
  repeat: { description: '직전 공격과 같은 대상을 공격하면 피해 +15%.', attack: 15, condition: 'repeat' },
  close: { description: '인접 적에게 피해 +15%, 인접 적에게 받는 피해 10% 감소.', attack: 15, guard: 10, condition: 'close' },
  firstGuard: { description: '하루에 처음 받는 직접 공격 피해 20% 감소.', flag: 'firstGuard' },
  ambush: { description: '숲·산지·관문에서 시작한 공격 피해 +15%.', attack: 15, condition: 'terrain' },
  cautious: { description: '인접 아군이 둘 이상이면 받는 책략 피해 15% 감소.', guard: 15, condition: 'cautious' },
  cunning: { description: '약화 상태의 적에게 책략 피해 +15%.', attack: 15, condition: 'debuffedStrategy' },
  varied: { description: '직전과 다른 전법을 사용하면 피해·회복·강화 효과 +10%.', flag: 'varied' },
  patience: { description: '대기하면 다음 물리·책략 공격 피해 +20%. 중첩 불가.', flag: 'patience' },
  fire: { description: '화공 및 자신이 남긴 화재 피해 +15%.', flag: 'fire' },
  burning: { description: '불붙은 칸이나 그 인접 칸의 적에게 피해 +15%.', attack: 15, condition: 'burning' },
  debuff: { description: '자신이 부여하는 공격·방어 감소 효과 +20%.', flag: 'debuff' },
  multi: { description: '2부대 이상을 맞히는 물리·책략 피해 +10%.', flag: 'multi' },
  pierce: { description: '대상의 방어력 10% 무시.', flag: 'pierce' },
  cruel: { description: '병력 절반 이하인 적에게 부여하는 약화 효과 +20%.', flag: 'cruel' },
  mark: { description: '공격한 적에게 표식. 다른 아군의 다음 공격 피해 +15%.', flag: 'mark' },
  charm: { description: '자신을 직접 공격한 적의 공격력 -10%, 1턴.', flag: 'charm' },
  healShare: { description: '직접 회복받은 양의 30%를 인접 아군에게 공유. 재공유 불가.', flag: 'healShare' },
  first: { description: '전투 첫 직접 공격 피해 +15%.', attack: 15, condition: 'first' },
  healthy: { description: '병력 절반 이상이면 받는 피해 10% 감소.', guard: 10, condition: 'healthy' },
  highShot: { description: '산지에서 사격 피해 +15%.', attack: 15, condition: 'mountain' },
  moraleAura: { description: '인접 아군의 사기 획득량 +20%. 동일 효과 중첩 불가.', flag: 'moraleAura' },
  moreTroops: { description: '자신보다 병력이 적은 적에게 피해 +15%.', attack: 15, condition: 'moreTroops' },
  killHeal: { description: '적 격파 시 자신의 출전 병력 5% 회복.', flag: 'killHeal' },
  fireTarget: { description: '불붙은 칸의 적에게 피해 +15%.', attack: 15, condition: 'fireTarget' },
  deathGuard: { description: '인접 아군이 전사하면 방어력 +15%. 중첩 불가.', flag: 'deathGuard' },
  camp: { description: '병영에서 받는 피해 15% 감소.', guard: 15, condition: 'camp' },
  attackAura: { description: '자신과 인접 아군의 물리 공격 피해 +8%. 중첩 불가.', flag: 'attackAura' },
  debuffed: { description: '약화 상태인 적에게 피해 +15%.', attack: 15, condition: 'debuffed' },
  grouped: { description: '인접 아군이 둘 이상이면 피해 +15%.', attack: 15, condition: 'grouped' },
  full: { description: '병력이 최대일 때 피해 +15%.', attack: 15, condition: 'full' },
  woundedTarget: { description: '병력 절반 이하인 적에게 피해 +15%.', attack: 15, condition: 'woundedTarget' },
  gate: { description: '관문에서 피해 +15%, 받는 피해 10% 감소.', attack: 15, guard: 10, condition: 'gate' },
  lowMorale: { description: '사기가 40 미만인 적에게 부여하는 약화 효과 +20%.', flag: 'lowMorale' },
  damagedTarget: { description: '피해를 받은 적에게 물리 피해 +15%.', attack: 15, condition: 'damagedTarget' },
  captain: { description: '총대장과 인접하면 받는 피해 15% 감소.', guard: 15, condition: 'captain' },
  stillImmune: { description: '이동하지 않았으면 저지 면역.', flag: 'stillImmune' },
  gateGuard: { description: '성문·관문에 인접하면 받는 피해 15% 감소.', guard: 15, condition: 'nearGate' },
  tyranny: { description: '인접 아군의 피해 +10%, 받는 피해 +5%.', flag: 'tyranny' },
  desperate: { description: '생존 아군 수가 적보다 적으면 책략 피해 +15%.', attack: 15, condition: 'outnumbered' },
  opening: { description: '첫 차례 시작에 인접 아군 방어력 +15%, 1턴.', flag: 'opening' },
  allyCounter: { description: '인접 아군이 있으면 반격 피해 +15%.', attack: 15, condition: 'allyCounter' },
  immune: { description: '저지 지속 1차례 감소.', flag: 'immune' },
  terrainBoth: { description: '숲·산지에서 피해 +15%, 받는 피해 10% 감소.', attack: 15, guard: 10, condition: 'terrain' },
  campRange: { description: '병영에서 받는 원거리 피해 15% 감소.', guard: 15, condition: 'campRange' },
  healthyCounter: { description: '병력 절반 이상이면 반격 피해 +15%.', attack: 15, condition: 'healthyCounter' },
  deathHeal: { description: '아군 전사 시 자신의 출전 병력 5% 회복.', flag: 'deathHeal' },
  rangedGuardAura: { description: '인접 노병이 받는 피해 10% 감소.', flag: 'rangedGuardAura' },
  waitAura: { description: '대기 시 인접 아군에게 피해 감소 10% 부여.', flag: 'waitAura' },
  paired: { description: '같은 적에 인접한 아군이 있으면 피해 +15%.', attack: 15, condition: 'paired' },
  debuffAura: { description: '인접 아군이 부여하는 약화 효과 +10%. 중첩 불가.', flag: 'debuffAura' },
  campEnemy: { description: '병영에 인접한 적에게 피해 +15%.', attack: 15, condition: 'campEnemy' },
  unacted: { description: '그날 아직 행동하지 않은 적에게 사격 피해 +15%.', attack: 15, condition: 'unacted' },
  competing: { description: '그날 아군이 적을 격파했으면 피해 +15%.', attack: 15, condition: 'competing' },
  rearSupport: { description: '인접 적이 없으면 회복·강화 효과 +15%.', flag: 'rearSupport' },
  groupedBoth: { description: '인접 아군이 둘 이상이면 피해 +10%, 받는 피해 10% 감소.', attack: 10, guard: 10, condition: 'grouped' },
  army: { description: '생존 아군 수에 따라 강화 효과 +3%. 최대 +15%.', flag: 'army' },
  pairedGuard: { description: '인접 아군이 있으면 받는 피해 10% 감소.', guard: 10, condition: 'ally' },
  waterShot: { description: '강가에서 자신과 인접 아군의 사격 피해 +10%.', flag: 'waterShot' },
  waterDebuff: { description: '물·강가의 적에게 부여하는 약화 효과 +20%.', flag: 'waterDebuff' },
  targetWater: { description: '물·강가의 적에게 사격 피해 +15%.', attack: 15, condition: 'targetWater' },
  moraleGuard: { description: '인접 아군의 사기 손실 30% 감소.', flag: 'moraleGuard' },
  guardFormation: { description: '인접 방패병·창병이 있으면 받는 피해 10% 감소.', guard: 10, condition: 'formation' },
  home: { description: '전투 시작 위치에서 1칸 이내면 받는 피해 15% 감소.', guard: 15, condition: 'home' },
  fortified: { description: '이동하지 않았으면 받는 책략·원거리 피해 15% 감소.', guard: 15, condition: 'fortified' },
  slowed: { description: '이동력이 감소했거나 저지된 적에게 피해 +15%.', attack: 15, condition: 'slowed' },
  defenseAura: { description: '방어 강화 상태인 인접 아군의 피해 5% 감소.', flag: 'defenseAura' },
  bigger: { description: '자신보다 병력이 많은 적에게 피해 +15%.', attack: 15, condition: 'bigger' },
  loneGuard: { description: '공격 후 인접 아군이 없으면 받는 피해 10% 감소.', guard: 10, condition: 'loneGuard' },
  cavalryAura: { description: '인접 기병의 이동 후 공격 피해 +10%.', flag: 'cavalryAura' },
}

export type SevenArt = {
  category?: '전법' | '책략'; politicalHeal?: boolean; moraleCost?: number
  controlChanceBase?: number; effectTurns?: number
  name: string; cooldown: 1 | 2; range: number; target: 'enemy' | 'ally' | 'cell'; school?: 'physical' | 'strategy'
  power?: number; radius?: number; shape?: 'fan' | 'around' | 'chain' | 'aimLine' | 'aimFan'; maxTargets?: number; troop?: SevenClass
  effects?: Partial<Record<SevenEffectKind, number>>; selfEffects?: Partial<Record<SevenEffectKind, number>>
  heal?: number; drain?: number; morale?: number; selfMorale?: number; cleanse?: boolean; removeBuff?: boolean; fire?: boolean
  push?: boolean; movement?: 'approach' | 'through' | 'retreat' | 'rescue' | 'displace' | 'retreatSafe'; requirement?: 'forest' | 'water'
  pierce?: number; hits?: number; trap?: boolean; terrainBonus?: boolean; healthyBonus?: boolean; actedBonus?: boolean
  troopRange?: boolean; extraHitChance?: number; flood?: boolean; strategyPower?: number; igniteChance?: number
  extinguish?: boolean; selfCleanse?: boolean; beforeDamage?: boolean
  statusChance?: boolean; movingPower?: number; linePower?: number
}
const templates: Record<string, Omit<SevenArt, 'name'>> = {
  strike: { cooldown: 2, range: 1, target: 'enemy', school: 'physical', power: 150 },
  quick: { cooldown: 1, range: 1, target: 'enemy', school: 'physical', power: 100 },
  thrust: { cooldown: 1, range: 2, target: 'enemy', school: 'physical', power: 100 },
  sweep: { cooldown: 2, range: 1, target: 'enemy', school: 'physical', power: 70, shape: 'fan', maxTargets: 3 },
  spin: { cooldown: 2, range: 1, target: 'enemy', school: 'physical', power: 70, shape: 'around', maxTargets: 3 },
  charge: { cooldown: 2, range: 3, target: 'enemy', school: 'physical', power: 135, movement: 'approach' },
  through: { cooldown: 2, range: 3, target: 'enemy', school: 'physical', power: 70, movement: 'through', maxTargets: 3 },
  push: { cooldown: 1, range: 1, target: 'enemy', school: 'physical', power: 90, push: true },
  shoot: { cooldown: 1, range: 2, target: 'enemy', school: 'physical', power: 100 },
  longShot: { cooldown: 2, range: 3, target: 'enemy', school: 'physical', power: 135, pierce: 15 },
  double: { cooldown: 2, range: 2, target: 'enemy', school: 'physical', power: 70, hits: 2 },
  twin: { cooldown: 2, range: 2, target: 'enemy', school: 'physical', power: 70, shape: 'chain', maxTargets: 2 },
  volley: { cooldown: 2, range: 2, target: 'enemy', school: 'physical', power: 70, radius: 1, maxTargets: 3 },
  fire: { cooldown: 2, range: 2, target: 'enemy', school: 'strategy', power: 110, fire: true },
  fireArea: { cooldown: 2, range: 2, target: 'enemy', school: 'strategy', power: 55, radius: 1, maxTargets: 3, fire: true },
  fireChain: { cooldown: 2, range: 2, target: 'enemy', school: 'strategy', power: 55, shape: 'chain', maxTargets: 3, fire: true },
  strategy: { cooldown: 2, range: 2, target: 'enemy', school: 'strategy', power: 135 },
  strategyArea: { cooldown: 2, range: 2, target: 'enemy', school: 'strategy', power: 60, radius: 1, maxTargets: 3 },
  debuff: { cooldown: 2, range: 2, target: 'enemy', effects: { attack: -15, defense: -15 } },
  debuffArea: { cooldown: 2, range: 2, target: 'enemy', radius: 1, maxTargets: 3, effects: { defense: -15, move: -1 } },
  slow: { cooldown: 1, range: 2, target: 'enemy', effects: { move: -1 } },
  pin: { cooldown: 2, range: 1, target: 'enemy', school: 'physical', power: 95, effects: { pin: 1 } },
  buff: { cooldown: 2, range: 2, target: 'ally', effects: { attack: 15, defense: 15 } },
  buffArea: { cooldown: 2, range: 0, target: 'ally', radius: 1, maxTargets: 3, effects: { attack: 15, defense: 15 } },
  defend: { cooldown: 2, range: 2, target: 'ally', effects: { guard: 20 } },
  defendArea: { cooldown: 2, range: 0, target: 'ally', radius: 1, maxTargets: 3, effects: { guard: 15 } },
  heal: { cooldown: 2, range: 2, target: 'ally', heal: 10, cleanse: true },
  healArea: { cooldown: 2, range: 0, target: 'ally', radius: 1, maxTargets: 3, heal: 6, cleanse: true },
  cleanse: { cooldown: 1, range: 2, target: 'ally', cleanse: true, effects: { immune: 1 } },
  morale: { cooldown: 2, range: 0, target: 'ally', radius: 1, maxTargets: 3, morale: 15 },
  protect: { cooldown: 2, range: 2, target: 'ally', effects: { protect: 30 }, selfEffects: { guard: 15 } },
  rescue: { cooldown: 2, range: 3, target: 'ally', movement: 'rescue', effects: { guard: 15 }, selfEffects: { guard: 15 } },
  displace: { cooldown: 2, range: 2, target: 'ally', movement: 'displace', effects: { defense: 15 } },
  trap: { cooldown: 2, range: 2, target: 'cell', school: 'strategy', power: 90, trap: true },
  link: { cooldown: 2, range: 2, target: 'enemy', radius: 1, maxTargets: 3, effects: { link: 20 } },
}

export const subTraits: Record<string, Passive & { name: string }> = {
  assault: { name: '맹공', description: '물리 공격 피해 +10%.' },
  strategist: { name: '책사', description: '책략 공격 피해 +10%.' },
  pursuit: { name: '추격', description: '병력 절반 이하인 적에게 피해 +15%.' },
  armorPierce: { name: '파갑', description: '대상의 방어력 10% 무시.' },
  cooperate: { name: '협격', description: '대상과 인접한 다른 아군이 있으면 자신의 물리 공격 피해 +15%.' },
  iron: { name: '철벽', description: '받는 물리 공격 피해 10% 감소.' },
  insight: { name: '간파', description: '받는 책략 피해 10% 감소.' },
  grit: { name: '불굴', description: '병력 30% 이하에서 받는 피해 15% 감소.' },
  calm: { name: '침착', description: '혼란·저지 지속 1차례 감소.' },
  fireproof: { name: '내화', description: '받는 화공·화재 피해 25% 감소.' },
  aide: { name: '보좌', description: '인접 아군이 받는 피해 5% 감소. 중첩 불가.' },
  trail: { name: '험로답파', description: '숲·산지 이동 비용 -1. 최소 1.' },
  haste: { name: '속공', description: '행동 순서 점수 +8.' },
  elated: { name: '고양', description: '적 직접 격파 시 사기 추가 +5로 총 +10 회복. 사기 보상은 행동당 한 번이다. 기존 병력 3% 회복 효과도 적용한다.' },
  medicine: { name: '의술', description: '병력 회복 효과 +20%.' },
  order: { name: '군율', description: '기본 원정의 사기 소모에는 적용되지 않는다. 현행 사기 규칙에서는 발동하지 않는다.' },
  prepare: { name: '정비', description: '대기 시 다음 두 차례 동안 받는 피해 10% 감소.' },
  advance: { name: '진격', description: '2칸 이상 이동한 차례에 물리 공격 피해 +15%.' },
  marksman: { name: '명사', description: '거리 2칸 이상인 적에게 물리 공격 피해 +15%.' },
  counterStrike: { name: '격반', description: '반격 피해 +20%.' },
  tactician: { name: '기략', description: '상태이상에 걸린 적에게 책략 피해 +15%.' },
  learnLightning: { name: '낙뢰 습득', description: '책략 메뉴에서 낙뢰를 사용할 수 있다. 시전 시 사기 25를 소모한다.' },
  fireMastery: { name: '화공', description: '열화의 직접 피해 +15%.' },
  fireFollowup: { name: '화세', description: '화상 상태의 적에게 주는 직접 피해 +15%.' },
  waterMastery: { name: '수공', description: '격류의 직접 피해 +15%.' },
  rockMastery: { name: '낙암', description: '낙석의 직접 피해 +15%.' },
  chainStrategy: { name: '연환', description: '범위 책략으로 적 2부대 이상을 공격할 때 책략 피해 +10%.' },
  heartCapture: { name: '공심', description: '직접 물리 공격의 실피해 10%를 자신의 병력으로 회복. 한 행동당 출전 병력 3% 상한, 전투당 누적 회복 상한 20%. 흡격과 중복 시 더 큰 회복만 적용.' },
  formationGuard: { name: '결진', description: '방패병 또는 창병인 아군과 인접하면 받는 물리 피해 10% 감소.' },
  vigilance: { name: '경계', description: '매 라운드 처음 받는 직접 피해 15% 감소.' },
  clearMind: { name: '명경', description: '받는 확률형 상태이상 성공률 -10%p.' },
  rally: { name: '독려', description: '현행 전법·책략에는 아군 사기 상승 기술이 없어 발동하지 않는다.' },
  guardian: { name: '진호', description: '자신이 부여하는 단일 대상 방어 강화 효과 +3%p.' },
  physician: { name: '명의', description: '현재 병력이 출전 병력의 30% 이하인 아군 치료 효과 +30%. 의술과 중복 시 더 큰 효과만 적용.' },
  loneWolf: { name: '독행', description: '인접 아군이 없으면 물리·책략 피해 +15%.' },
}
export const subArts: Record<string, SevenArt> = {
  strike: { category: '전법', ...templates.quick, name: '강격', troopRange: true, cooldown: 2, power: 120 },
  convert: { category: '전법', ...templates.quick, name: '흡격', troopRange: true, cooldown: 2, power: 90, drain: 30 },
  escort: { category: '전법', ...templates.protect, name: '호위', cooldown: 2, selfEffects: undefined },
  thrust: { category: '전법', ...templates.thrust, name: '연격', troopRange: true, cooldown: 2, power: 60, hits: 2 },
  lightning: { category: '책략', ...templates.strategy, name: '낙뢰', cooldown: 2, power: 60, radius: 1, extraHitChance: 60 },
  fire: { category: '책략', ...templates.fire, name: '열화', power: 100, shape: 'aimLine', maxTargets: 3, effects: { burn: 5 } },
  rock: { category: '책략', ...templates.strategy, name: '낙석', power: 120, effects: { confusion: 1 } },
  water: { category: '책략', ...templates.strategy, name: '격류', power: 100, shape: 'aimFan', maxTargets: 3, flood: true },
  disrupt: { category: '책략', name: '교란', cooldown: 2, range: 2, target: 'enemy', effects: { confusion: 1 } },
  heal: { category: '책략', ...templates.heal, name: '보급', heal: 0.1, politicalHeal: true, cleanse: false },
  calm: { category: '책략', ...templates.cleanse, cooldown: 2, name: '진정', effects: undefined },
  inspire: { category: '책략', ...templates.morale, name: '고무' },
  defend: { category: '전법', ...templates.defend, name: '견수', effects: { guard: 15 } },
  encourage: { category: '전법', ...templates.buff, name: '분발', effects: { attack: 15 } },
  extinguish: { category: '책략', name: '소화', cooldown: 2, range: 2, target: 'cell', extinguish: true },
  shieldWall: { category: '전법', ...templates.defendArea, name: '방패진', troop: 'shield' },
  sweep: { category: '전법', ...templates.sweep, name: '횡격', power: 60, troop: 'spear' },
  spearWall: { category: '전법', ...templates.defend, name: '창벽', range: 0, troop: 'spear', effects: { guard: 15, counter: 20 } },
  charge: { category: '전법', ...templates.quick, cooldown: 2, name: '돌격', power: 110, troop: 'cavalry' },
  breakthrough: { category: '전법', ...templates.through, name: '돌파', range: 1, maxTargets: 1, power: 75, troop: 'cavalry' },
  mountedShot: { category: '전법', ...templates.shoot, name: '가사', range: 2, cooldown: 2, power: 90, troop: 'cavalry' },
  longShot: { category: '전법', ...templates.longShot, name: '원사', cooldown: 2, power: 95, pierce: undefined, troop: 'crossbow' },
  fireArrow: { category: '전법', ...templates.shoot, name: '화시', cooldown: 2, troop: 'crossbow', power: 50, strategyPower: 50, igniteChance: 40 },
  volley: { category: '전법', ...templates.volley, name: '난사', power: 45, maxTargets: 7, troop: 'crossbow' },
  sealStrike: { category: '전법', ...templates.strike, name: '봉격', troopRange: true, power: 80, effects: { noCounter: 1 } },
  sealStrategy: { category: '책략', name: '봉책', cooldown: 2, range: 2, target: 'enemy', effects: { silence: 1 }, statusChance: true },
  intimidate: { category: '책략', name: '위압', cooldown: 2, range: 2, target: 'enemy', effects: { attack: -15 }, statusChance: true },
  advise: { category: '책략', name: '조언', cooldown: 2, range: 2, target: 'ally', effects: { strategyDamage: 15 } },
  shieldPin: { category: '전법', ...templates.pin, name: '쇄진', power: 75, troop: 'shield' },
  shieldRescue: { category: '전법', ...templates.rescue, name: '구원', range: 2, effects: { guard: 10 }, selfEffects: { guard: 10 }, troop: 'shield' },
  spearBreak: { category: '전법', ...templates.strike, name: '관창', power: 85, effects: { defense: -15 }, troop: 'spear' },
  spearSlow: { category: '전법', ...templates.strike, name: '견제', power: 70, effects: { move: -1 }, troop: 'spear' },
  cavalryRush: { category: '전법', ...templates.strike, name: '쇄도', power: 85, movingPower: 125, troop: 'cavalry' },
  cavalryRetreat: { category: '전법', name: '이탈', cooldown: 2, range: 2, target: 'cell', movement: 'retreatSafe', troop: 'cavalry' },
  piercingShot: { category: '전법', ...templates.shoot, name: '관사', cooldown: 2, power: 85, linePower: 60, maxTargets: 2, troop: 'crossbow' },
  markShot: { category: '전법', ...templates.shoot, name: '표사', cooldown: 2, power: 70, effects: { mark: 10 }, troop: 'crossbow' },
}

export type SevenOfficer = { troop: SevenClass; trait: { name: string; rule: string }; art: SevenArt; stats?: readonly number[] }
export const sevenOfficers: Record<string, SevenOfficer> = {}
// Per-officer identity. Enemy attributes are provisional game-design values, not historical ratings.
// name | class | exclusive trait | passive rule | exclusive art | base template | optional enemy stats (force,intelligence,leadership,politics)
const roster = `조조|cavalry|난세의 간웅|leader|패자의 군령|buffArea
관우|spear|무성|mighty|청룡참|strike
하후연|crossbow|신속궁기|movingShot|신속연사|double
곽가|crossbow|귀모|cunning|십승십패|strategy
조인|shield|불락|stillGuard|팔문금쇄|defendArea
장료|cavalry|위진소요|isolatedTarget|소요진 급습|charge
우금|shield|엄정군율|discipline|정예방진|cleanse
순욱|crossbow|왕좌지재|support|왕좌의 보필|buff
전위|shield|고지악래|revenge|쌍극난무|spin
허저|shield|호치|wounded|호후맹격|push
서황|spear|장구직입|breakGuard|대부파진|strike
장합|cavalry|교변|agile|교변습격|quick
등애|cavalry|험로개척|terrain|음평기습|charge
문빙|shield|강하의 방패|waterGuard|요충 봉쇄|pin
만총|shield|견성|fort|수성의 계|defendArea
조홍|shield|구주|captainGuard|구원 돌입|rescue
하후돈|cavalry|독안의 투지|hurt|발시분전|strike
조운|cavalry|일신시담|brave|칠진칠출|through
장비|spear|만인지적|surrounded|장판일갈|sweep
마초|cavalry|서량철기|momentum|금마초의 돌격|charge
감녕|cavalry|금범야습|nightRaid|백기겁영|charge
주태|shield|불굴의 호위|immortal|철신호위|protect
능통|spear|분전구원|rescue|결사돌입|charge
손책|spear|소패왕|terror|강동제패|sweep
황충|crossbow|노익장|stillShot|백보천양|longShot
태사자|crossbow|신궁|farShot|쌍시관적|twin
한당|crossbow|숙련사수|repeat|엄호사격|shoot
정봉|crossbow|설중단병|close|단병급습|quick
서성|shield|의병|firstGuard|의성유인|strategyArea
장임|crossbow|복병장|ambush|낙봉매복|longShot
장익|shield|후군정비|rear|정연한 퇴각|displace
엄안|shield|노장의 절개|woundedGuard|결사항전|heal
제갈량|crossbow|신기묘산|varied|팔진도|strategyArea
사마의|crossbow|은인자중|patience|후발제인|strategy
주유|crossbow|화신|fire|적벽업화|fireArea
육손|crossbow|연영|burning|화소연영|fireChain
가후|crossbow|독사|debuff|이간독계|strategy
방통|crossbow|연환|multi|연환계|link
노숙|crossbow|군수총관|supply|군량 수송|healArea
서서|crossbow|파진|pierce|팔문파쇄|strategy
조창|cavalry|황수아|force|황수맹진|strike
조비|shield|제왕의 위세|morale|위왕의 칙령|debuffArea
악진|spear|선등|firstDay|선등돌파|quick
이전|crossbow|신중한 진군|cautious|간파사격|shoot
순유|crossbow|십이기책|varied|성동격서|debuffArea
정욱|crossbow|냉혹한 계책|cruel|십면매복|trap
유엽|crossbow|기계통달|pierce|벽력투석|strategyArea
유비|shield|인덕|benevolent|도원결의|healArea
위연|spear|기병奇兵|alone|자오곡 기습|charge
법정|crossbow|기정상생|mark|정군산의 계|strategy
초선|crossbow|경국|charm|이간무|debuff
강유|cavalry|문무겸비|hybrid|북벌의 의지|strategy
장각|crossbow|태평도|healShare|창천의 뇌격|strategyArea
정원지|spear|황건선봉|first|선봉찌르기|thrust|72,36,64,30
등무|shield|완강|healthy|방패강타|push|65,28,55,24
고승|crossbow|고지사수|highShot|산중낙석|strategyArea|60,61,58,31
장만성|spear|신상사|moraleAura|황건진군|buffArea|76,58,73,50
관해|spear|군세압박|moreTroops|포위강습|strike|84,40,75,28
배원소|cavalry|약탈|killHeal|노략돌격|charge|68,30,54,22
주창|shield|의협|benevolent|호위분전|quick|82,42,64,30
파재|crossbow|초야매복|ambush|초야화계|fire|65,72,72,45
팽탈|spear|협공태세|paired|협격찌르기|quick|69,43,60,28
하의|shield|잔당결집|deathGuard|결집호령|defendArea|66,36,62,29
황소|crossbow|야화|fireTarget|황야화시|fire|61,64,56,34
한충|shield|병영사수|camp|농성|defend|63,40,61,30
손중|cavalry|패주추격|woundedTarget|퇴로차단|charge|65,35,57,26
장량|spear|인공장군|attackAura|황천난격|sweep|78,53,77,52
엄정|shield|생존본능|woundedGuard|사력저항|quick|62,45,58,30
장보|crossbow|지공장군|slowed|지맥진동|strategyArea|62,83,81,69
이각|cavalry|횡포|debuffed|약탈강습|charge|79,42,76,26
곽사|cavalry|난전|surrounded|난군돌격|through|82,35,74,22
번조|spear|합세|grouped|합세분쇄|quick|78,40,70,25
장제|cavalry|기동엄호|pairedGuard|측면돌입|charge|75,58,74,50
호진|spear|군세과시|full|장창압박|thrust|73,36,64,25
화웅|spear|관문맹장|gate|사수관 참격|strike|92,35,79,22
이숙|crossbow|회유|lowMorale|감언교란|debuff|52,75,55,66
서영|cavalry|추격섬멸|damagedTarget|형양복격|charge|83,66,87,48
동민|shield|권세의존|captain|친위집결|defendArea|59,28,49,22
우보|shield|진영고수|stillImmune|군진방비|defendArea|66,35,61,24
여포|cavalry|천하무쌍|alone|무쌍방천극|sweep|100,28,93,18
왕방|spear|문전수비|gateGuard|문전봉쇄|pin|62,32,55,26
동탁|shield|폭정|tyranny|폭군의 군령|buffArea|87,62,82,28
이유|crossbow|독계|debuff|낙양업화|fireArea|28,93,68,81
진궁|crossbow|궁지의 지략|desperate|복양유인|debuffArea|54,92,84,84
장막|shield|거병|opening|의군집결|morale|61,69,71,72
장초|spear|상호지원|allyCounter|지원강습|quick|60,57,61,60
고순|shield|함진영|immune|함진돌파|sweep|87,66,91,48
장패|spear|태산군|terrainBoth|태산습격|sweep|84,55,79,40
안량|cavalry|하북맹장|mighty|백마강습|charge|94,35,83,29
곽도|crossbow|공세주장|support|총공세|buffArea|34,82,54,71
순우경|shield|군량수비|campRange|오소방진|defendArea|74,42,68,35
고람|spear|견진|healthyCounter|진형붕괴|sweep|84,57,78,44
문추|cavalry|맹추|momentum|연진추격|charge|95,30,82,22
유벽|shield|잔군규합|deathHeal|잔군분전|quick|67,42,61,35
한맹|cavalry|보급호위|rangedGuardAura|수송로 돌파|through|83,41,73,30
저수|crossbow|지구전|waitAura|견벽청야|defendArea|32,93,88,89
여광|spear|쌍장협공|paired|협공창격|quick|69,39,61,32
심배|shield|사수|fort|결사농성|defendArea|57,81,83,76
봉기|crossbow|모략지원|debuffAura|교란책동|debuffArea|30,83,60,72
한거자|spear|군창경비|campEnemy|군창반격|quick|66,39,60,32
여위황|crossbow|경계사격|unacted|경계화살|shoot|65,44,60,35
원담|cavalry|쟁공|competing|선봉쟁탈|charge|72,50,68,52
원희|crossbow|후방지원|rearSupport|후군엄호|shoot|64,56,61,55
원상|cavalry|명문후계|groupedBoth|친위돌격|charge|70,52,65,49
원소|shield|사세삼공|army|하북총진군|buffArea|70,77,89,83
여상|spear|협공엄호|pairedGuard|합격봉쇄|quick|68,38,60,30
채모|crossbow|수군지휘|waterShot|수진일제사|volley|68,72,78,70
유종|shield|친위의존|pairedGuard|호위명령|defendArea|30,53,40,58
괴월|crossbow|형주지략|waterDebuff|도하교란|debuff|29,88,64,85
장윤|crossbow|수로경계|targetWater|수로제압|shoot|64,52,66,47
부손|crossbow|설득|cruel|사기와해|debuff|25,79,43,77
조순|cavalry|호표선봉|first|호표돌진|charge|77,54,76,42
하후은|cavalry|검위|healthyCounter|청강참|strike|74,40,62,35
모개|shield|군정|moraleGuard|군율정비|cleanse|43,78,70,88
조진|shield|대장군|attackAura|관중방진|buffArea|76,69,87,73
하후무|shield|친병호위|cautious|수비호령|defendArea|41,28,43,35
곽회|crossbow|옹량수비|terrainBoth|험지봉쇄|volley|78,83,87,77
비요|cavalry|측면기습|paired|측익강습|charge|76,54,72,43
대릉|spear|전열유지|guardFormation|장창합격|thrust|71,47,68,40
마준|shield|군성수비|camp|천수수비|defendArea|47,57,52,58
양서|crossbow|양동|mark|허실교란|debuff|53,78,63,64
윤상|spear|현지방어|home|수비창진|defendArea|58,65,60,63
양건|crossbow|군비정비|support|군비지원|buff|47,70,56,71
신비|shield|엄정감군|discipline|군율숙정|cleanse|28,83,60,87
학소|shield|진창철벽|fortified|철벽수성|defendArea|79,78,91,65
왕쌍|cavalry|중갑맹장|slowed|유성추격|strike|88,32,69,24
사마부|shield|후군통솔|defenseAura|후군정비|cleanse|38,82,75,89
손례|spear|용전|bigger|결진분격|sweep|78,73,79,74
진랑|cavalry|유격|loneGuard|유격돌입|charge|73,65,73,56
호준|cavalry|돌격지휘|cavalryAura|기군쇄도|through|80,62,77,51
신평|crossbow|군의조정|debuffAura|전열교란|debuffArea|25,78,51,75
허유|crossbow|군량간파|cunning|보급차단|debuff|24,88,50,63
한호|shield|둔전관리|supply|병영보급|heal|65,73,72,84
장호|spear|장문계승|paired|연격창|quick|77,50,70,44
진태|shield|옹주수비|fort|수비정비|defendArea|78,88,91,82
악침|spear|용맹계승|first|선봉돌파|quick|78,42,67,36
하후패|cavalry|효기|momentum|효기돌격|charge|85,67,80,57`
for (const row of roster.split('\n')) {
  const [name, troop, trait, rule, art, template, stats] = row.split('|')
  if (!passiveRules[rule] || !templates[template] || sevenOfficers[name]) throw new Error(`Invalid Seven officer: ${name}`)
  sevenOfficers[name] = { troop: troop as SevenClass, trait: { name: '없음', rule: '' }, art: { ...templates[template], name: art }, stats: stats?.split(',').map(Number) }
}
const tune = (name: string, patch: Partial<SevenArt>) => Object.assign(sevenOfficers[name].art, patch)
tune('만총', { effects: { guard: 18 } })
tune('심배', { selfEffects: { counter: 15 } })
tune('진태', { morale: 5 })
tune('조조', { morale: 10 }); tune('관우', { healthyBonus: true, power: 135 })
tune('곽가', { beforeDamage: true, power: 110, effects: { attack: -15, defense: -15 } })
tune('조인', { selfEffects: { guard: 20 } }); tune('장료', { power: 115, effects: { defense: -15 }, morale: -10 })
tune('우금', { range: 0, radius: 1, maxTargets: 3 }); tune('순욱', { cleanse: true })
tune('허저', { cooldown: 2, power: 135 }); tune('서황', { power: 135, removeBuff: true })
tune('장합', { cooldown: 2, power: 120, selfEffects: { guard: 10 } }); tune('등애', { terrainBonus: true })
tune('하후돈', { selfCleanse: true, power: 135 }); tune('장비', { power: 55, effects: { attack: -15 } })
tune('마초', { push: true }); tune('감녕', { power: 115, morale: -15 })
tune('능통', { power: 115, selfEffects: { guard: 10 } }); tune('손책', { selfMorale: 10 })
tune('한당', { cooldown: 2, power: 115, selfEffects: { guard: 10 } }); tune('정봉', { cooldown: 2, power: 115, effects: { attack: -15 } })
tune('서성', { power: 55, effects: { move: -1 } }); tune('장임', { power: 120, terrainBonus: true })
tune('엄안', { range: 0, heal: 8, effects: { guard: 15, counter: 15 } })
tune('제갈량', { power: 55, effects: { move: -1 } }); tune('사마의', { power: 125, actedBonus: true })
tune('가후', { power: 110, effects: { attack: -15, defense: -15 } }); tune('노숙', { morale: 10 })
tune('서서', { power: 120, removeBuff: true }); tune('악진', { cooldown: 2, power: 115, selfEffects: { guard: 10 } })
tune('이전', { cooldown: 2, power: 110, effects: { attack: -15 } }); tune('유엽', { range: 3, power: 65 })
tune('위연', { power: 150, selfEffects: { defense: -15 } }); tune('법정', { power: 115, effects: { mark: 20 } })
tune('초선', { effects: { attack: -15, noCounter: 1 }, morale: -10 }); tune('강유', { selfMorale: 15 })
tune('장각', { power: 60, morale: -10 }); tune('팽탈', { power: 90, effects: { defense: -15 } })
tune('파재', { power: 100 }); tune('주창', { cooldown: 2, power: 115, selfEffects: { guard: 15 } })
tune('한충', { range: 0, cleanse: true }); tune('손중', { power: 115, effects: { move: -1 } })
tune('엄정', { power: 90, selfEffects: { guard: 10 } }); tune('장보', { power: 55, effects: { move: -1 } })
tune('이각', { power: 115, effects: { attack: -15 } }); tune('호진', { power: 90, effects: { move: -1 } })
tune('이숙', { effects: { attack: -15 }, morale: -15 }); tune('서영', { power: 110, effects: { pin: 1 } })
tune('장제', { movement: 'retreat', power: 120 }); tune('여포', { selfEffects: { defense: -15 } })
tune('동탁', { effects: { attack: 20 }, morale: 15 }); tune('고순', { power: 60, removeBuff: true })
tune('곽도', { effects: { attack: 20, defense: -10 } }); tune('순우경', { extinguish: true })
tune('고람', { power: 55, effects: { defense: -10 } }); tune('유벽', { power: 90, selfEffects: { guard: 10 } })
tune('문추', { healthyBonus: true, power: 125 }); tune('한맹', { cleanse: true })
tune('여광', { power: 90, morale: -10 }); tune('봉기', { effects: { attack: -15 } })
tune('한거자', { power: 90, selfEffects: { counter: 15 } }); tune('여위황', { power: 90, effects: { move: -1 } })
tune('원담', { selfMorale: 10 }); tune('원희', { cooldown: 2, power: 115, selfEffects: { guard: 10 } })
tune('원상', { selfMorale: 10 }); tune('원소', { effects: { attack: 15 }, morale: 15 })
tune('여상', { power: 90, effects: { move: -1 } }); tune('채모', { terrainBonus: true })
tune('괴월', { effects: { attack: -15, move: -1 } }); tune('장윤', { cooldown: 2, power: 95, effects: { move: -1 } })
tune('부손', { cooldown: 1, effects: { defense: -10 }, morale: -20 }); tune('조순', { push: true })
tune('하후은', { power: 135, pierce: 15 }); tune('모개', { morale: 10 })
tune('곽회', { power: 55, effects: { move: -1 } }); tune('비요', { cooldown: 1, power: 95 })
tune('대릉', { power: 100 }); tune('양서', { effects: { defense: -15 }, morale: -10 })
tune('양건', { effects: { defense: 15 }, cleanse: true }); tune('신비', { range: 0, radius: 1, maxTargets: 3, morale: 10 })
tune('사마부', { range: 0, radius: 1, maxTargets: 3, morale: 10 }); tune('학소', { effects: { guard: 20, immune: 1 } })
tune('왕쌍', { power: 135, effects: { move: -1 } }); tune('손례', { selfEffects: { guard: 10 } })
tune('진랑', { movement: 'retreat', power: 125 }); tune('호준', { selfMorale: 10 })

export const signatureId = (name: string) => 'signature:' + name
export function sevenRoleFor(name: string): Role { return sevenClasses[sevenOfficers[name].troop].role }
export const emptySlots = (): SevenLoadout => ({ traits: [null,null], arts: [null,null] })

// Every ranked officer has one explicitly assigned public trait and one public art.
const fixed: Record<string, [trait: string, art: string]> = {
  조조: ['rally','inspire'], 관우: ['assault','strike'], 하후연: ['advance','longShot'],
  곽가: ['tactician','lightning'], 조인: ['iron','shieldWall'], 장료: ['advance','breakthrough'],
  우금: ['order','defend'], 순욱: ['physician','heal'], 전위: ['counterStrike','strike'],
  허저: ['grit','strike'], 서황: ['armorPierce','sweep'], 장합: ['haste','breakthrough'],
  등애: ['trail','charge'], 문빙: ['calm','shieldPin'], 만총: ['aide','escort'],
  조홍: ['guardian','shieldRescue'], 하후돈: ['grit','charge'], 조운: ['advance','breakthrough'],
  장비: ['assault','sweep'], 마초: ['advance','charge'], 감녕: ['heartCapture','charge'],
  주태: ['grit','escort'], 능통: ['cooperate','thrust'], 손책: ['elated','thrust'],
  황충: ['marksman','volley'], 태사자: ['marksman','volley'], 한당: ['order','markShot'],
  정봉: ['pursuit','volley'], 서성: ['insight','shieldWall'], 장임: ['vigilance','volley'],
  장익: ['prepare','strike'], 엄안: ['grit','defend'], 제갈량: ['chainStrategy','rock'],
  사마의: ['clearMind','lightning'], 주유: ['chainStrategy','fire'], 육손: ['tactician','fire'],
  가후: ['tactician','rock'], 방통: ['chainStrategy','rock'], 노숙: ['medicine','heal'],
  서서: ['strategist','disrupt'], 조창: ['assault','charge'], 조비: ['order','encourage'],
  악진: ['pursuit','strike'], 이전: ['aide','encourage'], 순유: ['strategist','rock'],
  정욱: ['tactician','sealStrategy'], 유엽: ['strategist','fire'], 유비: ['physician','heal'],
  위연: ['loneWolf','thrust'], 법정: ['insight','disrupt'], 초선: ['aide','inspire'],
  강유: ['clearMind','breakthrough'], 장각: ['physician','heal'], 정원지: ['order','strike'],
  등무: ['calm','defend'], 고승: ['prepare','encourage'], 장만성: ['rally','inspire'],
  관해: ['assault','spearBreak'], 배원소: ['pursuit','convert'], 주창: ['guardian','shieldRescue'],
  파재: ['fireproof','fire'], 팽탈: ['cooperate','sealStrike'], 하의: ['formationGuard','shieldWall'],
  황소: ['fireproof','fireArrow'], 한충: ['prepare','defend'], 손중: ['pursuit','charge'],
  장량: ['rally','inspire'], 엄정: ['grit','defend'], 장보: ['tactician','rock'],
  이각: ['heartCapture','cavalryRush'], 곽사: ['assault','breakthrough'], 번조: ['formationGuard','spearBreak'],
  장제: ['vigilance','mountedShot'], 호진: ['counterStrike','spearSlow'], 화웅: ['assault','thrust'],
  이숙: ['tactician','intimidate'], 서영: ['pursuit','charge'], 동민: ['aide','escort'],
  우보: ['formationGuard','shieldWall'], 여포: ['loneWolf','thrust'], 왕방: ['formationGuard','spearWall'],
  동탁: ['rally','inspire'], 이유: ['tactician','fire'], 진궁: ['clearMind','longShot'],
  장막: ['rally','inspire'], 장초: ['cooperate','sealStrike'], 고순: ['calm','strike'],
  장패: ['trail','thrust'], 안량: ['assault','charge'], 곽도: ['aide','advise'],
  순우경: ['fireproof','extinguish'], 고람: ['counterStrike','spearBreak'], 문추: ['advance','charge'],
  유벽: ['grit','shieldRescue'], 한맹: ['vigilance','breakthrough'], 저수: ['prepare','longShot'],
  여광: ['cooperate','thrust'], 심배: ['guardian','strike'], 봉기: ['tactician','intimidate'],
  한거자: ['counterStrike','spearWall'], 여위황: ['marksman','piercingShot'], 원담: ['assault','cavalryRush'],
  원희: ['aide','markShot'], 원상: ['cooperate','charge'], 원소: ['rally','inspire'],
  여상: ['formationGuard','spearSlow'], 채모: ['chainStrategy','volley'], 유종: ['aide','escort'],
  괴월: ['tactician','water'], 장윤: ['marksman','piercingShot'], 부손: ['clearMind','sealStrategy'],
  조순: ['advance','cavalryRush'], 하후은: ['counterStrike','charge'], 모개: ['order','calm'],
  조진: ['guardian','shieldWall'], 하후무: ['vigilance','escort'], 곽회: ['trail','longShot'],
  비요: ['cooperate','breakthrough'], 대릉: ['formationGuard','spearWall'], 마준: ['prepare','shieldWall'],
  양서: ['tactician','markShot'], 윤상: ['formationGuard','defend'], 양건: ['insight','advise'],
  신비: ['order','calm'], 학소: ['iron','strike'], 왕쌍: ['assault','cavalryRush'],
  사마부: ['guardian','shieldWall'], 손례: ['cooperate','spearBreak'], 진랑: ['loneWolf','cavalryRetreat'],
  호준: ['advance','breakthrough'], 신평: ['clearMind','sealStrategy'], 허유: ['tactician','longShot'],
  한호: ['physician','heal'], 장호: ['cooperate','thrust'], 진태: ['guardian','shieldWall'],
  악침: ['advance','spearBreak'], 하후패: ['advance','cavalryRush'],
}

// Approved second and third slots, in order: two traits followed by two arts.
const assignedExtras: Record<string, [string, string, string, string]> = {
  조조: ['strategist','aide','lightning','calm'],
  관우: ['armorPierce','heartCapture','spearBreak','spearWall'],
  하후연: ['haste','marksman','piercingShot','markShot'],
  곽가: ['strategist','haste','disrupt','sealStrategy'],
  조인: ['formationGuard','cooperate','shieldPin','sealStrike'],
  장료: ['cooperate','order','cavalryRush','inspire'],
  우금: ['iron','guardian','shieldPin','calm'],
  순욱: ['aide','insight','advise','calm'],
  전위: ['vigilance','heartCapture','shieldRescue','escort'],
  허저: ['assault','counterStrike','convert','escort'],
  서황: ['order','formationGuard','spearBreak','spearSlow'],
  장합: ['trail','vigilance','charge','cavalryRetreat'],
  등애: ['strategist','tactician','water','sealStrategy'],
  문빙: ['formationGuard','counterStrike','shieldWall','strike'],
  만총: ['clearMind','guardian','defend','intimidate'],
  조홍: ['vigilance','cooperate','defend','sealStrike'],
  하후돈: ['iron','counterStrike','escort','sealStrike'],
  조운: ['vigilance','calm','charge','cavalryRetreat'],
  장비: ['grit','counterStrike','spearWall','sealStrike'],
  마초: ['assault','armorPierce','cavalryRush','mountedShot'],
  감녕: ['trail','pursuit','mountedShot','water'],
  주태: ['vigilance','elated','sealStrike','shieldRescue'],
  능통: ['vigilance','advance','spearBreak','spearSlow'],
  손책: ['advance','rally','spearBreak','inspire'],
  황충: ['assault','armorPierce','longShot','piercingShot'],
  태사자: ['vigilance','cooperate','longShot','markShot'],
  한당: ['cooperate','prepare','piercingShot','encourage'],
  정봉: ['assault','haste','sealStrike','fireArrow'],
  서성: ['fireproof','aide','extinguish','shieldPin'],
  장임: ['armorPierce','formationGuard','piercingShot','sealStrike'],
  장익: ['order','cooperate','encourage','shieldRescue'],
  엄안: ['counterStrike','clearMind','shieldPin','strike'],
  제갈량: ['strategist','learnLightning','water','advise'],
  사마의: ['insight','strategist','sealStrategy','water'],
  주유: ['strategist','fireMastery','water','inspire'],
  육손: ['calm','fireFollowup','intimidate','water'],
  가후: ['vigilance','strategist','sealStrategy','intimidate'],
  방통: ['tactician','insight','water','sealStrategy'],
  노숙: ['rally','guardian','inspire','defend'],
  서서: ['clearMind','haste','lightning','calm'],
  조창: ['elated','counterStrike','thrust','encourage'],
  조비: ['aide','rally','inspire','sealStrategy'],
  악진: ['advance','order','spearSlow','sealStrike'],
  이전: ['cooperate','insight','markShot','defend'],
  순유: ['tactician','vigilance','sealStrategy','advise'],
  정욱: ['strategist','order','intimidate','lightning'],
  유엽: ['chainStrategy','prepare','piercingShot','extinguish'],
  유비: ['rally','aide','inspire','escort'],
  위연: ['trail','heartCapture','spearBreak','strike'],
  법정: ['tactician','rockMastery','rock','intimidate'],
  초선: ['rally','clearMind','intimidate','calm'],
  강유: ['strategist','tactician','disrupt','rock'],
  장각: ['rally','learnLightning','inspire','lightning'],
  정원지: ['vigilance','advance','spearSlow','encourage'],
  등무: ['vigilance','formationGuard','sealStrike','shieldPin'],
  고승: ['aide','order','longShot','calm'],
  장만성: ['cooperate','order','sweep','spearSlow'],
  관해: ['heartCapture','grit','thrust','spearWall'],
  배원소: ['assault','vigilance','charge','mountedShot'],
  주창: ['assault','vigilance','defend','strike'],
  파재: ['chainStrategy','vigilance','fireArrow','extinguish'],
  팽탈: ['formationGuard','vigilance','sweep','spearSlow'],
  하의: ['cooperate','calm','shieldPin','encourage'],
  황소: ['marksman','vigilance','longShot','extinguish'],
  한충: ['iron','order','encourage','sealStrike'],
  손중: ['order','cooperate','sealStrike','encourage'],
  장량: ['guardian','calm','sweep','defend'],
  엄정: ['counterStrike','prepare','escort','strike'],
  장보: ['strategist','clearMind','intimidate','advise'],
  이각: ['loneWolf','assault','charge','cavalryRetreat'],
  곽사: ['advance','armorPierce','charge','mountedShot'],
  번조: ['order','counterStrike','spearWall','sealStrike'],
  장제: ['aide','haste','cavalryRetreat','calm'],
  호진: ['iron','vigilance','spearWall','strike'],
  화웅: ['pursuit','grit','convert','spearBreak'],
  이숙: ['strategist','insight','water','advise'],
  서영: ['cooperate','order','mountedShot','sealStrike'],
  동민: ['formationGuard','vigilance','shieldWall','sealStrike'],
  우보: ['order','iron','shieldPin','escort'],
  여포: ['counterStrike','assault','cavalryRush','charge'],
  왕방: ['prepare','counterStrike','spearSlow','escort'],
  동탁: ['vigilance','assault','convert','encourage'],
  이유: ['clearMind','strategist','rock','intimidate'],
  진궁: ['strategist','tactician','disrupt','water'],
  장막: ['guardian','clearMind','defend','intimidate'],
  장초: ['aide','guardian','defend','encourage'],
  고순: ['order','counterStrike','shieldWall','shieldPin'],
  장패: ['advance','clearMind','sweep','spearSlow'],
  안량: ['pursuit','vigilance','convert','cavalryRush'],
  곽도: ['insight','rally','sealStrategy','inspire'],
  순우경: ['vigilance','guardian','defend','sealStrike'],
  고람: ['iron','armorPierce','spearWall','sweep'],
  문추: ['elated','grit','breakthrough','sealStrike'],
  유벽: ['aide','insight','defend','shieldPin'],
  한맹: ['cooperate','iron','defend','charge'],
  저수: ['clearMind','aide','sealStrategy','heal'],
  여광: ['formationGuard','order','spearBreak','spearSlow'],
  심배: ['clearMind','aide','defend','intimidate'],
  봉기: ['strategist','calm','lightning','sealStrategy'],
  한거자: ['fireproof','prepare','sealStrike','extinguish'],
  여위황: ['assault','vigilance','longShot','sealStrike'],
  원담: ['loneWolf','vigilance','mountedShot','cavalryRetreat'],
  원희: ['order','cooperate','encourage','longShot'],
  원상: ['order','aide','encourage','escort'],
  원소: ['aide','guardian','defend','advise'],
  여상: ['cooperate','vigilance','sweep','spearWall'],
  채모: ['strategist','formationGuard','water','defend'],
  유종: ['order','medicine','heal','calm'],
  괴월: ['medicine','waterMastery','heal','sealStrategy'],
  장윤: ['cooperate','prepare','fireArrow','markShot'],
  부손: ['insight','strategist','lightning','calm'],
  조순: ['cooperate','haste','breakthrough','inspire'],
  하후은: ['armorPierce','grit','sealStrike','defend'],
  모개: ['medicine','guardian','heal','defend'],
  조진: ['formationGuard','rally','defend','inspire'],
  하후무: ['calm','prepare','defend','calm'],
  곽회: ['marksman','vigilance','fireArrow','markShot'],
  비요: ['haste','guardian','cavalryRush','defend'],
  대릉: ['calm','counterStrike','spearBreak','spearSlow'],
  마준: ['aide','fireproof','extinguish','shieldPin'],
  양서: ['strategist','haste','intimidate','fire'],
  윤상: ['guardian','physician','heal','calm'],
  양건: ['aide','guardian','defend','heal'],
  신비: ['medicine','insight','heal','sealStrategy'],
  학소: ['prepare','fireproof','shieldWall','extinguish'],
  왕쌍: ['pursuit','grit','convert','charge'],
  사마부: ['medicine','insight','defend','heal'],
  손례: ['guardian','insight','defend','intimidate'],
  진랑: ['insight','trail','mountedShot','sealStrike'],
  호준: ['calm','formationGuard','charge','defend'],
  신평: ['order','rally','inspire','intimidate'],
  허유: ['strategist','haste','rock','sealStrategy'],
  한호: ['order','aide','calm','escort'],
  장호: ['pursuit','haste','sealStrike','sweep'],
  진태: ['clearMind','cooperate','defend','intimidate'],
  악침: ['assault','calm','spearSlow','thrust'],
  하후패: ['marksman','insight','mountedShot','cavalryRetreat'],
}
export function baseSkills(name: string) {
  const [traitId, artId] = fixed[name]
  return { traitId, artId, trait: subTraits[traitId], art: subArts[artId] }
}
export function hasTrait(name: string, state: SevenState, id: string) {
  return state.loadout.traits.includes(id) || !!state.ranked && baseSkills(name).traitId === id
}
export function assignedSkills(name: string): { traits: [string,string,string]; arts: [string,string,string] } {
  const [trait, art] = fixed[name]
  const [trait2, trait3, art2, art3] = assignedExtras[name]
  return { traits: [trait, trait2, trait3], arts: [art, art2, art3] }
}
export function assignedSlots(name: string, _stage: number): SevenLoadout {
  const assigned = assignedSkills(name)
  return {
    traits: [assigned.traits[1], assigned.traits[2]],
    arts: [assigned.arts[1], assigned.arts[2]],
  }
}
export function enemySlots(name: string, stage: number): SevenLoadout {
  return assignedSlots(name, stage)
}
export function defaultSevenLoadout(name: string): SevenLoadout {
  const troop = sevenOfficers[name].troop
  const signature = sevenOfficers[name].art
  if (signature.target === 'ally') return { traits: ['medicine', 'aide'], arts: ['heal', 'defend'] }
  if (signature.school === 'strategy') return { traits: ['strategist', 'haste'], arts: ['fire', 'disrupt'] }
  return {
    traits: troop === 'shield' ? ['iron', 'aide'] : troop === 'crossbow' ? ['assault', 'haste'] : ['assault', 'insight'],
    arts: troop === 'shield' ? ['strike', 'shieldWall'] : troop === 'spear' ? ['thrust', 'sweep']
      : troop === 'cavalry' ? ['charge', 'breakthrough'] : ['longShot', 'volley'],
  }
}
export function validSevenLoadout(name: string, value: unknown): value is SevenLoadout {
  if (!value || typeof value !== 'object' || !sevenOfficers[name]) return false
  const { traits, arts } = value as SevenLoadout
  if (!Array.isArray(traits) || !Array.isArray(arts) || traits.length !== 2 || arts.length !== 2) return false
  const troop = sevenOfficers[name].troop
  return [traits, arts].every(list => list.filter(Boolean).length === new Set(list.filter(Boolean)).size)
    && traits.every(id => id === null || typeof id === 'string' && Object.hasOwn(subTraits, id))
    && arts.every(id => id === null || typeof id === 'string' && Object.hasOwn(subArts, id) && (!subArts[id].troop || subArts[id].troop === troop))
}
export function makeSevenState(name: string, value?: SevenLoadout): SevenState {
  const selected = validSevenLoadout(name, value) ? value : defaultSevenLoadout(name)
  return { loadout: { traits: [...selected.traits], arts: [...selected.arts] }, cooldowns: {}, effects: [], turn: 0,
    begunRound: 0, healed: 0, survived: false, moved: 0, daily: {}, pinImmuneUntil: -1 }
}
const fixedTroopArts: Record<SevenClass, readonly string[]> = {
  shield: ['shieldWall', 'shieldPin', 'shieldRescue', 'escort', 'strike'],
  spear: ['sweep', 'spearWall', 'spearBreak', 'spearSlow', 'thrust'],
  cavalry: ['charge', 'breakthrough', 'mountedShot', 'cavalryRush', 'cavalryRetreat'],
  crossbow: ['longShot', 'fireArrow', 'volley', 'piercingShot', 'markShot'],
}
const commonStrategies = ['lightning', 'fire', 'rock', 'water', 'disrupt', 'sealStrategy', 'heal', 'calm']
const fixedArtChanges: Record<string, Partial<SevenArt>> = {
  shieldPin: { moraleCost: 20, controlChanceBase: 70, effectTurns: 1 },
  spearSlow: { moraleCost: 20, controlChanceBase: 80 },
  markShot: { moraleCost: 20 },
  spearBreak: { power: 65, strategyPower: 20 },
  mountedShot: { power: 70, strategyPower: 20 },
  cavalryRetreat: { moraleCost: 10 },
  lightning: { moraleCost: 25 }, fire: { moraleCost: 25 },
  rock: { moraleCost: 25 }, water: { moraleCost: 25 },
  disrupt: { moraleCost: 20 }, sealStrategy: { moraleCost: 20 },
  calm: { moraleCost: 10 },
}
const fixedArtsByTroop = Object.fromEntries(Object.entries(fixedTroopArts).map(([troop, ids]) => [
  troop,
  [...ids, ...commonStrategies].map(id => ({
    id, art: { ...subArts[id], moraleCost: 15, ...fixedArtChanges[id] },
  })),
])) as Record<SevenClass, { id: string; art: SevenArt }[]>

export function sevenFixedArts(name: string, state?: SevenState) {
  const arts = fixedArtsByTroop[sevenOfficers[name].troop]
  const knowsLightning = state ? hasTrait(name, state, 'learnLightning') : assignedSkills(name).traits.includes('learnLightning')
  return knowsLightning ? arts : arts.filter(({ id }) => id !== 'lightning')
}

export function sevenArts(name: string, state: SevenState): { id: string; art: SevenArt }[] {
  if (state.ranked) return sevenFixedArts(name, state)
  return [{ id: signatureId(name), art: sevenOfficers[name].art }, ...state.loadout.arts.flatMap(id => id ? [{ id, art: subArts[id] }] : [])]
}
export const sevenArtKinds = ['공격', '방어', '책략', '보조'] as const
export function sevenArtKind(art: SevenArt): typeof sevenArtKinds[number] {
  if (art.power && art.school === 'physical') return '공격'
  if (art.target === 'enemy' || art.trap) return '책략'
  const effects = art.effects
  if (effects?.guard || effects?.protect || (effects?.defense && !effects.attack)) return '방어'
  return '보조'
}
export function sevenArtCategory(art: SevenArt): '전법' | '책략' {
  return art.category ?? (sevenArtKind(art) === '책략' ? '책략' : '전법')
}
export function sevenArtDescription(art: SevenArt) {
  const text: string[] = []
  if (art.power) text.push(`${art.school === 'strategy' ? '책략' : '물리'} ${art.power}%${art.hits ? ` ×${art.hits}` : ''}`)
  if (art.movingPower) text.push(`이동 후 물리 ${art.movingPower}%`)
  if (art.extraHitChance) text.push(`1~3회 · 범위 전체 추가 타격 확률 ${art.extraHitChance}%`)
  if (art.strategyPower) text.push(`+ 책략 ${art.strategyPower}%`)
  if (art.igniteChance) text.push(`발화 ${art.igniteChance}%`)
  if (art.flood) text.push('수상 2턴 · 해당 칸의 부대 공격력 -15%')
  if (art.shape === 'fan') text.push('범위 부채꼴')
  else if (art.shape === 'aimLine') text.push('범위 직선 3칸')
  else if (art.shape === 'aimFan') text.push('범위 부채꼴 3칸')
  else if (art.linePower) text.push(`직선 뒤의 적 추가 물리 ${art.linePower}%`)
  else if (art.radius || art.extinguish) text.push(`범위 ${(art.extinguish ? 1 : art.radius!) + 1}hex`)
  if (art.maxTargets && art.maxTargets > 1) text.push(`최대 ${art.maxTargets}부대`)
  if (art.drain) text.push(`대상 실제 피해의 ${art.drain}% 병력 흡수 · 최초 출전 병력까지 회복`)
  if (art.heal) text.push(art.politicalHeal ? `출전 병력의 시전자 정치 × ${art.heal}% 회복 · 최초 출전 병력까지` : `출전 병력 ${art.heal}% 회복 · 누적 상한 20%`)
  const labels: Record<SevenEffectKind, string> = { attack: '물리 공격력', defense: '물리 방어력', guard: '피해 감소', move: '이동력', pin: '저지', immune: '저지 면역', counter: '반격 피해', confusion: '혼란', noCounter: '봉쇄', mark: '표식', link: '연결 피해', protect: '피해 대신 부담', strategyDamage: '책략 피해', silence: '봉책', burn: '화상' }
  for (const [key, value] of Object.entries(art.effects ?? {})) {
    if (key === 'burn') text.push(`[화상] 다음 2회 차례 시작 시 최대 병력의 ${value}% 피해`)
    else if (key === 'confusion') text.push(art.power ? '[혼란] 30% + 지력 차이 × 0.5%p' : '[혼란] 지력 차에 따라 10~90% · 다음 행동 2회 불가 · 반격 불가 · 방어력 -10%')
    else if (key === 'pin') text.push('[저지] 이동 불가')
    else if (key === 'noCounter') text.push('[봉쇄] 반격 불가')
    else if (key === 'silence') text.push('[봉책] 책략 사용 불가')
    else if (key === 'mark') text.push(`[표식] 부여자 외 아군의 직접 피해 +${value}%`)
    else if (key === 'immune') text.push('저지 면역')
    else {
      const status = value < 0 ? (key === 'attack' ? '[동요] ' : key === 'defense' ? '[방어약화] ' : key === 'move' ? '[둔화] ' : '') : ''
      text.push(`${status}${labels[key as SevenEffectKind]} ${value > 0 ? '+' : ''}${value}${key === 'move' ? '칸' : '%'}`)
    }
  }
  if (art.controlChanceBase !== undefined) text.push(`성공률 ${art.controlChanceBase}% + 지력 차이 × 0.5%p (0~100%)`)
  if (art.statusChance) text.push('성공률 50% + 지력 차이 × 0.5%p (20~80%)')
  if (art.morale) text.push(`대상 사기 ${art.morale > 0 ? '+' : ''}${art.morale}`)
  if (art.selfMorale) text.push(`자신·인접 아군 사기 +${art.selfMorale}`)
  if (art.selfCleanse) text.push('자신의 약화·상태이상 해제')
  if (art.beforeDamage) text.push('피해 전에 약화 적용')
  if (art.cleanse) text.push('약화·상태이상 해제')
  if (art.removeBuff) text.push('방어 강화 제거')
  if (art.fire && !art.effects?.burn) text.push('발화')
  if (art.push) text.push('1칸 밀치기')
  if (art.pierce) text.push(`방어 ${art.pierce}% 무시`)
  if (art.movement) text.push({ approach: '접근 공격', through: '직선 돌파', retreat: '공격 후 자동 이탈', rescue: '아군 곁으로 이동', displace: '아군을 안전한 인접 빈칸으로 이동', retreatSafe: '위협 밖의 빈칸으로 최대 2칸 이탈' }[art.movement])
  if (art.requirement) text.push(art.requirement === 'forest' ? '숲·산지에서 사용' : '물·강가 대상')
  if (art.terrainBonus) text.push('유리한 지형에서 피해 +15%')
  if (art.healthyBonus) text.push('병력 절반 이상 대상 피해 +10%')
  if (art.actedBonus) text.push('행동한 대상 피해 +15%')
  if (art.trap) text.push('빈칸 함정 · 진입 시 저지 · 시전자당 1개')
  if (art.extinguish) text.push('주변 소화')
  if (art.selfEffects) text.push('자신에게 ' + Object.entries(art.selfEffects).map(([key, v]) => `${labels[key as SevenEffectKind]} ${v! > 0 ? '+' : ''}${v}%`).join(', '))
  if (art.effects || art.selfEffects) text.push(`기본 지속 ${art.effectTurns ?? SEVEN_EFFECT_TURNS}턴`)
  const cost = art.moraleCost === undefined ? `쿨타임 ${art.cooldown - 1}턴` : `사기 ${art.moraleCost} 소모`
  return `[${sevenArtKind(art)}] ${cost} · 사거리 ${art.troopRange ? '병종 사거리' : art.range + 'hex'} · ${text.join(' · ')}`
}
