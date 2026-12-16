// Curated grades affect draft cost and recruitment price only. Fixed abilities live in seven-abilities.ts.
export const grades = {
  S: { cost: 4, price: 500, names: '곽가 관우 동탁 마초 사마의 여포 원소 유비 육손 장각 장료 장비 제갈량 조운 조조 주유' },
  A: { cost: 3, price: 350, names: '가후 감녕 강유 고순 곽회 노숙 등애 문추 방통 법정 서서 서영 서황 손책 순욱 순유 안량 위연 장합 저수 전위 조인 진궁 진태 태사자 하후돈 하후연 학소 허저 화웅 황충' },
  B: { cost: 2, price: 200, names: '고람 곽도 곽사 관해 괴월 능통 만총 모개 문빙 사마부 서성 손례 순우경 신비 심배 악진 왕쌍 우금 유엽 이각 이유 장량 장만성 장보 장임 장제 장패 정봉 정욱 조비 조순 조진 조창 주창 주태 채모 초선 하후패 한호 허유' },
  C: { cost: 1, price: 100, names: '고승 대릉 동민 등무 마준 배원소 번조 봉기 부손 비요 손중 신평 악침 양건 양서 엄안 엄정 여광 여상 여위황 왕방 우보 원담 원상 원희 유벽 유종 윤상 이숙 이전 장막 장윤 장익 장초 장호 정원지 조홍 진랑 파재 팽탈 하의 하후무 하후은 한거자 한당 한맹 한충 호준 호진 황소' },
} as const
export type Grade = keyof typeof grades
const roster = new Map((Object.keys(grades) as Grade[]).flatMap(rank =>
  grades[rank].names.split(' ').map(name => [name, rank] as const)))
export const gradeOf = (name: string): Grade => roster.get(name) ?? 'C'
export const termsFor = (name: string) => grades[gradeOf(name)]
export const openingIds = ['yeon','ha','seo','jin','dan','ryeo','baek','guard-3','guard-4','yul','li-dian','yue-jin']
export const suggestedIds = ['yeon','yul','jin','li-dian']
