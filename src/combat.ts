import type { SevenStats } from './seven-stats.ts'
import type { Research } from './research.ts'
import { deploymentArts, navalLessons, resolveDeployment, ships, siegeEquipment, structureStats } from './deployments.ts'
import type { Loadout } from './deployments.ts'
import { expeditionTroopFor, roles, troopClassFor } from './unit-classes.ts'
import type { Role, TroopClass } from './unit-classes.ts'
import { HEIGHT, OFFICER_TROOPS, SALVE_HEAL, SOLDIER_TROOPS, TROOP_SCALE, WIDTH, enemyKindFor, isTerrain, officerById, stageDeployment, stageGuests, terrains, treasureById } from './data.ts'
import type { ItemId, Point, Stage, StageBoard, StageUnit, Stats } from './data.ts'
import { officerAttributes } from './officer-attributes.ts'
import { officerWarArts } from './officer-war-arts.ts'
import { JO_FIRE_TERRAIN, joTerrainId } from './jo-game.ts'
import type { JoProfile } from './jo-game.ts'
import { TACTIC_ENERGY_COST, warArtEnergyCost, warArts } from './war-arts.ts'
import type { BattleElement, WarArtId } from './war-arts.ts'
import { cellCenter, gridDistance, hexDirection, hexStep, neighbors, validCell } from './grid.ts'
import type { Grid } from './grid.ts'
import { beginSevenTurn, finishSevenTurn, sevenAfterAttack, sevenAIPlan, sevenDamage, sevenEffect, sevenHit, sevenMovement, sevenPhysicalStats, sevenTravelCost, recoverSevenAttack, useSevenArt, walkSeven, withSevenKillRewards } from './seven-combat.ts'
import { baseSkills, hasTrait, sevenClasses, sevenOfficers } from './seven-abilities.ts'
import type { SevenState } from './seven-abilities.ts'

export { gridDistance as distance, validCell } from './grid.ts'

export const MAX_ENERGY = 100

export function controlStatus(unit: { pinnedUntil?: number; confusedUntil?: number }) {
  if (unit.pinnedUntil !== undefined) return unit.confusedUntil !== undefined ? '공황' : '저지'
  return unit.confusedUntil !== undefined ? '혼란' : null
}

export type Facing = 'down' | 'up' | 'left' | 'right'
export type UnitMovement = { unit: string; path: Point[] }
export type BattleHit = {
  technique?: string
  attacker: string; target: string; kind: 'attack' | 'counter' | 'fire'
  damage: number; remainingHP: number; blocked: boolean
  element?: BattleElement; burningTile?: Point
}
export type BattleImpact = BattleHit & { facing: Facing; artId?: string }
export type BattleEvent = { move: UnitMovement } | {
  impact: BattleImpact
  additionalImpacts?: BattleHit[]
  flameCells?: { point: Point; target?: string }[]
}
  | { confusion: string[] } | { pin: string[] } | { silence: string[] } | { turn: 'enemy' }

export type Unit = Point & Stats & {
  stats?: SevenStats
  seven?: SevenState
  sevenOrigin?: Point
  morale?: number; fieldAttack?: number; fieldDefense?: number
  id: string; name: string; role: Role; side: 'ally' | 'enemy'; captain: boolean;
  troopClass?: TroopClass
  loadout?: Loadout
  treasure?: string
  afloat?: boolean
  pinnedUntil?: number
  confusedUntil?: number
  currentHP: number; currentMP: number; moved: boolean; done: boolean
  level?: number
  facing?: Facing
  jo?: JoProfile
  guest?: boolean
  enemyKind?: 'officer' | 'soldier'
  behavior?: number
}
export type Battle = {
  lateBattle?: boolean
  research?: Research
  enemyResearch?: Research
  sevenMoraleBudget?: true
  sevenTraps?: (Point & { source: string; side: Unit['side'] })[]
  map: readonly string[]; units: Unit[]; round: number; result: 'win' | 'loss' | null; log: string[]
  stageName?: string
  grid?: Grid
  board?: StageBoard
  events?: BattleEvent[]
  initiative?: { order: string[]; index: number; skipAlliedFire?: true }
  pendingMove?: { unit: string; origin: Point; facing?: Facing; previousCell?: Point }
  reinforcements?: Unit[]
  objectives?: string[]
  flooded?: (Point & { round: number })[]
  burning?: (Point & { round: number; source?: string })[]
  extinguishedTerrain?: string[]
  terrainNames?: string[]
  deployments?: boolean
  structureHP?: Record<string, number>
}
export type BattleAction =
  | { type: 'sevenArt'; unit: string; art: string; target: Point }
  | { type: 'move'; unit: string; to: Point }
  | { type: 'cancel-move'; unit: string }
  | { type: 'attack' | 'fire'; unit: string; target: string }
  | { type: 'warArt'; unit: string; target: string | Point; art: WarArtId }
  | { type: 'extinguish'; unit: string; target: Point }
  | { type: 'item'; unit: string; item: ItemId }
  | { type: 'wait'; unit: string }
  | { type: 'initiative-ai'; unit: string; day: number }
  | { type: 'ally-ai'; unit: string; day: number }
  | { type: 'end' }

export const FIRE_RANGE = 3
export const key = ({ x, y }: Point) => `${x},${y}`
export function facingBetween(from: Point, to: Point, grid?: Grid): Facing {
  if (grid === 'hex' && from.y !== to.y) {
    const a = cellCenter(from, grid), b = cellCenter(to, grid)
    if (Math.abs(b.x - a.x) > Math.abs(b.y - a.y)) return b.x > a.x ? 'right' : 'left'
    return b.y > a.y ? 'down' : 'up'
  }
  if (from.x !== to.x) return from.x < to.x ? 'right' : 'left'
  return from.y < to.y ? 'down' : 'up'
}
export function terrainAt(map: readonly string[], { x, y }: Point) {
  const tile = map[y]?.[x]
  return isTerrain(tile) ? tile : undefined
}
export const unitAt = (battle: Battle, point: Point) => battle.units.find((unit) => unit.currentHP > 0 && unit.x === point.x && unit.y === point.y)

function makeUnit(id: string, name: string, role: Role, side: Unit['side'], position: Point, stats: Stats, level: number, captain = false): Unit {
  return { ...position, ...stats, id, name, role, side, captain, level, currentHP: stats.hp, mp: MAX_ENERGY, currentMP: MAX_ENERGY, moved: false, done: false }
}

export function troopStrength(soldier: boolean, treasureId?: string) {
  const treasure = treasureId ? treasureById[treasureId] : undefined
  const bonus = treasure?.stat === 'hp' ? treasure.amount * TROOP_SCALE : 0
  return (soldier ? SOLDIER_TROOPS : OFFICER_TROOPS) + bonus
}

export function unitStats(role: Role, tier: number, officer?: { bonus: number; treasure?: string }): Stats {
  const { hp, mp, attack, defense, move, range } = roles[role]
  if (!officer) return { hp: (Math.floor(hp * 0.65) + tier * 4) * TROOP_SCALE, mp, attack: attack - 5 + tier, defense: Math.max(0, defense - 2 + tier), move, range }
  const stats: Stats = { hp: hp + officer.bonus * 4, mp, attack: attack + officer.bonus, defense, move, range }
  const treasure = officer.treasure ? treasureById[officer.treasure] : undefined
  if (treasure) stats[treasure.stat] += treasure.amount
  stats.hp *= TROOP_SCALE
  return stats
}

function joUnitStats(profile: JoProfile, treasureId?: string): Stats {
  const { hp, mp, move, pattern } = profile
  const range = pattern === 'all' ? 0 : Math.max(0, ...pattern.map(({ x, y }) => Math.abs(x) + Math.abs(y)))
  const stats: Stats = { hp, mp, attack: 0, defense: 0, move, range }
  const treasure = treasureId ? treasureById[treasureId] : undefined
  if (treasure) stats[treasure.stat] += treasure.amount
  stats.hp *= TROOP_SCALE
  return stats
}

export function newBattle(stage: Stage, lineup: string[], captain: string, equipment: Record<string, string>, profiles: Record<string, JoProfile> = {}, troopClasses: Partial<Record<string, TroopClass>> = {}, campaignLevel?: number, loadouts?: Partial<Record<string, Loadout>>): Battle {
  const levelModifier = (offset: number | undefined) => offset === undefined || offset === 0xffff ? 0 : offset < 50 ? offset : 50 - offset
  const slots = stageDeployment(stage)
  const ordered = [captain, ...lineup.filter((id) => id !== captain)].slice(0, slots.length)
  const allies = ordered.map((id, i) => {
    const { name, role, bonus } = officerById[id]
    const jo = profiles[id]
    const level = campaignLevel ?? jo?.level ?? 1
    const stats = jo ? joUnitStats(jo, equipment[id]) : unitStats(role, stage.tier, { bonus, treasure: equipment[id] })
    stats.hp = troopStrength(false, equipment[id])
    return { ...makeUnit(id, name, role, 'ally', slots[i], stats, level, id === captain), jo, treasure: equipment[id],
      ...(loadouts ? resolveDeployment(role, jo?.classId, troopClasses[id], loadouts[id]) : { troopClass: troopClasses[id] }) }
  })
  const enemies = stage.enemies.map(({ x, y, role, name, jo, facing, levelOffset, behavior, enemyKind }, i) => {
    const level = Math.max(1, (jo?.level ?? 1) + stage.tier + levelModifier(levelOffset))
    const stats = jo ? joUnitStats(jo) : unitStats(role, stage.tier)
    stats.hp = troopStrength((enemyKind ?? enemyKindFor(name)) === 'soldier')
    return { ...makeUnit(`enemy-${i}`, name, role, 'enemy', { x, y }, stats, level), jo, ...(loadouts && resolveDeployment(role, jo?.classId)), facing, behavior: behavior ?? stage.enemyBehavior, enemyKind }
  })
  const guestCounts = new Map<number, number>()
  const makeGuest = ({ x, y, role, name, jo, facing, levelOffset, behavior, enemyKind }: StageUnit, index: number, phase: 'initial' | 'reserve') => {
    let id = `guest-web-${phase}-${index}`
    if (jo) {
      const count = (guestCounts.get(jo.id) ?? 0) + 1
      guestCounts.set(jo.id, count)
      id = count === 1 ? `guest-${jo.id}` : `guest-${jo.id}-${count}`
    }
    const level = Math.max(1, (jo?.level ?? 1) + levelModifier(levelOffset))
    const stats = jo ? joUnitStats(jo) : unitStats(role, stage.tier)
    stats.hp = troopStrength((enemyKind ?? enemyKindFor(name)) === 'soldier')
    return { ...makeUnit(id, name, role, 'ally', { x, y }, stats, level), jo, ...(loadouts && resolveDeployment(role, jo?.classId)), facing, guest: true, behavior, enemyKind }
  }
  const guests = stageGuests(stage).map((unit, index) => makeGuest(unit, index, 'initial'))
  const reinforcements = stage.jo?.reinforcements.map((unit, index) => makeGuest(unit, index, 'reserve'))
  const battle: Battle = {
    stageName: stage.name, grid: stage.grid, ...(stage.board && { board: stage.board }), map: stage.map, units: [...allies, ...guests, ...enemies], round: 1, result: null,
    ...(loadouts && { deployments: true }), reinforcements, objectives: stage.jo?.objectives, terrainNames: stage.jo?.terrainNames, log: [`${stage.name} 전투 시작. 아군이 먼저 행동합니다.`],
  }
  if (battle.deployments) syncDeploymentPositions(battle)
  return battle
}

export function movementCost(map: readonly string[], point: Point, unit?: Pick<Unit, 'jo'> & Partial<Unit>): number | null {
  if (unit?.seven) return sevenTravelCost(map, point, unit as Unit)
  const original = joTerrainId(map, point)
  if (original !== undefined) {
    const cost = unit?.jo?.terrain[30 + original] ?? 1
    return cost === 255 ? null : cost
  }
  const terrain = terrainAt(map, point)
  return terrain ? terrains[terrain].moveCost : null
}

export function isWater(battle: Pick<Battle, 'map' | 'terrainNames'>, point: Point) {
  return /^(연못|소하|대하|배)$/.test(terrainName(battle, point)) || ['r', 'w'].includes(terrainAt(battle.map, point) ?? '')
}

export function syncDeploymentPositions(battle: Battle) {
  for (const unit of [...battle.units, ...(battle.reinforcements ?? [])]) {
    unit.afloat = isWater(battle, unit)
    if (unit.afloat && !unit.loadout?.ship) {
      unit.loadout = { ...unit.loadout, ship: 'skiff' }
    }
  }
}

function crossing(battle: Battle, point: Point) {
  return /^(도하구|여울)$/.test(terrainName(battle, point)) || terrainAt(battle.map, point) === 'j'
}

function travelCost(battle: Battle, unit: Unit, from: Point, to: Point) {
  if (!battle.deployments) return movementCost(battle.map, to, unit)
  const intoWater = isWater(battle, to)
  if (intoWater && !unit.loadout?.ship) return null
  if (isWater(battle, from) !== intoWater && !crossing(battle, intoWater ? from : to)) return null
  return intoWater || crossing(battle, to) ? 1 : movementCost(battle.map, to, unit)
}

export function reachable(battle: Battle, unit: Unit, limit: number) {
  const start = { x: unit.x, y: unit.y, cost: 0, from: null as string | null, occupied: false }
  const cells = new Map([[key(start), start]])
  const others = battle.units.filter((other) => other !== unit && other.currentHP > 0)
  const occupied = new Set(others.map(key))
  const blocked = new Set(others.filter((other) => other.side !== unit.side).map(key))
  // Enemy zones stop movement on entry. A unit starting inside may withdraw.
  const controlled = new Set<string>()
  if (unit.seven) {
    for (const enemy of others) {
      if (enemy.side !== unit.side) {
        for (const point of neighbors(enemy, battle.grid)) controlled.add(key(point))
      }
    }
  }
  const pending = [start]
  while (pending.length) {
    pending.sort((a, b) => b.cost - a.cost)
    const cell = pending.pop()!
    if (cells.get(key(cell)) !== cell) continue
    for (const point of neighbors(cell, battle.grid)) {
      const moveCost = travelCost(battle, unit, cell, point)
      if (moveCost == null || blocked.has(key(point))) continue
      const cost = cell.cost + moveCost
      if (cost > limit || cost >= (cells.get(key(point))?.cost ?? Infinity)) continue
      const next = { ...point, cost, from: key(cell), occupied: occupied.has(key(point)) }
      cells.set(key(point), next)
      if (!controlled.has(key(point))) pending.push(next)
    }
  }
  return [...cells.values()]
}

export function movementLimit(unit: Unit) {
  if (unit.seven) return sevenMovement(unit)
  const kind = unit.troopClass ?? troopClassFor(unit.role, unit.jo?.classId)
  if (kind === 'cavalry') return 6
  if (kind === 'infantry' || kind === 'ranged') return 5
  return unit.move
}

export function movesFor(battle: Battle, unit: Unit, includePassThrough = false) {
  const queue = battle.initiative
  return battle.result || (queue && queue.order[queue.index] !== unit.id) || unit.side !== 'ally' || unit.guest || unit.moved || unit.done || unit.currentHP <= 0 || (unit.pinnedUntil ?? 0) >= battle.round
    ? [] : reachable(battle, unit, movementLimit(unit)).filter(({ cost, occupied }) => cost > 0 && (includePassThrough || !occupied))
}

function rangedReach(x: number, y: number) {
  return x + y > 0 && x <= 2 && y <= 2 && x + y <= 3
}

function hexRangedArtReach(origin: Point, point: Point, steps: number, longShot = false) {
  return steps > 0 && (steps <= 2 || (steps === 3 && (longShot || hexDirection(origin, point) < 0)))
}

function withinRange(unit: Unit, point: Point, fire: boolean, grid?: Grid, origin: Point = unit) {
  if (unit.seven) {
    const distance = gridDistance(origin, point, grid)
    return !fire && distance > 0 && distance <= sevenClasses[sevenOfficers[unit.name].troop].range
  }
  const kind = fire ? undefined : unit.afloat ? 'ranged' : unit.troopClass ?? troopClassFor(unit.role, unit.jo?.classId)
  const steps = gridDistance(origin, point, grid)
  if (grid === 'hex') {
    if (kind === 'ranged') return steps > 0 && steps <= 2
    if (kind === 'infantry' || kind === 'cavalry') return steps === 1
    return steps > 0 && (fire ? steps <= FIRE_RANGE : unit.jo?.pattern === 'all' || steps <= unit.range)
  }
  if (kind === 'infantry' || kind === 'cavalry' || kind === 'ranged') {
    const x = Math.abs(point.x - origin.x)
    const y = Math.abs(point.y - origin.y)
    return kind === 'ranged' ? rangedReach(x, y) : x + y > 0 && x <= 1 && y <= 1
  }
  if (!fire && unit.jo) {
    const pattern = unit.jo.pattern
    return steps > 0 && (pattern === 'all' || pattern.some(({ x, y }) => x === point.x - origin.x && y === point.y - origin.y))
  }
  return steps > 0 && steps <= (fire ? FIRE_RANGE : unit.range)
}

export function attackCells(unit: Unit, fire = false, map?: readonly string[], grid?: Grid) {
  const cells: Point[] = []
  for (let y = 0; y < (map?.length ?? HEIGHT); y++) {
    for (let x = 0; x < (map?.[y].length ?? WIDTH); x++) {
      const point = { x, y }
      if ((!map || validCell(point, map)) && withinRange(unit, point, fire, grid)) cells.push(point)
    }
  }
  return cells
}

export const hasTactics = (unit: Unit) => unit.jo?.hasTactics ?? roles[unit.role].group === '문관계'

export function canAttack(attacker: Unit, target: Unit, fire = false, grid?: Grid) {
  if (attacker.seven && fire) return false
  if (attacker.confusedUntil !== undefined || attacker.seven && sevenEffect(attacker, 'confusion')) return false
  if (attacker.currentHP <= 0 || target.currentHP <= 0 || attacker.side === target.side || attacker.done) return false
  if (fire && (!hasTactics(attacker) || attacker.currentMP < TACTIC_ENERGY_COST)) return false
  return withinRange(attacker, target, fire, grid)
}

export function movementPath(cells: ReturnType<typeof movesFor>, destination: Point) {
  const byKey = new Map(cells.map((cell) => [key(cell), cell]))
  const path: Point[] = []
  let cell = byKey.get(key(destination))
  if (cell?.occupied) return path
  while (cell) {
    path.unshift({ x: cell.x, y: cell.y })
    cell = cell.from === null ? undefined : byKey.get(cell.from)
  }
  return path
}

function note(battle: Battle, message: string) {
  battle.log = [...battle.log.slice(-9), message]
}

function updateResult(battle: Battle) {
  if (!battle.units.some((unit) => unit.captain && unit.currentHP > 0)) {
    battle.result = 'loss'
    note(battle, '총대장이 쓰러졌습니다.')
  } else if (!battle.units.some((unit) => unit.side === 'enemy' && unit.currentHP > 0
    && (!battle.objectives || battle.objectives.includes(unit.name)))) {
    battle.result = 'win'
    note(battle, battle.objectives ? `${battle.objectives.join('·')}을 격파했습니다.` : '적군을 모두 격파했습니다.')
  }
}

const defaultAttributes = [75, 70, 75] as const
export function isSoldier(unit: Unit) {
  return (unit.side === 'enemy' || unit.guest === true) && (unit.enemyKind ?? enemyKindFor(unit.name)) === 'soldier'
}

export function attributesOf({ name, jo, soldier, player = false }: { name: string; jo?: JoProfile; soldier?: boolean; player?: boolean }) {
  const local = officerAttributes[name]
  const original = jo?.attributes
  const attributes = player && local ? local : original
    ? [...[original[0], original[2], original[1]].map((value) => value * 2), ...(local ? [local[3]] : [])]
    : local ?? defaultAttributes
  return soldier ? attributes.map((value) => Math.min(value, 50)) : attributes
}

export function battleAttributes(unit: Unit) {
  if (unit.seven && sevenOfficers[unit.name]?.stats) return sevenOfficers[unit.name].stats!
  return attributesOf({ ...unit, soldier: isSoldier(unit), player: unit.side === 'ally' && !unit.guest })
}

export function extinguishChance(unit: Unit) {
  return Math.round(Math.min(95, Math.max(5, battleAttributes(unit)[1])))
}

export function isBurning(battle: Battle, point: Point) {
  const location = key(point)
  return battle.burning?.some((tile) => key(tile) === location)
    || (joTerrainId(battle.map, point) === JO_FIRE_TERRAIN && !battle.extinguishedTerrain?.includes(location))
}

export function extinguishCells(battle: Battle, unit: Unit): Point[] {
  if (unit.confusedUntil !== undefined || unit.currentMP < TACTIC_ENERGY_COST) return []
  return [{ x: unit.x, y: unit.y }, ...neighbors(unit, battle.grid)].filter((tile) => isBurning(battle, tile))
}

const standardTroopRole = { infantry: 'lightInfantry', cavalry: 'lightCavalry', ranged: 'crossbowman' } as const

export function physicalStats(unit: Unit, battle?: Battle) {
  if (unit.seven) return sevenPhysicalStats(unit,battle)
  const [, , leadership] = battleAttributes(unit)
  const troop = unit.afloat ? 'ranged' : unit.troopClass ?? troopClassFor(unit.role, unit.jo?.classId)
  const role = unit.morale !== undefined && !unit.afloat && (expeditionTroopFor(unit.role) === 'infantry' || expeditionTroopFor(unit.role) === 'shield')
    ? 'lightInfantry' : troop && troop !== 'siege' && troop !== troopClassFor(unit.role) ? standardTroopRole[troop] : unit.role
  // Expedition battles use larger troop assignments; keep troop losses from dominating both stats.
  const commandDivisor = unit.morale === undefined ? SOLDIER_TROOPS : OFFICER_TROOPS * 2
  const command = Math.floor(unit.currentHP * leadership / commandDivisor)
  return {
    attack: command + roles[role].attack + (unit.fieldAttack ?? 0),
    defense: command + roles[role].defense + (unit.fieldDefense ?? 0),
  }
}

function equippedBonus(unit: Unit, stat: 'attack' | 'defense') {
  const treasure = unit.treasure ? treasureById[unit.treasure] : undefined
  return treasure?.stat === stat ? treasure.amount : 0
}

export function basicPhysicalDamage(attack: number, defense: number) {
  return Math.max(1, 25 + Math.trunc((attack - defense) / 2))
}

// Provisional for tactics until the supplied 7.0 tactic formula is verified.
function hitRate(ratio: number) {
  if (ratio >= 1) return Math.min(100, Math.floor(80 + 10 * ratio))
  if (ratio >= 0.5) return Math.floor(30 + 60 * ratio)
  return Math.max(30, Math.floor(90 * ratio))
}

export function canCounter(defender: Unit, attacker: Unit, grid?: Grid) {
  if (defender.seven && (sevenEffect(defender, 'noCounter') || sevenEffect(defender, 'confusion'))) return false
  return defender.confusedUntil === undefined && defender.currentHP > 0 && attacker.currentHP > 0 && withinRange(defender, attacker, false, grid)
}

export function forecastAttack(battle: Battle, attacker: Unit, target: Unit, kind: BattleImpact['kind'] = 'attack', artPercent?: number) {
  const prediction = rawAttack(battle, attacker, target, kind, artPercent)
  if (!attacker.seven || !target.seven || kind === 'fire') return prediction
  const copy = structuredClone(battle)
  const source = copy.units.find(u => u.id === attacker.id)!
  const recipient = copy.units.find(u => u.id === target.id)!
  const damage = sevenHit(copy, source, recipient, prediction.damage, kind === 'counter')
  return { ...prediction, damage, counter: prediction.counter && canCounter(recipient, source, battle.grid) }
}

/** Preview the same normal attack and counter sequence used by strike, including seven effects. */
export function forecastExchange(battle: Battle, attacker: Unit, target: Unit) {
  const copy = structuredClone(battle)
  const source = copy.units.find(unit => unit.id === attacker.id)!
  const recipient = copy.units.find(unit => unit.id === target.id)!
  const hit = rawAttack(copy, source, recipient, 'attack').hit
  source.done = true
  if (source.stats) source.stats.attacks++
  const attack = resolveImpact(copy, source, recipient, 'attack', () => 0)
  if (source.seven) sevenAfterAttack(copy, source, recipient)
  const counter = canCounter(recipient, source, copy.grid)
  const response = counter ? resolveImpact(copy, recipient, source, 'counter', () => 0) : undefined
  return {
    hit,
    damage: attack.damage,
    counter,
    counterDamage: response?.damage ?? 0,
    attackerRemaining: source.currentHP,
    targetRemaining: recipient.currentHP,
  }
}

function rawAttack(battle: Battle, attacker: Unit, target: Unit, kind: BattleImpact['kind'] = 'attack', artPercent?: number, record=false) {
  if (attacker.seven && target.seven) return {
    hit: 100,
    damage: sevenDamage(battle, attacker, target, { record, counter: kind === 'counter', power: artPercent ?? 100 }),
    counter: kind === 'attack' && canCounter(target, attacker, battle.grid),
  }
  const [, intelligence] = battleAttributes(attacker)
  const [, resistance] = battleAttributes(target)
  if (kind === 'fire') {
    return {
      hit: hitRate(intelligence / Math.max(1, resistance)),
      damage: Math.max(3, attacker.attack + 6 + Math.trunc((intelligence - resistance) / 10)) * TROOP_SCALE,
      counter: false,
    }
  }
  const attack = physicalStats(attacker).attack + equippedBonus(attacker, 'attack')
  const defense = physicalStats(target).defense + equippedBonus(target, 'defense')
  const base = basicPhysicalDamage(attack, defense)
  // Apply the counter reduction in combat units before converting to troop losses.
  const scale = attacker.morale === undefined ? TROOP_SCALE : TROOP_SCALE * 3
  const physical = (kind === 'counter' ? Math.max(1, Math.floor(base * 0.75)) : base) * scale
  const damage = artPercent === undefined ? expeditionAdvantageDamage(physical, attacker, target) : troopArtDamage(physical, attacker, target, artPercent)
  return {
    hit: 100,
    damage,
    counter: kind === 'attack' && canCounter(target, attacker, battle.grid),
  }
}

function damageUnit(unit: Unit, damage: number) {
  unit.currentHP = Math.max(0, unit.currentHP - damage)
}

type ImpactArt = { name: string; percent?: number; direct?: number; element?: BattleElement; ignites?: boolean }

const troopAdvantage = { cavalry: 'ranged', ranged: 'infantry', infantry: 'cavalry' } as const

const expeditionAdvantage = { cavalry: 'shield', shield: 'ranged', ranged: 'infantry', infantry: 'cavalry' } as const

function expeditionAdvantageDamage(damage: number, source: Unit, target: Unit) {
  return source.morale !== undefined && target.morale !== undefined && !source.afloat && !target.afloat
    && expeditionAdvantage[expeditionTroopFor(source.role)] === expeditionTroopFor(target.role)
    ? Math.floor(damage * 120 / 100) : damage
}

export function troopArtDamage(normalDamage: number, source: Unit, target: Unit, percent: number) {
  const sourceTroop = source.troopClass ?? troopClassFor(source.role, source.jo?.classId)
  const targetTroop = target.troopClass ?? troopClassFor(target.role, target.jo?.classId)
  const base = source.morale !== undefined ? normalDamage : sourceTroop && sourceTroop !== 'siege' && troopAdvantage[sourceTroop] === targetTroop
    ? Math.floor(normalDamage * 120 / 100) : normalDamage
  const forceBonus = Math.max(0, battleAttributes(source)[0] - battleAttributes(target)[0])
  return expeditionAdvantageDamage(Math.floor(base * percent * (100 + forceBonus) / 10000), source, target)
}

function resolveImpact(battle: Battle, source: Unit, recipient: Unit, kind: BattleHit['kind'], roll: () => number, art?: ImpactArt): BattleHit {
  const prediction = rawAttack(battle, source, recipient, kind, art?.percent, true)
  const blocked = art?.direct === undefined && roll() >= prediction.hit
  let damage = blocked ? 0 : art?.direct ?? prediction.damage
  if (recipient.seven) {
    damage = sevenHit(battle, source, recipient, damage, kind === 'counter', kind === 'counter' ? 'counter' : 'normal')
    if (kind==='attack' && source.seven) recoverSevenAttack(battle,source,damage)
  }
  else damageUnit(recipient, damage)
  const label = art?.name ?? (kind === 'counter' ? '반격' : kind === 'fire' ? '화계' : '공격')
  const outcome = blocked ? (kind === 'fire' ? '책략 실패' : '방어') : `${damage} 피해`
  note(battle, `${source.name} → ${recipient.name} · ${label} · ${outcome}${recipient.currentHP ? '' : ' · 격파'}`)
  return {
    attacker: source.id, target: recipient.id, kind, damage,
    ...(source.morale !== undefined && art && { technique: art.name }),
    remainingHP: recipient.currentHP, blocked,
    ...(art?.element && !blocked ? { element: art.element } : {}),
    ...(art?.ignites ? { burningTile: { x: recipient.x, y: recipient.y } } : {}),
  }
}

function recordImpacts(battle: Battle, source: Unit, aim: Point, [first, ...additionalImpacts]: BattleHit[]) {
  if (!first) return
  const facing = facingBetween(source, aim, battle.grid)
  source.facing = facing
  const impact = { ...first, facing }
  battle.events!.push(additionalImpacts.length ? { impact, additionalImpacts } : { impact })
}

function applyImpact(battle: Battle, source: Unit, target: Unit, kind: BattleImpact['kind'], roll: () => number, art?: ImpactArt) {
  withSevenKillRewards(battle, () => recordImpacts(battle, source, target, [resolveImpact(battle, source, target, kind, roll, art)]))
}

function strike(battle: Battle, attacker: Unit, target: Unit, fire: boolean, roll: () => number) {
  attacker.done = true
  if (fire) {
    attacker.currentMP -= TACTIC_ENERGY_COST
    applyImpact(battle, attacker, target, 'fire', roll, { name: '화계', element: 'fire' })
  } else {
    if (attacker.stats) attacker.stats.attacks++
    applyImpact(battle, attacker, target, 'attack', roll)
    if (attacker.seven) sevenAfterAttack(battle, attacker, target)
    if (canCounter(target, attacker, battle.grid)) applyImpact(battle, target, attacker, 'counter', roll)
  }
  if (!attacker.seven && attacker.morale !== undefined) attacker.morale = Math.min(100, attacker.morale + 12)
  updateResult(battle)
}

const basicTactics = (Object.keys(warArts) as WarArtId[]).filter((id) => 'tactic' in warArts[id] && id !== 'heal')

export function warArtsFor(unit: Unit) {
  if (unit.seven) return []
  const officer = officerById[unit.id]
  if (!officer || unit.side !== 'ally' || unit.guest) return []
  const troop = unit.troopClass ?? troopClassFor(unit.role, unit.jo?.classId)
  const ship = unit.loadout?.ship
  const siege = unit.loadout?.siege
  const naval = unit.afloat && ship ? (navalLessons[officer.name] ?? [])
    .filter(({ id }) => (ships[ship].arts as readonly WarArtId[]).includes(id)) : []
  const equipment = !unit.afloat && siege ? [{ id: siegeEquipment[siege].art, level: 1 as const }] : []
  const learned = officerWarArts(officer.name).filter(({ id }) => {
    const art = warArts[id]
    return !('troop' in art) || (!unit.afloat && art.troop === troop)
  })
  const basics = basicTactics.filter((id) => !learned.some((art) => art.id === id))
    .map((id) => ({ id, level: 1 as const }))
  return [...learned, ...basics, ...naval, ...equipment]
}

export function warArtCells(battle: Battle, unit: Unit, art: WarArtId) {
  const definition = warArts[art]
  if ('effect' in definition && definition.effect === 'self') return [{ x: unit.x, y: unit.y }]
  const ranged = ('troop' in definition && definition.troop === 'ranged') || art === 'mountedShot'
  return battle.map.flatMap((row, y) => Array.from(row, (_, x) => ({ x, y })).filter((point) => {
    if (!validCell(point, battle.map)) return false
    if ('platform' in definition) return deploymentReach(battle, unit, point, definition.range)
    if (battle.grid === 'hex') {
      const steps = gridDistance(unit, point, battle.grid)
      if (ranged) return hexRangedArtReach(unit, point, steps, art === 'longShot')
      return steps === 1 && (art !== 'charge' || !blocksCharge(battle, point, unit)) && strategyTerrain(battle, unit, point, art)
    }
    const dx = Math.abs(point.x - unit.x)
    const dy = Math.abs(point.y - unit.y)
    if (art === 'blaze') return dx + dy === 1 && strategyTerrain(battle, unit, point, art)
    return ranged ? rangedReach(dx, dy) || (art === 'longShot' && dx + dy === 3 && (!dx || !dy))
      : dx + dy > 0 && dx <= 1 && dy <= 1 && (art !== 'charge' || !blocksCharge(battle, point))
        && strategyTerrain(battle, unit, point, art)
  }))
}

function terrainName(battle: Pick<Battle, 'map' | 'terrainNames'>, point: Point) {
  const id = joTerrainId(battle.map, point)
  return id === undefined ? '' : battle.terrainNames?.[id] ?? ''
}

function blocksCharge(battle: Battle, point: Point, unit?: Unit) {
  if (battle.grid === 'hex' && movementCost(battle.map, point, unit) === null) return true
  return /성벽|성문|닫힌 관문|벽/.test(terrainName(battle, point)) || terrainAt(battle.map, point) === 'm'
}

function flammable(battle: Battle, point: Point) {
  return /숲|삼림|초원/.test(terrainName(battle, point)) || ['f', 'p', 'g'].includes(terrainAt(battle.map, point) ?? '')
}

function strategyTerrain(battle: Battle, caster: Point, target: Point, art: WarArtId) {
  const point = art === 'intercept' ? caster : target
  const name = terrainName(battle, point)
  const tile = terrainAt(battle.map, point)
  const mountain = name === '산지' || name === '돌산' || tile === 'M'
  if (art === 'rockfall') return mountain || tile === 'm'
  if (art === 'torrent') return /^(여울|습지|연못|소하|대하|도랑)$/.test(name) || ['r', 'j', 'e', 'l', 'w'].includes(tile ?? '')
  if (art === 'intercept') return mountain || name === '삼림' || tile === 'f' || tile === 'p'
  if (art === 'blaze') return name === '평지' || tile === '.' || flammable(battle, point)
  return true
}

function ignite(battle: Battle, point: Point, source: string) {
  battle.burning = [...(battle.burning ?? []).filter((tile) => key(tile) !== key(point)),
    { x: point.x, y: point.y, round: battle.round, source }]
}

export function warArtArea(battle: Battle, unit: Unit, art: WarArtId, target: Point) {
  if (art === 'blaze' && gridDistance(unit, target, battle.grid) !== 1) return []
  const dx = target.x - unit.x
  const dy = target.y - unit.y
  let points = [target]
  const fan = art === 'sweep' || art === 'rockfall' || art === 'torrent'
  if (art === 'barrage' || 'splash' in warArts[art]) {
    points = [target, ...neighbors(target, battle.grid)]
  } else if (battle.grid === 'hex') {
    const direction = hexDirection(unit, target)
    if (fan || art === 'charge') {
      if (direction < 0) return []
      if (fan) {
        points = [-1, 0, 1].map((offset) => hexStep(unit, direction + offset))
      } else {
        points = []
        for (let step = 1; step <= 3; step++) {
          const point = hexStep(unit, direction, step)
          if (!validCell(point, battle.map) || blocksCharge(battle, point, unit)) break
          points.push(point)
        }
      }
    }
  } else if (fan) {
    const ring = [[0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1]]
    const direction = ring.findIndex(([x, y]) => x === dx && y === dy)
    points = [-1, 0, 1].map((offset) => {
      const [x, y] = ring[(direction + offset + 8) % 8]
      return { x: unit.x + x, y: unit.y + y }
    })
  } else if (art === 'charge') {
    points = []
    for (let step = 1; step <= 3; step++) {
      const point = { x: unit.x + dx * step, y: unit.y + dy * step }
      if (!validCell(point, battle.map) || blocksCharge(battle, point)) break
      points.push(point)
    }
  }
  return points.filter((point) => validCell(point, battle.map) && strategyTerrain(battle, unit, point, art))
}

export function strategyPreviews(battle: Battle, unit: Unit, id: WarArtId, target: Unit) {
  const art = warArts[id]
  if (!('strategy' in art)) return []
  const learned = warArtEffect(unit, target, id)
  if (!learned?.level || !warArtCells(battle, unit, id).some((point) => key(point) === key(target))) return []
  const intelligence = battleAttributes(unit)[1]
  return warArtArea(battle, unit, id, target).flatMap((point) => {
    const foe = unitAt(battle, point)
    if (!foe || foe.side === unit.side) return []
    const difference = intelligence - battleAttributes(foe)[1]
    const base = 20 + (intelligence - 70) * 0.25
    const directDamage = Math.max(1, Math.floor(base * art.damage[learned.level - 1] * (100 + Math.min(40, Math.max(0, difference))) / 10000))
    const damage = expeditionAdvantageDamage(directDamage * TROOP_SCALE * (unit.morale === undefined ? 1 : 3), unit, foe)
    const confusion = id === 'intercept' && damage < foe.currentHP ? Math.min(75, Math.max(25, 50 + difference)) : undefined
    return [{ foe, damage, confusion }]
  })
}

export function troopArtPreviews(battle: Battle, unit: Unit, id: WarArtId, target: Unit) {
  const art = warArts[id]
  if (!('troop' in art)) return []
  const effect = warArtEffect(unit, target, id)
  if (!effect?.level || !warArtCells(battle, unit, id).some((point) => key(point) === key(target))) return []
  const percent = art.damage[effect.level - 1]
  return warArtArea(battle, unit, id, target).flatMap((point) => {
    const foe = unitAt(battle, point)
    if (!foe || foe.side === unit.side) return []
    const { damage } = forecastAttack(battle, unit, foe, 'attack', percent)
    return [{ foe, damage, hits: id === 'doubleStrike' && foe.currentHP > damage ? 2 : 1 }]
  })
}

export function warArtEffect(unit: Unit, target: Unit, id: WarArtId) {
  if (unit.confusedUntil !== undefined) return null
  const learned = warArtsFor(unit).find((art) => art.id === id)
  if (!learned || unit.done || unit.currentHP <= 0 || target.currentHP <= 0) return null
  const art = warArts[id]
  if (unit.currentMP < warArtEnergyCost(id)) return null
  const sameSide = target.side === unit.side
  if (!('effect' in art)) return sameSide ? null : { level: learned.level }
  if (art.effect === 'self' ? target.id !== unit.id
    : art.effect === 'enemy' ? sameSide : !sameSide || target.id === unit.id) return null
  if (art.effect === 'cleanse') {
    const status = controlStatus(target)
    return status ? { cleanse: status } : null
  }
  const amount = art.amount[learned.level - 1]
  if (art.effect === 'heal') {
    const hp = Math.min(target.hp - target.currentHP, Math.max(1, Math.floor(target.hp * amount / 100)))
    return hp > 0 ? { hp } : null
  }
  const energy = art.effect === 'enemy' ? -Math.min(amount, target.currentMP) : Math.min(amount, target.mp - target.currentMP)
  return energy ? { energy } : null
}

function deploymentReach(battle: Battle, unit: Unit, point: Point, range: number) {
  if (!validCell(point, battle.map) || key(unit) === key(point)) return false
  if (!battle.grid || battle.grid === 'square') {
    if (range === 1) return Math.max(Math.abs(point.x - unit.x), Math.abs(point.y - unit.y)) === 1
  }
  return gridDistance(unit, point, battle.grid) <= range
}

function structureAt(battle: Battle, point: Point): Unit | undefined {
  const name = terrainName(battle, point) || terrains[terrainAt(battle.map, point) ?? '.'].name
  if (!/^(관문|성문|성벽|성채|요새|병영|가옥|보물고)$/.test(name)) return
  const id = 'structure-' + key(point)
  const hp = structureStats.hp
  const currentHP = battle.structureHP?.[id] ?? hp
  if (currentHP <= 0) return
  return { ...point, id, name, role: 'lightInfantry', side: 'enemy', captain: false,
    hp, currentHP, mp: 0, currentMP: 0, attack: 0, defense: structureStats.defense, range: 0, move: 0, moved: false, done: true }
}

export function deploymentPreviews(battle: Battle, unit: Unit, id: WarArtId, point: Point) {
  if (!battle.deployments || !Object.hasOwn(deploymentArts, id) || unit.done || unit.currentHP <= 0
      || unit.confusedUntil !== undefined || unit.currentMP < warArtEnergyCost(id)) return []
  const art = deploymentArts[id as keyof typeof deploymentArts]
  const learned = warArtsFor(unit).find((entry) => entry.id === id)
  if (!learned || !deploymentReach(battle, unit, point, art.range)) return []
  const foes = art.target === 'structure' ? [structureAt(battle, point)]
    : warArtArea(battle, unit, id, point).map((cell) => unitAt(battle, cell))
  const valid = (foe: Unit | undefined): foe is Unit => !!foe && foe.side !== unit.side
  if (art.target === 'unit' && !valid(foes[0])) return []
  const attack = physicalStats(unit).attack + equippedBonus(unit, 'attack')
  const percent = art.damage[learned.level - 1] + ('troops' in art
    ? Math.min(art.troops.max, Math.floor(unit.currentHP / 100) * art.troops.perHundred) : 0)
  return foes.filter(valid).map((foe) => {
    const defense = art.target === 'structure' ? structureStats.defense : physicalStats(foe).defense + equippedBonus(foe, 'defense')
    const damage = expeditionAdvantageDamage(Math.floor(basicPhysicalDamage(attack, defense) * TROOP_SCALE * percent / 100), unit, foe)
    const pin = 'pin' in art ? Math.min(art.pin[2], Math.max(art.pin[1],
      art.pin[0] + battleAttributes(unit)[1] - battleAttributes(foe)[1])) : undefined
    return { foe, damage, pin }
  })
}

function applyControl(battle: Battle, target: Unit, status: 'pinnedUntil' | 'confusedUntil') {
  target[status] = battle.round + Number(battle.initiative ? target.done : target.side === 'ally')
  note(battle, target.name + ' · ' + controlStatus(target))
}

function shoveUnit(battle: Battle, unit: Unit, foe: Unit) {
  const point = battle.grid === 'hex' ? hexStep(unit, hexDirection(unit, foe), 2)
    : { x: 2 * foe.x - unit.x, y: 2 * foe.y - unit.y }
  if (validCell(point, battle.map) && !unitAt(battle, point) && travelCost(battle, foe, foe, point) !== null) {
    followPath(battle, foe, [point])
  }
}

function useDeploymentArt(battle: Battle, unit: Unit, id: WarArtId, point: Point, roll: () => number) {
  const targets = deploymentPreviews(battle, unit, id, point)
  if (!targets.length) return false
  const art = deploymentArts[id as keyof typeof deploymentArts]
  unit.done = true
  unit.currentMP -= warArtEnergyCost(id)
  const impacts = targets.map(({ foe, damage, pin }) => {
    const impact = resolveImpact(battle, unit, foe, 'attack', roll, {
      name: art.name, direct: damage, ...('element' in art && { element: art.element, ignites: true }),
    })
    if (art.target === 'structure') {
      battle.structureHP = { ...battle.structureHP, [foe.id]: foe.currentHP }
    }
    if ('burn' in art) ignite(battle, foe, unit.id)
    if (foe.currentHP > 0 && pin !== undefined && roll() < pin) {
      applyControl(battle, foe, 'pinnedUntil')
    }
    return impact
  })
  recordImpacts(battle, unit, point, impacts)
  if ('shove' in art && targets[0].foe.currentHP > 0) shoveUnit(battle, unit, targets[0].foe)
  updateResult(battle)
  return true
}

function useWarArt(battle: Battle, unit: Unit, target: Unit, id: WarArtId, roll: () => number) {
  const effect = warArtEffect(unit, target, id)
  if (!effect || !warArtCells(battle, unit, id).some((point) => key(point) === key(target))) return false
  const art = warArts[id]
  const strategy = strategyPreviews(battle, unit, id, target)
  unit.done = true
  const cost = warArtEnergyCost(id)
  unit.currentMP -= cost
  const element = 'element' in art ? art.element : undefined
  if ('strategy' in art) {
    const impacts = strategy.map(({ foe, damage, confusion }) => {
      const impact = resolveImpact(battle, unit, foe, 'fire', roll, {
        name: art.name, direct: damage, element, ignites: id === 'blaze',
      })
      if (id === 'blaze') ignite(battle, foe, unit.id)
      if (confusion !== undefined && roll() < confusion) {
        applyControl(battle, foe, 'confusedUntil')
      }
      return impact
    })
    recordImpacts(battle, unit, target, impacts)
    updateResult(battle)
    return true
  }
  if ('energy' in effect && effect.energy !== undefined) {
    // Rally restores its own cost in addition to the net gain shown in the forecast.
    target.currentMP += effect.energy + (target === unit ? cost : 0)
    note(battle, `${art.name} · ${target.name} 기력 ${effect.energy > 0 ? '+' : ''}${effect.energy}`)
    return true
  }
  if ('hp' in effect && effect.hp !== undefined) {
    target.currentHP += effect.hp
    note(battle, `${art.name} · ${target.name} 병력 +${effect.hp}`)
    return true
  }
  if ('cleanse' in effect && effect.cleanse) {
    delete target.pinnedUntil
    delete target.confusedUntil
    note(battle, `${art.name} · ${target.name} ${effect.cleanse} 해제`)
    return true
  }
  if (!('damage' in art) || !effect.level) return false
  const area = warArtArea(battle, unit, id, target)
  const targets = area.map((point) => unitAt(battle, point)).filter((foe): foe is Unit => !!foe && foe.side !== unit.side)
  const ignites = id === 'fireArrow' && flammable(battle, target)
  const damage = { name: art.name, percent: art.damage[effect.level - 1], element, ignites }
  recordImpacts(battle, unit, target, targets.map((foe) => resolveImpact(battle, unit, foe, 'attack', roll, damage)))
  for (const foe of targets) {
    if (id === 'doubleStrike' && foe.currentHP > 0) applyImpact(battle, unit, foe, 'attack', roll, damage)
    if (foe.currentHP <= 0) continue
    if (id === 'disrupt' || id === 'ambush') {
      const base = id === 'disrupt' ? 65 : 50
      const attribute = id === 'disrupt' ? 1 : 0
      const difference = battleAttributes(unit)[attribute] - battleAttributes(foe)[attribute]
      const chance = Math.min(id === 'disrupt' ? 85 : 75, Math.max(id === 'disrupt' ? 35 : 25, base + difference))
      if (roll() < chance) {
        applyControl(battle, foe, id === 'disrupt' ? 'pinnedUntil' : 'confusedUntil')
      }
    }
    if (id === 'shove') shoveUnit(battle, unit, foe)
  }
  if (ignites) {
    ignite(battle, target, unit.id)
  }
  if (id !== 'shove' && id !== 'mountedShot') {
    for (const foe of targets) {
      if (canCounter(foe, unit, battle.grid)) applyImpact(battle, foe, unit, 'counter', roll)
    }
  }
  updateResult(battle)
  return true
}

function followPath(battle: Battle, unit: Unit, path: Point[]) {
  const start = { x: unit.x, y: unit.y }
  const eventIndex = battle.events!.length
  if (unit.seven) {
    path = walkSeven(battle, unit, path)
    unit.seven.moved += path.length
  }
  const end = path.at(-1)
  if (!end) return
  unit.facing = facingBetween(path.at(-2) ?? start, end, battle.grid)
  unit.x = end.x
  unit.y = end.y
  if (battle.deployments) unit.afloat = isWater(battle, end)
  battle.events!.splice(eventIndex, 0, { move: { unit: unit.id, path: [start, ...path] } })
}

function automatedTurn(battle: Battle, units: Unit[], roll: () => number) {
  for (const unit of units) {
    if (unit.currentHP <= 0) continue
    const opponents = battle.units.filter((target) => target.side !== unit.side && target.currentHP > 0)
    unit.done = false
    if (unit.seven) {
      const choice = sevenAIPlan(battle, unit)
      if (choice?.path.length) {
        followPath(battle, unit, choice.path)
        unit.moved = true
        updateResult(battle)
        if (battle.result) return
        if (!unit.currentHP) continue
      }
      const action = choice?.path.length ? sevenAIPlan(battle, unit) : choice
      const target = opponents.find(t => t.id === action?.target)
      if (action?.id && action.aim) useSevenArt(battle, unit, action.id, action.aim, roll)
      else if (target && canAttack(unit, target, false, battle.grid)) strike(battle, unit, target, false, roll)
      updateResult(battle)
      if (battle.result) return
      continue
    }
    const move = movementLimit(unit)
    const limit = unit.moved || unit.behavior === 2 || (unit.pinnedUntil ?? 0) >= battle.round ? 0 : unit.behavior === 0 ? move : Infinity
    const positions = reachable(battle, unit, limit)
    let plan: { position: typeof positions[number]; target: Unit } | undefined
    for (const position of positions) {
      if (position.occupied) continue
      if (plan && plan.position.cost < position.cost) continue
      for (const target of opponents) {
        if (plan && plan.position.cost === position.cost && plan.target.currentHP <= target.currentHP) continue
        if (withinRange(battle.deployments ? { ...unit, afloat: isWater(battle, position) } : unit, target, false, battle.grid, position)) plan = { position, target }
      }
    }
    if (!plan) continue
    const path = movementPath(positions.filter(({ cost }) => cost > 0), plan.position)
    const reachableCells = new Set(positions.filter(({ cost }) => cost <= move).map(key))
    const steps = path.filter((point) => reachableCells.has(key(point)))
    while (steps.length && unitAt(battle, steps[steps.length - 1])) steps.pop()
    followPath(battle, unit, steps)
    if (canAttack(unit, plan.target, false, battle.grid)) strike(battle, unit, plan.target, false, roll)
    if (battle.result) return
  }
}

function expireStatus(units: Unit[], round: number) {
  for (const unit of units) {
    if ((unit.pinnedUntil ?? Infinity) <= round) delete unit.pinnedUntil
    if ((unit.confusedUntil ?? Infinity) <= round) delete unit.confusedUntil
  }
}

function burnUnit(battle: Battle, unit: Unit) {
  let damage = Math.max(1, Math.floor(unit.hp / 20))
  if (unit.seven) {
    if (hasTrait(unit.name, unit.seven, 'fireproof')) damage = Math.floor(damage * .75)
    const source = battle.units.find(u => u.id === battle.burning?.find(p => key(p) === key(unit))?.source)
    if (source?.seven && !(source.seven.ranked && baseSkills(source.name).traitId) && sevenOfficers[source.name].trait.rule === 'fire') damage = Math.floor(damage * 1.15)
    sevenHit(battle, source, unit, damage, true, 'fire')
  } else damageUnit(unit, damage)
  note(battle, `${unit.name} · 화재로 ${damage} 피해`)
}

function applyBurning(battle: Battle, side: Unit['side']) {
  for (const tile of battle.burning ?? []) {
    const unit = unitAt(battle, tile)
    if (unit?.side !== side) continue
    burnUnit(battle, unit)
  }
  updateResult(battle)
}

function enemyTurn(battle: Battle, roll: () => number) {
  const guests = battle.units.filter((unit) => unit.guest && unit.currentHP > 0)
  automatedTurn(battle, guests, roll)
  if (battle.result) return
  note(battle, `${battle.round}턴 · 적군 행동`)
  if (guests.length) battle.events!.push({ turn: 'enemy' })
  const enemies = battle.units.filter((unit) => unit.side === 'enemy')
  expireStatus(battle.units.filter((unit) => unit.side === 'ally'), battle.round)
  applyBurning(battle, 'enemy')
  if (battle.result) return
  automatedTurn(battle, enemies, roll)
  if (battle.result) return
  expireStatus(enemies, battle.round)
  nextDay(battle)
  note(battle, `${battle.round}턴 · 아군 행동`)
  applyBurning(battle, 'ally')
}

function nextDay(battle: Battle) {
  battle.round++
  if (battle.flooded) battle.flooded = battle.flooded.filter(tile => battle.round < tile.round + 2)
  if (battle.burning) battle.burning = battle.burning.filter((tile) => battle.round < tile.round + 2)
  for (const unit of battle.units) {
    unit.moved = false
    unit.done = false
    if (unit.seven) unit.seven.moved = 0
    if (!unit.seven && unit.morale !== undefined) unit.morale = Math.min(100, unit.morale + 8)
  }
  if (battle.reinforcements?.length) {
    const available = battle.reinforcements.filter((unit) => validCell(unit, battle.map) && !unitAt(battle, unit))
    battle.units.push(...available.map((unit) => ({ ...unit, mp: MAX_ENERGY, currentMP: MAX_ENERGY })))
    battle.reinforcements = battle.reinforcements.filter((unit) => !available.includes(unit))
    if (available.length) note(battle, `우군 증원 · ${available.map(({ name }) => name).join('·')}`)
  }
}

function initiativeOrder(battle: Battle) {
  return battle.units.filter(({ currentHP, done }) => currentHP > 0 && !done).map((unit) => {
    const leadership = battleAttributes(unit)[2]
    const troop = unit.troopClass ?? troopClassFor(unit.role, unit.jo?.classId)
    const bonus = unit.seven ? sevenClasses[sevenOfficers[unit.name].troop].initiative + (hasTrait(unit.name, unit.seven, 'haste') ? 8 : 0)
      : troop === 'cavalry' ? 20 : troop === 'infantry' ? 10 : 0
    return { id: unit.id, leadership, score: leadership + bonus }
  }).sort((a, b) => b.score - a.score || b.leadership - a.leadership).map(({ id }) => id)
}

export function initiativeQueue(battle: Battle) {
  return battle.initiative?.order.slice(battle.initiative.index).flatMap((id) => {
    const unit = battle.units.find((unit) => unit.id === id && unit.currentHP > 0)
    return unit ? [unit] : []
  }) ?? []
}

function beginInitiativeTurn(battle: Battle) {
  const queue = battle.initiative!
  while (!battle.result) {
    if (queue.index >= queue.order.length) {
      expireStatus(battle.units, battle.round)
      nextDay(battle)
      note(battle, `${battle.round}일째 · 부대 행동 시작`)
      queue.order = initiativeOrder(battle)
      queue.index = 0
      delete queue.skipAlliedFire
    }
    const unit = battle.units.find(({ id, currentHP }) => id === queue.order[queue.index] && currentHP > 0)
    if (unit?.seven) beginSevenTurn(battle, unit)
    if (unit && unit.currentHP <= 0) {
      updateResult(battle)
      if (battle.result) return
    }
    if (unit && unit.currentHP > 0 && (!queue.skipAlliedFire || unit.side === 'enemy') && battle.burning?.some((tile) => key(tile) === key(unit))) {
      burnUnit(battle, unit)
      updateResult(battle)
    }
    if (unit && unit.currentHP > 0) {
      if (!unit.seven || !sevenEffect(unit, 'confusion') || battle.result) return
      note(battle, `${unit.name} · 혼란으로 행동 불가`)
      unit.done = true
      finishSevenTurn(battle, unit)
      expireStatus([unit], battle.round)
    }
    queue.index++
  }
}

export function startInitiativeBattle(battle: Battle) {
  battle.initiative = { order: initiativeOrder(battle), index: 0 }
  battle.log = [`${battle.round}일째 · 부대 행동 시작`]
  updateResult(battle)
  beginInitiativeTurn(battle)
  return battle
}

export function resumeInitiativeBattle(battle: Battle) {
  if (battle.result) return
  if (battle.initiative) {
    // Older saves can still point at a unit killed by a trap during movement.
    const { order, index } = battle.initiative
    const active = battle.units.find(unit => unit.id === order[index])
    if (active && active.currentHP <= 0) {
      delete battle.pendingMove
      updateResult(battle)
      beginInitiativeTurn(battle)
    }
    return
  }
  const order = initiativeOrder(battle)
  const pending = battle.pendingMove?.unit
  if (pending && order.includes(pending)) {
    order.splice(order.indexOf(pending), 1)
    order.unshift(pending)
  } else delete battle.pendingMove
  // Legacy turn saves have already resolved allied fire for the current day.
  battle.initiative = { order, index: 0, skipAlliedFire: true }
  note(battle, `${battle.round}일째 · 부대별 행동으로 전환`)
  updateResult(battle)
  beginInitiativeTurn(battle)
}

function finishInitiativeTurn(battle: Battle, unit: Unit, waited = false) {
  if (unit.seven) finishSevenTurn(battle, unit, waited)
  if (!battle.initiative || battle.result) return
  expireStatus([unit], battle.round)
  battle.initiative.index++
  beginInitiativeTurn(battle)
}

export function playBattle(previous: Battle, stock: Record<ItemId, number>, action: BattleAction, seed = 1) {
  let randomState = seed >>> 0
  const roll = () => {
    randomState = (Math.imul(randomState, 1664525) + 1013904223) >>> 0
    return randomState / 4294967296 * 100
  }
  const unchanged = { battle: previous, inventory: stock }
  if (previous.result) return unchanged
  const initiative = previous.initiative
  if (initiative && (action.type === 'end' || action.unit !== initiative.order[initiative.index])) return unchanged
  const pending = previous.pendingMove
  if (pending && (action.type === 'end' || action.unit !== pending.unit)) return unchanged
  const battle: Battle = { ...previous, units: previous.units.map((unit) => ({ ...unit, ...(unit.stats && { stats: { ...unit.stats, arts: {...unit.stats.arts}, traits: {...unit.stats.traits} } }), ...(unit.seven && { seven: {
    ...unit.seven, loadout: { traits: [...unit.seven.loadout.traits], arts: [...unit.seven.loadout.arts] },
    cooldowns: { ...unit.seven.cooldowns }, effects: unit.seven.effects.map(effect => ({ ...effect })), daily: { ...unit.seven.daily },
    statusImmuneUntil: unit.seven.statusImmuneUntil && { ...unit.seven.statusImmuneUntil },
  } }) })), events: [] }
  if (initiative) battle.initiative = { ...initiative }
  let inventory = stock
  if (action.type === 'end') {
    enemyTurn(battle, roll)
    return { battle, inventory }
  }
  const unit = battle.units.find(({ id }) => id === action.unit)
  if (!unit || unit.done || unit.currentHP <= 0) return unchanged
  if (unit.seven && ['fire', 'warArt', 'extinguish', 'item'].includes(action.type)) return unchanged
  const player = unit.side === 'ally' && !unit.guest
  if (action.type === 'initiative-ai' || action.type === 'ally-ai') {
    if (action.day !== battle.round) return unchanged
    if (action.type === 'ally-ai' ? !player : !initiative || player || pending) return unchanged
    automatedTurn(battle, [unit], roll)
    const waited = !unit.done && unit.currentHP > 0
    unit.done = true
    delete battle.pendingMove
    finishInitiativeTurn(battle, unit, waited)
    return { battle, inventory }
  }
  if (!player) return unchanged
  switch (action.type) {
    case 'move': {
      if (unit.moved) return unchanged
      const path = movementPath(movesFor(battle, unit, true), action.to)
      if (!path.length && gridDistance(unit, action.to, battle.grid) !== 0) return unchanged
      battle.pendingMove = { unit: unit.id, origin: { x: unit.x, y: unit.y }, facing: unit.facing, ...(unit.seven?.previousCell && {previousCell:unit.seven.previousCell}) }
      followPath(battle, unit, path)
      unit.moved = true
      if (unit.seven) {
        if (unit.currentHP <= 0) unit.done = true
        updateResult(battle)
      }
      break
    }
    case 'cancel-move':
      if (!pending) return unchanged
      Object.assign(unit, pending.origin)
      if (battle.deployments) unit.afloat = isWater(battle, pending.origin)
      if (pending.facing) unit.facing = pending.facing
      else delete unit.facing
      unit.moved = false
      if (unit.seven) {
        unit.seven.moved = 0
        if (pending.previousCell) unit.seven.previousCell = pending.previousCell
        else delete unit.seven.previousCell
      }
      delete battle.pendingMove
      break
    case 'attack':
    case 'fire': {
      const target = battle.units.find(({ id }) => id === action.target)
      if (!target || !canAttack(unit, target, action.type === 'fire', battle.grid)) return unchanged
      strike(battle, unit, target, action.type === 'fire', roll)
      break
    }
    case 'sevenArt': {
      if (!unit.seven || !useSevenArt(battle, unit, action.art, action.target, roll)) return unchanged
      updateResult(battle)
      break
    }
    case 'warArt': {
      if (typeof action.target !== 'string') {
        if (!useDeploymentArt(battle, unit, action.art, action.target, roll)) return unchanged
        break
      }
      const target = battle.units.find(({ id }) => id === action.target)
      if (target && 'platform' in warArts[action.art]) {
        if (!useDeploymentArt(battle, unit, action.art, target, roll)) return unchanged
        break
      }
      if (!target || !useWarArt(battle, unit, target, action.art, roll)) return unchanged
      break
    }
    case 'extinguish': {
      const target = key(action.target)
      if (!extinguishCells(battle, unit).some((tile) => key(tile) === target)) return unchanged
      unit.currentMP -= TACTIC_ENERGY_COST
      unit.done = true
      const success = roll() < extinguishChance(unit)
      if (success) {
        battle.burning = battle.burning?.filter((tile) => key(tile) !== target)
        if (joTerrainId(battle.map, action.target) === JO_FIRE_TERRAIN && !battle.extinguishedTerrain?.includes(target)) {
          battle.extinguishedTerrain = [...(battle.extinguishedTerrain ?? []), target]
        }
      }
      note(battle, `${unit.name} · 소화 ${success ? '성공' : '실패'}`)
      break
    }
    case 'item': {
      if (!stock[action.item]) return unchanged
      const healHP = action.item === 'salve'
      const current = healHP ? 'currentHP' : 'currentMP'
      const max = healHP ? unit.hp : unit.mp
      const amount = Math.min(max - unit[current], healHP ? SALVE_HEAL : 8)
      if (!amount) return unchanged
      unit[current] += amount
      unit.done = true
      inventory = { ...stock, [action.item]: stock[action.item] - 1 }
      note(battle, `${unit.name} · ${healHP ? '병력' : '기력'} ${amount} 회복`)
      break
    }
    case 'wait':
      unit.done = true
      break
  }
  if (unit.done) {
    delete battle.pendingMove
    finishInitiativeTurn(battle, unit, action.type === 'wait')
  }
  return { battle, inventory }
}

