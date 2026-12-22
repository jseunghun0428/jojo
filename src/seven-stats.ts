import type { Unit } from './combat.ts'
import { sevenOfficers, subTraits } from './seven-abilities.ts'

export type DamageType = 'normal' | 'physical' | 'strategy' | 'counter' | 'fire' | 'trap'
export function freshStats() {
  return {
    normal: 0, physical: 0, strategy: 0, counter: 0, fire: 0, trap: 0,
    dealt: 0, received: 0, shared: 0, healed: 0, kills: 0, attacks: 0,
    arts: {} as Record<string, number>, traits: {} as Record<string, number>,
  }
}
export type SevenStats = ReturnType<typeof freshStats>
export function countUse(counts: Record<string, number>, name: string) {
  counts[name] = (counts[name] ?? 0) + 1
}
export function trigger(unit: Unit, sub?: string) {
  if (unit.stats) countUse(unit.stats.traits, sub ? subTraits[sub].name : sevenOfficers[unit.name].trait.name)
}
export function contribution(s: SevenStats) {
  return s.dealt + 250*s.kills + 1.6*s.healed + 1.5*s.shared + .25*(s.received-s.shared)
}
export function medicReturn(lost: number, level = 0) {
  return Math.floor(lost * level * 6 / 100)
}
