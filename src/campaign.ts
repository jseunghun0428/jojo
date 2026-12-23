import { medicReturn } from './seven-stats.ts'
import { resolveDeployment, ships, siegeEquipment } from './deployments.ts'
import type { Loadout } from './deployments.ts'
import { DRAFT_LIMIT, FIELD_LIMIT, STAGE_COUNT, enemyKindFor, items, officerById, officers, recommendedIds, starterIds, stageDeployment, treasureById, treasures } from './data.ts'
import type { ItemId, Stage } from './data.ts'
import { MAX_ENERGY, battleAttributes, isSoldier, isWater, newBattle, playBattle, resumeInitiativeBattle, startInitiativeBattle, syncDeploymentPositions, troopStrength, unitStats } from './combat.ts'
import type { Battle, BattleAction } from './combat.ts'
import { roles, troopClasses } from './unit-classes.ts'
import type { TroopClass } from './unit-classes.ts'
import { webCampaign } from './jo-game.ts'
import type { CampaignData } from './jo-game.ts'
import { DEFAULT_ASSIGNMENT, EXPEDITION_FIELD_LIMIT, TROOP_STEP, assignedTroops, assignmentLimit, TROOP_LIMIT, expeditionCampaign, prepareExpedition, troopBudget, troopCapacity } from './expedition.ts'
import { studies, tiers, unlockedTier, studyCost, removeRetiredStudies, recruitCounts, recruitCost, type Study, type Research } from './research.ts'
import type { SpoilCounts } from './expedition.ts'
import { openingIds, suggestedIds, termsFor } from './seven-ranks.ts'
import { canEquip, draw, emptyStock, mergeAssaultTraits, retireRemovedArts, type Kind, type Stock } from './training.ts'
import { baseSkills, makeSevenState, sevenOfficers, validSevenLoadout } from './seven-abilities.ts'
import type { SevenLoadout } from './seven-abilities.ts'
import { beginSevenTurn, prepareSevenUnit } from './seven-combat.ts'

export type CampaignGrowth = { level: number; xp: number }

export function awardExperience(growth: CampaignGrowth, earned: number): CampaignGrowth {
  let { level, xp } = growth
  xp += earned
  while (xp >= level * 100) {
    xp -= level * 100
    level++
  }
  return { level, xp }
}

export const initialProgression = { level: 1, xp: 0 }
const clearPoints = { base: 40, soldier: 5, officer: 15, perTurn: 2, maxTurn: 20 }

export function clearScore(battle: Battle, stage: Stage) {
  const defeated = new Map(battle.units.filter((unit) => unit.side === 'enemy' && unit.currentHP <= 0)
    .map((unit) => [unit.id, unit.enemyKind ?? enemyKindFor(unit.name)]))
  const officers = [...defeated.values()].filter((kind) => kind === 'officer').length
  const officerPoints = officers * clearPoints.officer
  const soldierPoints = (defeated.size - officers) * clearPoints.soldier
  const remainingTurns = stage.turnLimit === undefined ? 0 : Math.max(0, stage.turnLimit - battle.round)
  const turnPoints = Math.min(clearPoints.maxTurn, remainingTurns * clearPoints.perTurn)
  return { basePoints: clearPoints.base, soldierPoints, officerPoints, turnPoints,
    total: clearPoints.base + soldierPoints + officerPoints + turnPoints }
}

export function expeditionReward(battle: Battle, baseReward: number) {
  const politics = battle.units.filter(unit => unit.side === 'ally' && !unit.guest)
    .reduce((total, unit) => total + battleAttributes(unit)[3], 0)
  return Math.floor(baseReward * (1 + politics / 2000))
}

export function settleClear(state: Campaign, data: CampaignData): Campaign {
  if (data.source !== 'jo' || state.battle?.result !== 'win' || state.clearResult) return state
  const current = state.progression ?? initialProgression
  const scoredStages = state.scoredStages ?? []
  const score = clearScore(state.battle, data.stages[state.stage - 1])
  const xp = scoredStages.includes(state.stage) ? 0 : score.total
  const progression = awardExperience(current, xp)
  return { ...state, progression, scoredStages: xp ? [...scoredStages, state.stage] : scoredStages,
    clearResult: { ...score, xp, fromLevel: current.level, toLevel: progression.level } }
}

export type Campaign = {
  initialTroops?: number
  researchTree?: boolean
  troopRulesVersion?: 2
  troopCapacityBase?: number
  stock?: Stock
  lastDraw?: { kind: Kind; ids: string[] }
  abilityLoadouts?: Record<string, SevenLoadout>
  troopAssignments?: Record<string, number>
  troopLosses?: number
  spoils?: SpoilCounts
  research?: Research
  recruited?: number
  progression?: CampaignGrowth
  scoredStages?: number[]
  clearResult?: ReturnType<typeof clearScore> & { fromLevel: number; toLevel: number; xp: number }
  phase: 'draft' | 'battle' | 'camp' | 'complete'
  draftConfirmed?: boolean
  loadouts?: Partial<Record<string, Loadout>>
  troopClasses?: Partial<Record<string, TroopClass>>
  troopSizeVersion?: 1
  stage: number
  roster: string[]
  captain: string | null
  lineup: string[]
  gold: number
  lastClearReward?: number
  inventory: Record<ItemId, number>
  treasures: string[]
  equipment: Record<string, string>
  offers: { officers: string[]; treasures: string[] }
  battle: Battle | null
}

export type Action =
  | { type: 'draw'; kind: Kind; rolls: number[] }
  | { type: 'abilityLoadout'; id: string; loadout: SevenLoadout }
  | { type: 'assignTroops'; id: string; count: number }
  | { type: 'research'; id: Study }
  | { type: 'recruitTroops'; count: number }
  | { type: 'draft'; id: string }
  | { type: 'recommended' }
  | { type: 'confirmDraft' }
  | { type: 'changeTroopClass'; id: string; troopClass: TroopClass }
  | { type: 'loadout'; id: string; loadout: Loadout }
  | { type: 'captain'; id: string }
  | { type: 'lineup'; id: string }
  | { type: 'deploy' }
  | { type: 'battle'; action: BattleAction; seed?: number }
  | { type: 'collect'; rolls: number[] }
  | { type: 'retry' }
  | { type: 'buy'; kind: 'officers' | 'treasures' | 'items'; id: string }
  | { type: 'equip'; officer: string; treasure: string }
  | { type: 'reset' }

export function createCampaign(expedition = false): Campaign {
  return {
    phase: 'draft', progression: { ...initialProgression }, troopSizeVersion: 1, stage: 1, roster: [], captain: null, lineup: [], gold: 0,
    inventory: { salve: expedition ? 0 : 1, tonic: expedition ? 0 : 1 }, treasures: [], equipment: {},
    ...(expedition && { researchTree: true, stock: emptyStock(), troopAssignments: {}, troopRulesVersion: 2, troopCapacityBase: DEFAULT_ASSIGNMENT }),
    offers: { officers: [], treasures: [] }, battle: null,
  }
}

export function draftCost(roster: string[], expedition = false) {
  return roster.reduce((cost, id) => cost + (expedition ? termsFor(officerById[id].name).cost : officerById[id].cost), 0)
}

function sample(available: string[], rolls: number[]) {
  const result: string[] = []
  for (const roll of rolls.slice(0, 5)) {
    if (!available.length) break
    const index = Math.min(available.length - 1, Math.max(0, Math.floor(roll * available.length)))
    result.push(available.splice(index, 1)[0])
  }
  return result
}

export function requiredShipIds(state: Campaign, stage: Stage, data: CampaignData) {
  if (data.source !== 'jo' || !state.captain) return []
  const lineup = [state.captain, ...state.lineup.filter((id) => id !== state.captain)]
  return stageDeployment(stage).flatMap((point, index) => {
    const id = lineup[index]
    return id && !state.loadouts?.[id]?.ship
      && isWater({ map: stage.map, terrainNames: stage.jo?.terrainNames }, point) ? [id] : []
  })
}

function expeditionLineup(lineup: string[], captain: string | null) {
  if (lineup.length <= EXPEDITION_FIELD_LIMIT) return lineup
  return [...(captain ? [captain] : []), ...lineup.filter(id => id !== captain)].slice(0, EXPEDITION_FIELD_LIMIT)
}

function deploy(state: Campaign, stage: number, data: CampaignData): Campaign {
  const captain = state.captain
  if (!captain || !state.lineup.includes(captain)) return state
  if (requiredShipIds(state, data.stages[stage - 1], data).length) return state
  if (data.expedition) state = { ...state, lineup: expeditionLineup(state.lineup, state.captain) }
  const progression = state.progression ?? initialProgression
  const lineup = data.expedition ? state.lineup.filter(id => assignedTroops(state, id) > 0) : state.lineup
  if (!lineup.includes(captain)) return state
  const battle = newBattle(data.stages[stage - 1], lineup, captain, data.expedition ? {} : state.equipment, data.officers,
    data.expedition ? {} : state.troopClasses, data.source === 'jo' ? progression.level : undefined,
    data.source === 'jo' ? state.loadouts ?? {} : undefined)
  if (data.expedition) prepareExpedition(battle, data.stages[stage - 1], state)
  if (data.source === 'web' && battle.grid === 'hex') startInitiativeBattle(battle)
  return { ...state, stage, phase: 'battle', battle, clearResult: undefined }
}

function addToLineup(state: Campaign, id: string, data: CampaignData): Campaign {
  if (state.lineup.includes(id) || state.lineup.length >= (data.expedition ? EXPEDITION_FIELD_LIMIT : FIELD_LIMIT)) return state
  const lineup = [...state.lineup, id]
  if (!data.expedition) return { ...state, lineup }
  const available = Math.min(assignedTroops(state, id) || TROOP_STEP, troopBudget(state).reserve, troopCapacity(state))
  const count = Math.floor(available / TROOP_STEP) * TROOP_STEP
  if (count <= 0) return state
  return { ...state, lineup, troopAssignments: { ...state.troopAssignments, [id]: count } }
}

export function campaignReducer(state: Campaign, action: Action, data: CampaignData = webCampaign): Campaign {
  switch (action.type) {
    case 'draw': return data.expedition ? draw(state, action.kind, action.rolls) : state
    case 'abilityLoadout': {
      if (!data.expedition || !state.roster.includes(action.id)
        || !(state.phase === 'camp' || state.phase === 'draft' && state.draftConfirmed)
        || !validSevenLoadout(officerById[action.id].name, action.loadout) || !canEquip(state, action.id, action.loadout)) return state
      const loadout: SevenLoadout = { traits: [...action.loadout.traits], arts: [...action.loadout.arts] }
      return { ...state, abilityLoadouts: { ...state.abilityLoadouts, [action.id]: loadout } }
    }
    case 'reset':
      return createCampaign(data.expedition)
    case 'assignTroops': {
      if (!data.expedition || !state.lineup.includes(action.id)
        || !(state.phase === 'camp' || (state.phase === 'draft' && state.draftConfirmed))
        || !Number.isInteger(action.count) || action.count <= 0 || action.count % TROOP_STEP !== 0) return state
      const limit = assignmentLimit(state, action.id)
      if (action.count > limit) return state
      return { ...state, troopAssignments: { ...state.troopAssignments, [action.id]: action.count } }
    }
    case 'confirmDraft':
      return state.phase === 'draft' && state.captain && (!data.expedition || draftCost(state.roster,true) <= DRAFT_LIMIT) ? { ...state, draftConfirmed: true,
        ...(data.expedition && { initialTroops: state.initialTroops ?? Math.min(EXPEDITION_FIELD_LIMIT, state.roster.length) * DEFAULT_ASSIGNMENT }),
      } : state
    case 'changeTroopClass':
      if (data.expedition) return state
      if (state.phase !== 'camp' && !(state.phase === 'draft' && state.draftConfirmed)) return state
      if (!state.roster.includes(action.id) || action.troopClass === 'siege' || !Object.hasOwn(troopClasses, action.troopClass)) return state
      const current = resolveDeployment(officerById[action.id].role, data.officers[action.id]?.classId,
        state.troopClasses?.[action.id], state.loadouts?.[action.id])
      return { ...state, troopClasses: { ...state.troopClasses, [action.id]: action.troopClass },
        ...(data.source === 'jo' && current.loadout && { loadouts: { ...state.loadouts, [action.id]: current.loadout } }) }
    case 'loadout': {
      if (data.source !== 'jo' || (state.phase !== 'camp' && !(state.phase === 'draft' && state.draftConfirmed))
        || !state.roster.includes(action.id)) return state
      const { siege, ship } = action.loadout
      if ((siege && !Object.hasOwn(siegeEquipment, siege)) || (ship && !Object.hasOwn(ships, ship))) return state
      const { troopClass } = resolveDeployment(officerById[action.id].role, data.officers[action.id]?.classId, state.troopClasses?.[action.id])
      return { ...state, troopClasses: { ...state.troopClasses, [action.id]: troopClass },
        loadouts: { ...state.loadouts, [action.id]: { siege, ship } } }
    }
    case 'recommended': {
      const ids = data.expedition ? suggestedIds : recommendedIds
      return state.phase === 'draft' && !state.draftConfirmed
        ? { ...state, roster: [...ids], lineup: [...ids], captain: ids[0] }
        : state
    }
    case 'draft': {
      if (state.phase !== 'draft' || state.draftConfirmed || !(data.expedition ? openingIds : starterIds).includes(action.id)) return state
      if (state.roster.includes(action.id)) {
        const roster = state.roster.filter((id) => id !== action.id)
        return { ...state, roster, lineup: data.expedition ? expeditionLineup(roster, state.captain === action.id ? null : state.captain) : roster, captain: state.captain === action.id ? null : state.captain }
      }
      const roster = [...state.roster, action.id]
      return draftCost(roster, data.expedition) <= DRAFT_LIMIT ? { ...state, roster, lineup: data.expedition ? expeditionLineup(roster, state.captain) : roster } : state
    }
    case 'captain': {
      if (state.phase === 'draft' && state.draftConfirmed) return state
      if ((state.phase !== 'draft' && state.phase !== 'camp') || !state.roster.includes(action.id)) return state
      if (!state.lineup.includes(action.id) && state.lineup.length >= (data.expedition ? EXPEDITION_FIELD_LIMIT : FIELD_LIMIT)) return state
      const next = addToLineup(state, action.id, data)
      return next.lineup.includes(action.id) ? { ...next, captain: action.id } : state
    }
    case 'lineup': {
      if (state.phase !== 'camp' || !state.roster.includes(action.id) || action.id === state.captain) return state
      if (state.lineup.includes(action.id)) return { ...state, lineup: state.lineup.filter((id) => id !== action.id) }
      return addToLineup(state, action.id, data)
    }
    case 'deploy':
      if (state.phase === 'draft') {
        if (data.expedition && !state.draftConfirmed && draftCost(state.roster,true) > DRAFT_LIMIT) return state
        return deploy(state, 1, data)
      }
      if (state.phase !== 'camp') return state
      return state.stage === STAGE_COUNT ? { ...state, phase: 'complete' } : deploy(state, state.stage + 1, data)
    case 'battle': {
      if (state.phase !== 'battle' || !state.battle) return state
      if (data.expedition && action.action.type === 'item') return state
      const battleWithTerrain = state.battle.terrainNames || !data.stages[state.stage - 1].jo
        ? state.battle
        : { ...state.battle, terrainNames: data.stages[state.stage - 1].jo?.terrainNames }
      const { battle, inventory } = playBattle(battleWithTerrain, state.inventory, action.action, action.seed)
      return battle === battleWithTerrain ? state : settleClear({ ...state, battle, inventory }, data)
    }
    case 'collect': {
      if (state.phase !== 'battle' || state.battle?.result !== 'win' || action.rolls.length < 10) return state
      const { clearResult, ...settled } = settleClear(state, data)
      if (data.expedition) {
        const assignments = { ...state.troopAssignments }
        let losses = state.troopLosses ?? 0
        for (const unit of state.battle.units) {
          if (unit.side !== 'ally' || unit.guest || !state.lineup.includes(unit.id)) continue
          const survivors = Math.min(assignedTroops(state, unit.id), Math.max(0, unit.currentHP))
          losses += assignedTroops(state, unit.id) - survivors
          assignments[unit.id] = Math.floor(survivors / TROOP_STEP) * TROOP_STEP
        }
        settled.troopAssignments = assignments
        const lost = losses - (state.troopLosses ?? 0)
        settled.troopLosses = losses - medicReturn(lost, state.research?.medic)
      }
      const baseReward = data.stages[state.stage - 1].reward
      const reward = data.expedition ? expeditionReward(state.battle, baseReward) : baseReward
      settled.lastClearReward = reward
      if (data.expedition && state.stage === STAGE_COUNT) {
        return { ...settled, phase: 'complete', battle: null, gold: state.gold + reward }
      }
      return {
        ...settled, phase: 'camp', battle: null, gold: state.gold + reward,
        offers: {
          officers: sample(officers.filter(({ id }) => !state.roster.includes(id) && (data.source === 'web' || data.officers[id]))
            .map(({ id }) => id), action.rolls.slice(0, 5)),
          treasures: data.expedition ? [] : sample(treasures.filter(({ id }) => !state.treasures.includes(id)).map(({ id }) => id), action.rolls.slice(5, 10)),
        },
      }
    }
    case 'research': {
      const id = action.id
      if (!data.expedition || state.phase !== 'camp' || !Object.hasOwn(studies, id)) return state
      if (tiers.findIndex(tier => tier.ids.includes(id)) > unlockedTier(state.research)) return state
      const level = state.research?.[id] ?? 0
      const cost = studyCost(id, level)
      if (level >= studies[id].max || state.gold < cost || ((id === 'capacity' || id === 'capacityII') && level > 0 && troopCapacity(state) >= 10000)) return state
      return { ...state, gold: state.gold - cost, research: { ...state.research, [id]: level + 1 } }
    }
    case 'recruitTroops': {
      if (!data.expedition || state.phase !== 'camp' || !recruitCounts.includes(action.count)) return state
      const cost = recruitCost(action.count, state.research?.levy)
      if (state.gold < cost || troopBudget(state).total + action.count > TROOP_LIMIT) return state
      return { ...state, gold: state.gold - cost, recruited: (state.recruited ?? 0) + action.count }
    }
    case 'retry':
      return state.phase === 'battle' && state.battle?.result === 'loss' ? deploy(state, state.stage, data) : state
    case 'buy': {
      if (state.phase !== 'camp' || (data.expedition && action.kind !== 'officers')) return state
      if (action.kind === 'items') {
        if (!Object.hasOwn(items, action.id)) return state
        const id = action.id as ItemId
        const price = items[id].price
        return state.gold >= price
          ? { ...state, gold: state.gold - price, inventory: { ...state.inventory, [id]: state.inventory[id] + 1 } }
          : state
      }
      if (!state.offers[action.kind].includes(action.id)) return state
      const offers = { ...state.offers, [action.kind]: state.offers[action.kind].filter((id) => id !== action.id) }
      if (action.kind === 'officers') {
        const officer = officerById[action.id]
        const price = data.expedition ? termsFor(officer.name).price : officer.price
        return state.gold >= price ? { ...state, gold: state.gold - price, roster: [...state.roster, officer.id], offers,
          ...(data.expedition && {
            initialTroops: state.initialTroops ?? Math.min(EXPEDITION_FIELD_LIMIT, state.roster.length) * DEFAULT_ASSIGNMENT,
            troopAssignments: { ...state.troopAssignments, [officer.id]: 0 },
          }),
        } : state
      }
      const treasure = treasureById[action.id]
      return state.gold >= treasure.price ? { ...state, gold: state.gold - treasure.price, treasures: [...state.treasures, treasure.id], offers } : state
    }
    case 'equip': {
      if (data.expedition || state.phase !== 'camp' || !state.roster.includes(action.officer)) return state
      const equipment = { ...state.equipment }
      if (!action.treasure) {
        delete equipment[action.officer]
        return { ...state, equipment }
      }
      if (!state.treasures.includes(action.treasure) || Object.values(equipment).includes(action.treasure)) return state
      return { ...state, equipment: { ...equipment, [action.officer]: action.treasure } }
    }
  }
}

function restoreBattleUnits(save: Campaign): Campaign {
  const battle = save.battle
  if (!battle || battle.board || battle.grid === 'hex') return save
  const stage = webCampaign.stages[save.stage - 1]
  const renamed = new Map<string, string>()
  const units = battle.units.map((unit) => {
    const officer = unit.side === 'ally' ? officerById[unit.id] : undefined
    const profile = unit.side === 'ally' ? officer : stage.enemies[Number(unit.id.slice('enemy-'.length))]
    const name = profile?.name
    if (name && unit.name !== name) renamed.set(unit.name, name)
    const level = unit.level ?? (unit.side === 'ally' ? 1 : 1 + stage.tier)
    const role = profile?.role ?? (Object.hasOwn(roles, unit.role) ? unit.role : 'lightInfantry')
    if (role !== unit.role) {
      const stats = unitStats(role, stage.tier, officer && { bonus: officer.bonus, treasure: save.equipment[unit.id] })
      return { ...unit, ...stats, hp: unit.hp, mp: MAX_ENERGY, name: name ?? unit.name, role, level }
    }
    if ((!name || unit.name === name) && unit.level === level) return unit
    return { ...unit, name: name ?? unit.name, level }
  })
  if (units.every((unit, index) => unit === battle.units[index])) return save
  const log = battle.log.map((line) => {
    for (const [before, after] of renamed) line = line.replaceAll(before, after)
    return line
  })
  return { ...save, battle: { ...battle, units, log } }
}

function restoreTroopSizes(save: Campaign) {
  if (save.troopSizeVersion === 1) return save
  const battle = save.battle
  if (battle) {
    for (const unit of [...battle.units, ...(battle.reinforcements ?? [])]) {
      if (unit.side === 'ally' && !unit.guest && save.equipment[unit.id]) unit.treasure = save.equipment[unit.id]
      const max = troopStrength(isSoldier(unit), unit.treasure)
      unit.currentHP = unit.currentHP > 0 && unit.hp > 0
        ? Math.max(1, Math.round(max * Math.min(unit.currentHP, unit.hp) / unit.hp)) : 0
      unit.hp = max
    }
  }
  Reflect.deleteProperty(save, 'troopScale')
  save.troopSizeVersion = 1
  return save
}

const saveKeys = { web: 'iron-pass.v1', jo: 'iron-pass.jo.v1', expedition: 'seven.expedition.v1' }

function restoreExpeditionEnemies(battle: Battle, stage: Stage) {
  if (!battle.units.some(unit => unit.side === 'enemy' && isSoldier(unit))) return
  const renamed = new Map<string, string>()
  stage.enemies.forEach((officer, slot) => {
    const unit = battle.units.find(unit => unit.side === 'enemy' && unit.id === 'enemy-' + slot)
    if (!unit) return
    if (isSoldier(unit)) renamed.set(unit.name, officer.name)
    const { attack, defense, move, range } = unitStats(officer.role, stage.tier)
    Object.assign(unit, { name: officer.name, enemyKind: 'officer', role: officer.role, attack, defense, move, range })
  })
  battle.objectives = stage.expedition?.chief ? [stage.expedition.chief] : undefined
  battle.log = battle.log.map(line => line.replace(/[가-힣]+병\d+/g, name => renamed.get(name) ?? name))
}

export function loadCampaign(source: keyof typeof saveKeys = 'web', strict = false): Campaign {
  try {
    const raw = localStorage.getItem(saveKeys[source])
    if (raw != null) {
      const save = JSON.parse(raw) as Campaign & { growth?: unknown; battle: (Battle & { experience?: unknown }) | null }
      if (['draft', 'battle', 'camp', 'complete'].includes(save.phase)
          && Number.isInteger(save.stage) && save.stage >= 1 && save.stage <= STAGE_COUNT
          && Array.isArray(save.roster) && Array.isArray(save.lineup)
          && save.inventory && save.equipment && save.offers
          && (save.phase !== 'battle' || save.battle?.units)) {
        if (source === 'expedition') {
          Reflect.deleteProperty(save, 'spoilChoices')
          save.gold += removeRetiredStudies(save.research)
          removeRetiredStudies(save.battle?.research)
          removeRetiredStudies(save.battle?.enemyResearch)
          if (!save.researchTree) {
            for (const research of [save.research, save.battle?.research]) {
              if (!research?.capacity) continue
              const levels = Math.ceil(research.capacity / 4)
              research.capacity = Math.min(5, levels)
              if (levels > 5) research.capacityII = levels - 5
            }
            save.researchTree = true
          }
          // Preserve existing troops on migration; only new expeditions start at 1,000 per officer.
          const legacy = save.troopRulesVersion !== 2
          const legacyDefault = save.phase === 'draft' && !save.draftConfirmed ? DEFAULT_ASSIGNMENT : 4000
          if (legacy) {
            if (!(save.phase === 'draft' && !save.draftConfirmed)) {
              save.initialTroops ??= Math.min(EXPEDITION_FIELD_LIMIT, save.roster.length) * legacyDefault
            }
            const assigned = save.roster.map(id => save.troopAssignments?.[id] ?? legacyDefault)
            const deployed = save.battle?.units.filter(unit => unit.side === 'ally' && !unit.guest).map(unit => unit.hp) ?? []
            save.troopCapacityBase = Math.min(10_000, Math.ceil(Math.max(DEFAULT_ASSIGNMENT, ...assigned, ...deployed) / TROOP_STEP) * TROOP_STEP)
            if (save.troopAssignments) {
              for (const id of save.roster) save.troopAssignments[id] ??= legacyDefault
            }
            save.troopRulesVersion = 2
          }
          save.lineup = expeditionLineup(save.lineup, save.captain)
          if (save.phase === 'camp' && save.troopAssignments) {
            for (const [id, count] of Object.entries(save.troopAssignments)) {
              save.troopAssignments[id] = Math.floor(count / TROOP_STEP) * TROOP_STEP
            }
          }
          if (save.battle) {
            const stage = expeditionCampaign.stages[save.stage - 1]
            const enemies = new Set(stage.enemies.map((_, index) => 'enemy-' + index))
            save.battle.units = save.battle.units.filter(unit => unit.side === 'enemy'
              ? enemies.has(unit.id) : unit.guest || save.lineup.includes(unit.id))
            const activeId = save.battle.initiative?.order[save.battle.initiative.index]
            if (activeId && !save.battle.units.some(unit => unit.id === activeId)) {
              delete save.battle.initiative
              resumeInitiativeBattle(save.battle)
            }
            for (const unit of save.battle.units) delete unit.troopClass
          }
          delete save.troopClasses
          if (save.battle) restoreExpeditionEnemies(save.battle, expeditionCampaign.stages[save.stage - 1])
          if (!save.troopAssignments) {
            save.troopAssignments = Object.fromEntries(save.roster.map(id => [id, legacy ? legacyDefault : DEFAULT_ASSIGNMENT]))
            save.inventory = { salve: 0, tonic: 0 }
            save.treasures = []
            save.equipment = {}
            save.offers.treasures = []
            if (save.spoils) Reflect.deleteProperty(save.spoils, 'provisions')
            for (const unit of save.battle?.units ?? []) {
              if (unit.side !== 'ally' || unit.guest) continue
              const max = assignedTroops(save, unit.id)
              unit.currentHP = unit.currentHP > 0 ? Math.max(1, Math.round(unit.currentHP / unit.hp * max)) : 0
              unit.hp = max
              const item = unit.treasure && treasureById[unit.treasure]
              if (item && (item.stat === 'attack' || item.stat === 'defense')) unit[item.stat] -= item.amount
              delete unit.treasure
            }
          }
          // Credit explicitly saved equipment once. Keep an ongoing pre-rank battle intact.
          retireRemovedArts(save)
          mergeAssaultTraits(save)
          const migrateStock = !save.stock
          save.stock ??= emptyStock()
          for (const id of save.roster) {
            const name = officerById[id]?.name
            const slots = save.abilityLoadouts?.[id]
            if (!slots) continue
            if (!name || !validSevenLoadout(name, slots)) {
              delete save.abilityLoadouts![id]
              continue
            }
            const base = baseSkills(name)
            for (const kind of ['traits','arts'] as const) {
              slots[kind].forEach((key, i) => {
                if (!key) return
                if (migrateStock) save.stock![kind][key] = (save.stock![kind][key] ?? 0) + 1
                if (key === (kind === 'traits' ? base.traitId : base.artId)) slots[kind][i] = null
              })
            }
          }
          if (save.battle) {
            for (const unit of save.battle.units) {
              if (!sevenOfficers[unit.name]) continue
              const existing = unit.seven
              const origin = unit.sevenOrigin
              prepareSevenUnit(unit, unit.side === 'ally' ? save.abilityLoadouts?.[unit.id] : undefined)
              if (origin) unit.sevenOrigin = origin
              if (existing && validSevenLoadout(unit.name, existing.loadout) && Array.isArray(existing.effects)
                && existing.cooldowns && existing.daily && Number.isInteger(existing.turn) && existing.turn >= 0) {
                unit.seven = { ...makeSevenState(unit.name, existing.loadout), ...existing }
              }
              unit.seven!.ranked = true
              const fixedArt = baseSkills(unit.name).artId
              const fixedTrait = baseSkills(unit.name).traitId
              unit.seven!.loadout.traits = unit.seven!.loadout.traits.map(id => id === fixedTrait ? null : id) as SevenLoadout['traits']
              unit.seven!.loadout.arts = unit.seven!.loadout.arts.map(id => id === fixedArt ? null : id) as SevenLoadout['arts']
            }
            resumeInitiativeBattle(save.battle)
            const active = save.battle.units.find(unit => unit.id === save.battle!.initiative?.order[save.battle!.initiative.index])
            if (active) beginSevenTurn(save.battle, active)
          }
          return save
        }
        if (save.battle) {
          for (const unit of [...save.battle.units, ...(save.battle.reinforcements ?? [])]) {
            Reflect.deleteProperty(unit, 'tacticPoints')
            Reflect.deleteProperty(unit, 'usedWarArts')
          }
          save.battle.units = save.battle.units.map((unit) => unit.mp === MAX_ENERGY ? unit : ({
            ...unit, mp: MAX_ENERGY, currentMP: Math.max(0, MAX_ENERGY - Math.max(0, unit.mp - unit.currentMP)),
          }))
        }
        if (source === 'jo') {
          delete save.growth
          if (save.battle) delete save.battle.experience
          for (const id of save.roster) {
            if (!officerById[id] || save.troopClasses?.[id] !== 'siege') continue
            const converted = resolveDeployment(officerById[id].role, undefined, 'siege', save.loadouts?.[id])
            save.troopClasses[id] = converted.troopClass
            save.loadouts = { ...save.loadouts, [id]: converted.loadout }
          }
          if (save.battle && !save.battle.deployments) {
            for (const unit of [...save.battle.units, ...(save.battle.reinforcements ?? [])]) {
              Object.assign(unit, resolveDeployment(unit.role, unit.jo?.classId, unit.troopClass,
                unit.loadout ?? save.loadouts?.[unit.id]))
            }
            save.battle.deployments = true
            syncDeploymentPositions(save.battle)
            for (const unit of save.battle.units) {
              if (unit.side === 'ally' && !unit.guest && unit.loadout && save.roster.includes(unit.id)) {
                save.loadouts = { ...save.loadouts, [unit.id]: unit.loadout }
              }
            }
          }
          save.progression ??= { ...initialProgression }
          return restoreTroopSizes(save)
        }
        const restored = restoreTroopSizes(restoreBattleUnits(save))
        if (restored.phase === 'battle' && restored.battle?.grid === 'hex') resumeInitiativeBattle(restored.battle)
        return restored
      }
      if (strict) throw new Error('Invalid campaign save')
    }
  } catch (error) {
    if (strict) throw error
  }
  return createCampaign(source === 'expedition')
}

export function saveCampaign(state: Campaign, source: keyof typeof saveKeys = 'web') {
  try {
    localStorage.setItem(saveKeys[source], JSON.stringify(state))
    return true
  } catch {
    return false
  }
}
