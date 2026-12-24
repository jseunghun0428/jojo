const study = (group: string, name: string, effect: string, max = 5, base = 80, step = 30) =>
  ({ group, name, effect, max, base, step })
const offense = (group: string, name: string) => study(group, name, '주는 피해 +5%', 10, 50, 20)
const defense = (group: string, name: string) => study(group, name, '받는 피해 -3%', 10, 50, 20)

export const studies = {
  capacity: study('군수', '군제 개혁 I', '장수별 배치 상한 +400명', 5, 50, 5),
  capacityII: study('군수', '군제 개혁 II', '장수별 배치 상한 +400명', 5, 75, 5),
  armyAttack: study('전군', '전군 피해 증가', '주는 피해 +5%'),
  armyDefense: study('전군', '전군 피해 감소', '받는 피해 -3%'),
  levy: study('군수', '징병 제도', '병력 모집 비용 -6%'),
  medic: study('군수', '의무대', '승리 시 손실 병력의 6% 예비 복귀'),
  shieldAttack: offense('방패병', '방패병 무예'),
  shieldDefense: defense('방패병', '철갑 단련'),
  spearAttack: offense('창병', '창술 단련'),
  spearDefense: defense('창병', '견고한 진형'),
  cavalryAttack: offense('기병', '기마 무예'),
  cavalryDefense: defense('기병', '마갑 강화'),
  crossbowAttack: offense('노병', '강노 제작'),
  crossbowDefense: defense('노병', '경갑 강화'),
}
export type Study = keyof typeof studies
export type Research = Partial<Record<Study, number>>
export const studyIds = Object.keys(studies) as Study[]
export const tiers: { name: string; ids: Study[] }[] = [
  { name: '군제 개혁 I', ids: ['capacity'] },
  { name: '병종별 피해 증가', ids: ['shieldAttack', 'spearAttack', 'cavalryAttack', 'crossbowAttack'] },
  { name: '병종별 피해 감소', ids: ['shieldDefense', 'spearDefense', 'cavalryDefense', 'crossbowDefense'] },
  { name: '군제 개혁 II', ids: ['capacityII'] },
  { name: '군수 강화', ids: ['levy', 'medic'] },
  { name: '전군 강화', ids: ['armyAttack', 'armyDefense'] },
]

export function unlockedTier(research?: Research) {
  const index = tiers.findIndex(tier => tier.ids.some(id => !research?.[id]))
  return index < 0 ? tiers.length - 1 : index
}

export function studyCost(id: Study, level: number) {
  return studies[id].base + studies[id].step * level
}
// Refund paid campaign levels only. Battle copies also need their retired keys removed.
export function removeRetiredStudies(research?: Research) {
  if (!research) return 0
  const legacy: Record<string, number | undefined> = research
  let refund = 0
  for (const id of ['counter', 'charge', 'still', 'pierce', 'attack', 'defense', 'physical', 'strategy', 'area', 'weakness', 'healing', 'spirit']) {
    const level = legacy[id] ?? 0
    const army = id === 'attack' || id === 'defense'
    if (Number.isInteger(level) && level > 0 && level <= (army ? 10 : 5)) {
      for (let i = 0; i < level; i++) refund += (army ? 100 : 80) + 30 * i
    }
    delete legacy[id]
  }
  const retiredMorale = legacy.morale ?? 0
  if (Number.isInteger(retiredMorale) && retiredMorale > 0 && retiredMorale <= 6) {
    for (let level = 0; level < retiredMorale; level++) refund += 80 + 30 * level
  }
  delete legacy.morale
  for (const id of ['levy', 'medic'] as const) {
    if (research[id] === 6) {
      research[id] = 5
      refund += studyCost(id, 5)
    }
  }
  return refund
}
export const recruitCounts = [100, 500, 1000, 2000, 5000]
export const recruitCost = (count: number, level = 0) => Math.ceil(count * (100 - 6 * level) / 2000)
