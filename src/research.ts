const study = (group: string, name: string, effect: string, max = 5, base = 80, step = 30) =>
  ({ group, name, effect, max, base, step })
const offense = (group: string, name: string) => study(group, name, '주는 피해 +5%', 10, 50, 20)
const defense = (group: string, name: string) => study(group, name, '받는 피해 -3%', 10, 50, 20)

export const studies = {
  capacity: study('군수', '군제 개혁', '모든 장수 배치 상한 +100명', 40, 50, 5),
  levy: study('군수', '징병 제도', '병력 모집 비용 -5%', 6),
  medic: study('군수', '의무대', '승리 시 손실 병력의 5% 예비 복귀', 6),
  attack: study('전군', '전군 무예', '주는 피해 +3%', 10, 100, 30),
  defense: study('전군', '전군 방비', '받는 피해 -2%', 10, 100, 30),
  morale: study('전군', '군기 확립', '시작 사기 +3', 5),
  shieldAttack: offense('방패병', '방패병 무예'),
  shieldDefense: defense('방패병', '철갑 단련'),
  counter: study('방패병', '반격 태세', '반격 피해 +10%'),
  spearAttack: offense('창병', '창술 단련'),
  spearDefense: defense('창병', '견고한 진형'),
  pierce: study('창병', '관통 훈련', '물리 공격 시 방어 무시 +3%p'),
  cavalryAttack: offense('기병', '기마 무예'),
  cavalryDefense: defense('기병', '마갑 강화'),
  charge: study('기병', '돌격 훈련', '3칸 이상 이동 후 피해 +6%'),
  crossbowAttack: offense('노병', '강노 제작'),
  crossbowDefense: defense('노병', '경갑 강화'),
  still: study('노병', '정밀 사격', '이동하지 않았을 때 피해 +6%'),
  physical: study('전법', '무예 연구', '물리 전법 피해 +5%'),
  strategy: study('전법', '병법 연구', '지력 전법 피해 +5%'),
  area: study('전법', '광역 전술', '다수 대상 전법 피해 +5%'),
  weakness: study('전법', '약점 공략', '약화된 적에게 전법 피해 +5%'),
  healing: study('전법', '구호 연구', '회복 전법 효과 +5%'),
  // Keep the former morale study key for existing campaigns.
  spirit: study('전법', '전법 방비', '받는 전법 피해 -3%'),
}
export type Study = keyof typeof studies
export type Research = Partial<Record<Study, number>>
export const studyIds = Object.keys(studies) as Study[]
export function studyCost(id: Study, level: number) {
  return studies[id].base + studies[id].step * level
}
export const recruitCounts = [100, 500, 1000, 2000, 5000]
export const recruitCost = (count: number, level = 0) => Math.ceil(count * (20 - level) / 400)
