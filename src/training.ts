import type { Campaign } from './campaign.ts'
import { officerById, STAGE_COUNT } from './data.ts'
import { assignedSkills, baseSkills, subTraits, subArts, unlockedExtraSlots, type SevenLoadout } from './seven-abilities.ts'

export type Kind = keyof SevenLoadout
export type Stock = Record<Kind, Record<string, number>>
export const pools = { traits: subTraits, arts: subArts }
export const costs = { traits: 50, arts: 80 }
export const drawPrice = (kind: Kind, n: number) => costs[kind] * (n === 10 ? 9 : n)
export const emptyStock = (): Stock => ({ traits: {}, arts: {} })

export function mergeAssaultTraits(save: Campaign) {
  if (save.stock?.traits.martial) {
    save.stock.traits.assault = (save.stock.traits.assault ?? 0) + save.stock.traits.martial
  }
  if (save.stock) delete save.stock.traits.martial
  const merge = (slots: SevenLoadout | undefined) => {
    if (!Array.isArray(slots?.traits)) return
    slots.traits = slots.traits.map(id => id === 'martial' ? 'assault' : id) as SevenLoadout['traits']
    if (slots.traits[0] === 'assault' && slots.traits[1] === 'assault') slots.traits[1] = null
  }
  for (const slots of Object.values(save.abilityLoadouts ?? {})) merge(slots)
  for (const unit of save.battle?.units ?? []) merge(unit.seven?.loadout)
  if (save.lastDraw?.kind === 'traits') {
    save.lastDraw.ids = save.lastDraw.ids.map(id => id === 'martial' ? 'assault' : id)
  }
}

// Only the parsed expedition save is modified. Stock already counts equipped copies.
export function retireRemovedArts(save: Campaign) {
  const retired = new Set(['ambush', 'deceive'])
  let copies = 0
  if (save.stock) {
    for (const id of retired) {
      copies += save.stock.arts[id] ?? 0
      delete save.stock.arts[id]
    }
  }
  const clearSlots = (slots: SevenLoadout | undefined, base?: string | null) => {
    if (!Array.isArray(slots?.arts)) return
    slots.arts.forEach((id, index) => {
      if (id && (retired.has(id) || id === base)) slots.arts[index] = null
    })
  }
  for (const slots of Object.values(save.abilityLoadouts ?? {})) {
    if (!save.stock && Array.isArray(slots?.arts)) {
      copies += slots.arts.filter(id => id && retired.has(id)).length
    }
    clearSlots(slots)
  }
  save.gold += copies * 80
  if (save.lastDraw?.kind === 'arts') {
    save.lastDraw.ids = save.lastDraw.ids.filter(id => !retired.has(id))
    if (!save.lastDraw.ids.length) delete save.lastDraw
  }
  for (const unit of save.battle?.units ?? []) {
    const state = unit.seven
    if (!state) continue
    const base = state.ranked ? baseSkills(unit.name).artId : null
    clearSlots(state.loadout, base)
    if (state.cooldowns) {
      if (base && state.cooldowns.deceive && ['가후','법정'].includes(unit.name)) {
        state.cooldowns[base] = Math.max(state.cooldowns[base] ?? 0, state.cooldowns.deceive)
      }
      for (const id of retired) delete state.cooldowns[id]
    }
  }
}

// Ownership includes equipped copies. Releasing a slot automatically restores availability.
export function available(state: Campaign, kind: Kind, key: string, except?: string) {
  return (state.stock?.[kind][key] ?? 0) - state.roster.filter(id =>
    id !== except && state.abilityLoadouts?.[id]?.[kind].includes(key)).length
}
// The camp after a clear prepares the very next battle.
export function abilityStage(state: Campaign) {
  return state.phase === 'camp' ? Math.min(STAGE_COUNT, state.stage + 1) : state.stage
}
export function canEquip(state: Campaign, id: string, value: SevenLoadout) {
  const assigned = assignedSkills(officerById[id].name)
  const unlocked = unlockedExtraSlots(abilityStage(state))
  const previous = state.abilityLoadouts?.[id]
  return (['traits','arts'] as const).every(kind => value[kind].every((key, slot) => {
    if (!key) return true
    if (slot >= unlocked) return key === previous?.[kind][slot]
    return !assigned[kind].includes(key) && available(state,kind,key,id) > 0
  }))
}
export function draw(state: Campaign, kind: Kind, rolls: number[]): Campaign {
  if (state.phase !== 'camp' || !Object.hasOwn(pools,kind) || ![1,5,10].includes(rolls.length)
    || rolls.some(r => !Number.isFinite(r) || r < 0 || r >= 1)) return state
  const cost = drawPrice(kind,rolls.length)
  if (state.gold < cost) return state
  const keys = Object.keys(pools[kind])
  const stock = state.stock ?? emptyStock()
  const counts = { ...stock[kind] }
  const ids = rolls.map(r => keys[Math.floor(r * keys.length)])
  for (const key of ids) counts[key] = (counts[key] ?? 0) + 1
  return { ...state, gold: state.gold - cost, stock: { ...stock, [kind]: counts }, lastDraw: { kind, ids } }
}
