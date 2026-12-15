import type { Facing } from './combat.ts'
import type { expeditionTroopFor } from './unit-classes.ts'

const rows = {shield: 0, infantry: 3, cavalry: 6, ranged: 9}
const directions = {down: 0, up: 1, left: 2, right: 3}
export type TroopAction = 'idle' | 'move' | 'attack' | 'guard' | 'hit'

export function yeonggeolFrame(troop: ReturnType<typeof expeditionTroopFor>, team: 'ally' | 'guest' | 'enemy',
  facing: Facing, action: TroopAction, step: number, attackProgress: number) {
  const row = rows[troop] + (team === 'enemy' ? 0 : team === 'guest' ? 1 : 2)
  const base = row * 46
  const d = directions[facing]
  switch (action) {
    case 'move': return base + d * 4 + step % 2
    case 'attack': return base + 30 + d * 4 + Math.min(3, Math.floor(attackProgress * 4))
    case 'guard': return base + 22 + d
    case 'hit': return base + 26 + d % 2
    case 'idle': return base + 16 + d
  }
}
