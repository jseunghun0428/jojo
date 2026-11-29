export const roles = {
  strategist: { name: '모사', group: '문관계', symbol: '✦', sprite: 'sage', hp: 30, mp: 14, attack: 12, defense: 3, move: 3, range: 1, growth: [1, 2, 3] },
  tactician: { name: '책사', group: '문관계', symbol: '✷', sprite: 'sage', hp: 28, mp: 16, attack: 13, defense: 2, move: 3, range: 2, growth: [1, 2, 2] },
  geomancer: { name: '풍수사', group: '문관계', symbol: '✧', sprite: 'sage', hp: 32, mp: 12, attack: 10, defense: 4, move: 3, range: 1, growth: [1, 3, 2] },
  lightCavalry: { name: '경기병', group: '무관계', symbol: '♞', sprite: 'blade', hp: 38, mp: 0, attack: 16, defense: 4, move: 5, range: 1, growth: [3, 2, 4] },
  heavyCavalry: { name: '중장기병', group: '무관계', symbol: '♞', sprite: 'blade', hp: 45, mp: 0, attack: 16, defense: 7, move: 4, range: 1, growth: [3, 4, 2] },
  shockCavalry: { name: '돌격기병', group: '무관계', symbol: '♞', sprite: 'blade', hp: 38, mp: 0, attack: 18, defense: 3, move: 5, range: 1, growth: [4, 2, 3] },
  mountedArcher: { name: '궁기병', group: '무관계', symbol: '➶', sprite: 'bow', hp: 32, mp: 0, attack: 14, defense: 3, move: 4, range: 3, growth: [3, 2, 3] },
  lightInfantry: { name: '경보병', group: '무관계', symbol: '✦', sprite: 'blade', hp: 36, mp: 0, attack: 14, defense: 4, move: 4, range: 1, growth: [2, 3, 3] },
  shieldInfantry: { name: '방패병', group: '무관계', symbol: '◆', sprite: 'guard', hp: 45, mp: 0, attack: 13, defense: 7, move: 3, range: 1, growth: [3, 5, 3] },
  pikeman: { name: '장창병', group: '무관계', symbol: '↑', sprite: 'blade', hp: 38, mp: 0, attack: 15, defense: 4, move: 3, range: 2, growth: [3, 3, 2] },
  heavyInfantry: { name: '중장보병', group: '무관계', symbol: '◆', sprite: 'guard', hp: 46, mp: 0, attack: 15, defense: 6, move: 3, range: 1, growth: [3, 4, 2] },
  crossbowman: { name: '궁노병', group: '무관계', symbol: '➶', sprite: 'bow', hp: 30, mp: 0, attack: 15, defense: 2, move: 3, range: 3, growth: [3, 2, 2] },
} as const

export type Role = keyof typeof roles

const officersByRole: Record<Role, readonly string[]> = {
  strategist: ['곽가', '가후', '주유', '육손', '진궁', '전풍', '저수', '곽도', '봉기', '허유', '괴월', '사마부'],
  tactician: ['순욱', '정욱', '노숙', '서서', '법정', '제갈량', '사마의', '방통', '이유', '심배', '장보', '신평', '부손', '신비', '진태'],
  geomancer: ['순유', '만총', '초선', '장각', '황소'],
  lightCavalry: ['하후돈', '장료', '장비', '태사자', '안량', '정원지', '고승', '장제', '한맹', '원희', '장패', '진랑', '여광'],
  heavyCavalry: ['관우', '조인', '능통', '문추', '기령', '고순', '화웅', '동탁', '우보', '서영', '원담', '조순', '조진', '손례'],
  shockCavalry: ['등애', '조운', '마초', '조창', '강유', '여포', '공손찬', '관해', '왕쌍', '하후패'],
  mountedArcher: ['하후연', '장합', '황충', '번조', '이숙', '원상', '곽회', '호준'],
  lightInfantry: ['감녕', '주태', '한당', '장연', '위연', '황개', '손책', '등무', '배원소', '하의', '손중', '유벽', '장초', '한거자', '하후은', '윤상'],
  shieldInfantry: ['조조', '황보숭', '악진', '조홍', '파재', '한충', '동민', '장막', '원소', '한호', '학소', '악침', '마준'],
  pikeman: ['서황', '엄안', '곽사', '장익', '문빙', '주창', '팽탈', '호진', '왕방', '여상', '비요', '양건'],
  heavyInfantry: ['조비', '유비', '장수', '전위', '허저', '이각', '방덕', '장만성', '장량', '순우경', '고람', '하후무', '장호'],
  crossbowman: ['우금', '이전', '장임', '정봉', '서성', '진무', '유엽', '엄정', '여위황', '채모', '장윤', '유종', '모개', '대릉', '양서'],
}

const roleByName = new Map<string, Role>()
for (const role of Object.keys(officersByRole) as Role[]) {
  for (const name of officersByRole[role]) {
    if (roleByName.has(name)) throw new Error(`Duplicate class assignment for ${name}`)
    roleByName.set(name, role)
  }
}

export function roleFor(name: string): Role {
  const role = roleByName.get(name)
  if (!role) throw new Error(`Missing class assignment for ${name}`)
  return role
}

export const troopClasses = {
  infantry: '보병',
  cavalry: '기병',
  ranged: '궁병',
  siege: '병기',
} as const

export type TroopClass = keyof typeof troopClasses
export const expeditionTroopClasses = { ...troopClasses, infantry: '창병', shield: '방패병', ranged: '노병' } as const

export function expeditionTroopFor(role: Role): 'infantry' | 'shield' | 'cavalry' | 'ranged' {
  if (role === 'shieldInfantry' || role === 'heavyInfantry') return 'shield'
  const kind = troopClassFor(role)
  return kind === 'cavalry' || kind === 'ranged' ? kind : 'infantry'
}

export const troopSpecialtyNames = { infantry: '보장', cavalry: '기장', ranged: '궁장', siege: '조기' } as const
export type TroopSpecialties = Partial<Record<TroopClass, 1 | 2 | 3>>

const troopClassByRole: Partial<Record<Role, TroopClass>> = {
  strategist: 'infantry',
  tactician: 'infantry',
  geomancer: 'infantry',
  lightInfantry: 'infantry',
  shieldInfantry: 'infantry',
  heavyInfantry: 'infantry',
  pikeman: 'infantry',
  lightCavalry: 'cavalry',
  heavyCavalry: 'cavalry',
  shockCavalry: 'cavalry',
  mountedArcher: 'ranged',
  crossbowman: 'ranged',
}

const originalTroopClasses: Record<TroopClass, readonly number[]> = {
  infantry: [3, 4, 5, 6, 7, 8, 9, 10, 11, 48, 51, 54, 57, 60, 63, 66, 69, 72, 75, 81, 90, 93, 96, 99, 131, 133, 149, 151, 157, 187],
  cavalry: [0, 30, 31, 32, 33, 34, 35, 36, 39, 78, 87, 88, 89, 103, 126, 127, 129, 136, 139, 162, 177],
  ranged: [12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 27, 102, 125, 138, 170, 183, 184, 185, 203],
  siege: [42, 43, 44, 45, 46, 47, 111, 112, 113, 141, 142, 171, 172, 186],
}

export function troopClassFor(role: Role, originalClassId?: number): TroopClass | undefined {
  if (originalClassId === undefined) return troopClassByRole[role]
  return (Object.keys(originalTroopClasses) as TroopClass[]).find((kind) =>
    originalTroopClasses[kind].includes(originalClassId))
}
