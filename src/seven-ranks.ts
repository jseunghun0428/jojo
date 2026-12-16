export const grades = {
  S: { cost: 4, price: 500, names: '조조 관우 장비 조운 제갈량 사마의 주유 곽가 유비 마초 여포 동탁 원소 장각' },
  A: { cost: 3, price: 350, names: '하후돈 하후연 장료 순욱 전위 허저 등애 황충 태사자 손책 감녕 육손 가후 방통 강유 위연 고순 심배 진궁 저수 화웅 장패 안량 문추 서영 학소 곽회 허유' },
  B: { cost: 2, price: 200, names: '조인 서황 장합 만총 주태 능통 정봉 서성 장임 노숙 서서 조창 순유 정욱 법정 초선 주창 장보 장량 이각 곽사 장제 장만성 관해 고람 순우경 모개 조진 신비 사마부 한호 진태 이유 곽도 채모 양서 손례 조순 왕쌍 하후패' },
  C: { cost: 1, price: 100, names: '우금 문빙 조홍 한당 장익 엄안 조비 악진 이전 유엽' },
} as const
export type Grade = keyof typeof grades
const roster = new Map((Object.keys(grades) as Grade[]).flatMap(rank =>
  grades[rank].names.split(' ').map(name => [name, rank] as const)))
export const gradeOf = (name: string): Grade => roster.get(name) ?? 'C'
export const termsFor = (name: string) => grades[gradeOf(name)]
export const openingIds = ['yeon','ha','seo','jin','dan','ryeo','baek','guard-3','guard-4','yul','li-dian','yue-jin']
export const suggestedIds = ['yeon','baek','jin','yul']
