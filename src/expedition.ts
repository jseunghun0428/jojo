import { BASE_MORALE, assignedSlots, sevenOfficers } from './seven-abilities.ts'
import type { Research } from './research.ts'
import type { CampaignData } from './jo-game.ts'
import type { Stage } from './data.ts'
import { roleFor } from './unit-classes.ts'
import type { Battle } from './combat.ts'
import { OFFICER_TROOPS } from './data.ts'
import type { Campaign } from './campaign.ts'
import { prepareSevenUnit } from './seven-combat.ts'

export const EXPEDITION_FIELD_LIMIT = 5

const originalChapters = [
  { name: '황건의 난', seal: '黃', stages: ['탁현 봉기', '유주 가도', '청주 황야', '광양 매복', '영천 화공', '완성 외곽', '남양 병영', '하곡 추격', '곡양 포위', '광종 결전'], chief: '장각' },
  { name: '반동탁 연합', seal: '虎', stages: ['진류 집결', '산조 회전', '하내 도하', '양인 대치', '사수관 돌파', '성고 협곡', '형양 추격', '낙양 진입', '맹진 나루', '호로관 결전'], chief: '여포' },
  { name: '관도의 패권', seal: '官', stages: ['연주 출병', '복양 시가전', '백마 포위', '연진 도하', '백마 구원', '양무 초소', '원무 측면전', '오소 기습', '창정 잔영', '관도 결전'], chief: '원소' },
  { name: '적벽의 불길', seal: '赤', stages: ['신야 선봉', '박망 숲길', '양양 가도', '당양 퇴로', '장판파 돌파', '강하 수비', '삼강 나루', '남병산 동풍', '오림 화공', '적벽 결전'], chief: '조조' },
  { name: '오장원 북벌', seal: '蜀', stages: ['한중 출사', '기산 선봉', '천수 포위', '가정 산길', '진창 공방', '무도 기습', '음평 잔도', '목문 협로', '위수 대치', '오장원 결전'], chief: '사마의' },
] as const

// Original expedition lineups. The first officer leads the stage's objective battles.
const enemyOfficers = {
  '탁현 봉기': ['정원지', '등무', '고승'],
  '유주 가도': ['등무', '장만성', '팽탈'],
  '청주 황야': ['관해', '배원소', '주창'],
  '광양 매복': ['정원지', '황소', '배원소'],
  '영천 화공': ['파재', '팽탈', '하의', '황소'],
  '완성 외곽': ['장만성', '하의', '한충', '손중'],
  '남양 병영': ['한충', '손중', '황소', '주창'],
  '하곡 추격': ['장량', '엄정', '장보', '고승'],
  '곡양 포위': ['장보', '관해', '하의', '손중', '장만성'],
  '광종 결전': ['장각', '장보', '장량', '고승', '엄정', '파재'],

  '진류 집결': ['이각', '곽사', '번조', '장제'],
  '산조 회전': ['호진', '화웅', '이숙', '서영'],
  '하내 도하': ['동민', '우보', '이각', '곽사'],
  '양인 대치': ['호진', '여포', '왕방', '동민'],
  '사수관 돌파': ['화웅', '호진', '이숙', '번조', '왕방'],
  '성고 협곡': ['서영', '장제', '우보', '이유', '동민'],
  '형양 추격': ['서영', '장제', '가후', '왕방', '번조'],
  '낙양 진입': ['동탁', '이유', '동민', '우보', '이숙'],
  '맹진 나루': ['우보', '가후', '장제', '번조', '동민'],
  '호로관 결전': ['여포', '화웅', '서영', '왕방', '이유'],

  '연주 출병': ['진궁', '장막', '장초', '고순', '장료'],
  '복양 시가전': ['여포', '진궁', '고순', '장료', '장패'],
  '백마 포위': ['안량', '곽도', '순우경', '신평', '저수'],
  '연진 도하': ['문추', '유비', '유벽', '한맹', '고람'],
  '백마 구원': ['안량', '장합', '곽도', '여광', '여상'],
  '양무 초소': ['저수', '한맹', '고람', '심배', '봉기'],
  '원무 측면전': ['장합', '원희', '원담', '여광', '여상'],
  '오소 기습': ['순우경', '한거자', '여위황', '고람', '한맹'],
  '창정 잔영': ['원담', '원희', '원상', '심배', '봉기', '곽도', '신평'],
  '관도 결전': ['원소', '장합', '고람', '저수', '허유'],

  '신야 선봉': ['조인', '이전', '여광', '여상', '조홍', '우금'],
  '박망 숲길': ['하후돈', '우금', '이전', '조홍', '악진', '한호'],
  '양양 가도': ['채모', '유종', '괴월', '장윤', '부손', '문빙'],
  '당양 퇴로': ['조순', '문빙', '조홍', '하후은', '장료', '서황'],
  '장판파 돌파': ['조순', '하후은', '허저', '장합', '하후연'],
  '강하 수비': ['문빙', '만총', '악진', '이전', '조홍'],
  '삼강 나루': ['채모', '장윤', '모개', '유엽', '서황'],
  '남병산 동풍': ['정욱', '순유', '가후', '조인', '문빙', '악진', '이전'],
  '오림 화공': ['조인', '서황', '악진', '허저', '조홍'],
  '적벽 결전': ['조조', '장료', '정욱', '순유', '문빙'],

  '한중 출사': ['조진', '하후무', '곽회', '학소', '하후패'],
  '기산 선봉': ['조진', '비요', '대릉', '손례', '장호'],
  '천수 포위': ['마준', '양서', '윤상', '양건', '강유'],
  '가정 산길': ['장합', '곽회', '신비', '비요', '대릉'],
  '진창 공방': ['학소', '왕쌍', '조진', '비요', '곽회', '장합', '대릉', '장호'],
  '무도 기습': ['곽회', '진태', '손례', '대릉', '장호'],
  '음평 잔도': ['악침', '대릉', '신비', '하후패', '비요'],
  '목문 협로': ['장합', '장호', '악침', '진랑', '손례'],
  '위수 대치': ['사마부', '신비', '호준', '하후패', '조진'],
  '오장원 결전': ['사마의', '곽회', '진랑', '호준', '손례'],
} satisfies Record<(typeof chapters)[number]['stages'][number], string[]>

const positions = [[8, 3], [8, 2], [8, 5], [9, 1], [9, 6], [10, 4], [9, 7], [10, 2], [8, 0], [10, 6]]
const landscapes = ['들판', '숲길', '나루', '협곡', '관문'] as const
const landscapesPerChapter = [
  [0, 0, 0, 1, 1, 4, 0, 3, 4, 4], [0, 0, 2, 3, 4, 3, 0, 4, 2, 4],
  [0, 4, 2, 2, 0, 4, 3, 1, 0, 4], [0, 1, 0, 3, 2, 4, 2, 3, 1, 2],
  [4, 3, 4, 3, 4, 1, 3, 3, 2, 0],
]

function battlefield(number: number, landscape: number) {
  return Array.from({ length: 8 }, (_, y) => Array.from({ length: 12 }, (_, x) => {
    const lane = (y + number) % 8
    const road = y === 3 || y === 5
    const spine = 4 + (Math.floor((y + number) / 3) % 3)
    if (landscape === 2 && x === spine) return road ? 'b' : lane === 2 ? 'j' : 'w'
    if (landscape === 4 && x === 6) return road ? 'G' : 'W'
    if (landscape === 3 && x >= 3 && x <= 7 && !road && (lane + x) % 4 === 0) return 'm'
    if (landscape === 1 && !road && (x + lane * 3) % 5 < 3) return 'f'
    if (road) return '='
    if ((x * 7 + y * 11 + number) % 19 === 0) return landscape === 4 ? 'B' : 'f'
    return number > 40 && landscape === 3 ? 's' : (x + lane) % 3 ? 'g' : '.'
  }).join(''))
}

// Keep original numbers as the link to the 50-stage route and its balance.
const route = [
  [1, 3, 5, 6, 8, 9, 10],
  [11, 12, 13, 15, 17, 18, 20],
  [22, 24, 25, 27, 28, 29, 30],
  [31, 32, 33, 35, 36, 38, 40],
  [42, 43, 44, 45, 46, 48, 50],
] as const

// Restore the old chapter budgets, with extra reserve for chapters four and five.
const routeRewards = [
  [400, 500, 700, 550, 600, 650, 940],
  [690, 730, 770, 1050, 850, 910, 1240],
  [940, 1000, 1310, 1070, 1120, 1200, 1600],
  [1350, 1400, 1450, 1700, 1450, 1500, 1990],
  [1650, 1750, 1800, 2050, 1800, 1850, 2240],
] as const

const mergedApproaches: Partial<Record<number, { from: number; description: string }>> = {
  1: { from: 2, description: '유주 가도를 따라 탁현에 진입' },
  6: { from: 7, description: '남양 병영을 지나 완성 외곽에 진입' },
  15: { from: 14, description: '양인 협곡을 지나 사수관을 돌파' },
  17: { from: 16, description: '성고 협곡을 지나 형양에서 추격' },
  22: { from: 21, description: '연주에서 출병해 복양 시가에 진입' },
  25: { from: 23, description: '연진의 나루를 건너 포위된 백마를 구원' },
  35: { from: 34, description: '당양 퇴로를 따라 장판파에서 돌파' },
  40: { from: 39, description: '오림 숲을 지나 적벽에서 화공' },
  42: { from: 41, description: '한중의 관문을 나서 기산에 진입' },
  50: { from: 49, description: '위수의 나루를 지나 오장원에서 결전' },
}

export const EXPEDITION_CHAPTER_LENGTH = route[0].length
export const expeditionOriginalNumbers: readonly number[] = route.flat()
export const chapters = originalChapters.map((chapter, tier) => ({
  ...chapter, stages: route[tier].map(number => chapter.stages[(number - 1) % 10]),
}))

function expeditionStage(number: number, originalNumber: number, includeApproach = true): Stage {
  const tier = Math.floor((originalNumber - 1) / 10)
  const index = (originalNumber - 1) % 10
  const name = originalChapters[tier].stages[index]
  const landscape = landscapesPerChapter[tier][index]
  const officers = enemyOfficers[name]
  const chief = index === 4 || index === 9 ? officers[0] : undefined
  const enemies = officers.slice(0, EXPEDITION_FIELD_LIMIT).map((officer, slot) => {
    const [x, row] = positions[slot]
    return { x, y: (row + index) % 8, role: roleFor(officer), name: officer, enemyKind: 'officer' as const }
  })
  let map = battlefield(originalNumber, landscape)
  const approach = mergedApproaches[originalNumber]
  if (approach && includeApproach) {
    const from = approach.from - 1
    const approachMap = battlefield(approach.from, landscapesPerChapter[Math.floor(from / 10)][from % 10])
    // Blend the approach into the west side and keep the main roads traversable.
    map = map.map((row, y) => Array.from(row, (tile, x) => {
      const approachTile = approachMap[y][x + 2]
      if (x < 2 || x > 4) return tile
      if (tile === '=' && /[Gb]/.test(approachTile)) return approachTile
      return /[.gf]/.test(tile) && /[.gfmB]/.test(approachTile)
        ? approachTile : tile
    }).join(''))
  }
  return { number, name, grid: 'hex', map, enemies, tier,
    reward: originalNumber === 1 ? 400 : 280 + originalNumber * 20 + (chief ? 170 : 0),
    expedition: { landscape: landscapes[landscape], chief, approach: includeApproach ? approach?.description : undefined } }
}

export const expeditionCampaign: CampaignData = {
  source: 'web', expedition: true, officers: {},
  stages: route.flatMap((chapter, tier) => chapter.map((originalNumber, index) => ({
    ...expeditionStage(tier * EXPEDITION_CHAPTER_LENGTH + index + 1, originalNumber),
    reward: routeRewards[tier][index],
  }))),
}

export const legacyExpeditionStage = (number: number) => expeditionStage(number, number, false)

export type SpoilCounts = Partial<Record<'blade' | 'armor' | 'levy' | 'capacity' | 'drum' | 'pay', number>>
export const TROOP_LIMIT = EXPEDITION_FIELD_LIMIT * OFFICER_TROOPS
export const TROOP_STEP = 100
export const DEFAULT_ASSIGNMENT = 1000
export const assignedTroops = (state: Campaign, id: string) => state.troopAssignments?.[id] ?? DEFAULT_ASSIGNMENT
export const troopCapacity = (state: Campaign) => Math.min(OFFICER_TROOPS,
  (state.troopCapacityBase ?? DEFAULT_ASSIGNMENT) + (state.spoils?.capacity ?? 0) * TROOP_STEP
  + 400 * ((state.research?.capacity ?? 0) + (state.research?.capacityII ?? 0)))

export function troopBudget(state: Campaign) {
  const initial = state.initialTroops ?? Math.min(EXPEDITION_FIELD_LIMIT, state.roster.length) * DEFAULT_ASSIGNMENT
  const recruits = (state.spoils?.levy ?? 0) * 1000 + (state.recruited ?? 0)
  const total = Math.max(0, Math.min(TROOP_LIMIT, initial + recruits - (state.troopLosses ?? 0)))
  const assigned = state.lineup.reduce((sum, id) => sum + assignedTroops(state, id), 0)
  return { total, assigned, reserve: total - assigned }
}

export function assignmentLimit(state: Campaign, id: string) {
  return Math.min(troopCapacity(state), assignedTroops(state, id) + troopBudget(state).reserve)
}

export function enemyResearchFor(stage: Stage, originalNumber = expeditionOriginalNumbers[stage.number - 1]): Research {
  if (originalNumber < 5) return {}
  const level = stage.tier
  const research: Research = {}
  const leaderName = stage.expedition?.chief ?? stage.enemies[0]?.name
  const leader = sevenOfficers[leaderName]
  if (!leader) return research
  research[`${leader.troop}Attack`] = level + 1
  return research
}

export const isLateRegularStage = (stage: Stage) =>
  !!stage.expedition && stage.tier >= 3 && !stage.expedition.chief

export function prepareExpedition(battle: Battle, stage: Stage, state: Campaign, originalNumber = expeditionOriginalNumbers[stage.number - 1]) {
  battle.research = { ...state.research }
  battle.sevenMoraleBudget = true
  battle.enemyResearch = enemyResearchFor(stage, originalNumber)
  const counts = state.spoils ?? {}
  const chief = stage.expedition?.chief
  battle.objectives = chief ? [chief] : undefined
  battle.lateBattle = isLateRegularStage(stage)
  const enemyCount = stage.enemies.length
  const startingTotal = expeditionCampaign.stages[0].enemies.length * DEFAULT_ASSIGNMENT
  const enemyTotal = stage.number === 1 ? enemyCount * DEFAULT_ASSIGNMENT
    : Math.min(enemyCount * OFFICER_TROOPS, startingTotal + (originalNumber - 1) * 600)
  const chiefExtra = chief && enemyCount > 1 ? 1000 : 0
  const distributed = enemyTotal - chiefExtra
  let enemyIndex = 0
  for (const unit of battle.units) {
    const ally = unit.side === 'ally'
    unit.morale = BASE_MORALE
    unit.fieldAttack = ally ? (counts.blade ?? 0) * 4 : 0
    unit.fieldDefense = ally ? (counts.armor ?? 0) * 4 : 0
    const max = ally ? assignedTroops(state, unit.id)
      : Math.floor(distributed / enemyCount) + Number(enemyIndex++ < distributed % enemyCount)
        + (unit.name === chief ? chiefExtra : 0)
    unit.hp = unit.currentHP = Math.min(OFFICER_TROOPS, max)
    prepareSevenUnit(unit, assignedSlots(unit.name, stage.number))
    unit.seven!.ranked = true
  }
}
