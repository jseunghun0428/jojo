import { countUse, freshStats, trigger, type DamageType } from './seven-stats.ts'
import type { Battle, Unit } from './combat.ts'
import { canAttack, canCounter, battleAttributes, facingBetween, movementCost, movementLimit, movementPath, reachable, unitAt } from './combat.ts'
import { gridDistance, hexDirection, hexStep, neighbors, validCell } from './grid.ts'
import type { Point } from './data.ts'
import { SEVEN_EFFECT_TURNS, baseSkills, hasTrait, BASE_MORALE, moraleBand, makeSevenState, passiveRules, sevenArtCategory, sevenArts, sevenClasses, sevenOfficers, sevenRoleFor } from './seven-abilities.ts'
import type { SevenArt, SevenEffectKind, SevenLoadout } from './seven-abilities.ts'

const researchFor = (battle: Battle, unit: Unit) => unit.side === 'ally' ? battle.research : battle.enemyResearch
const distance = (battle: Battle, a: Point, b: Point) => gridDistance(a, b, battle.grid)
const adjacent = (battle: Battle, unit: Unit, same = true) => battle.units.filter(u => u !== unit && u.currentHP > 0 && (u.side === unit.side) === same && distance(battle, unit, u) === 1)
const rule = (unit: Unit) => unit.seven && !(unit.seven.ranked && baseSkills(unit.name).traitId) ? sevenOfficers[unit.name]?.trait.rule : undefined
const has = (unit: Unit, id: string) => !!unit.seven && hasTrait(unit.name, unit.seven, id)
const tile = (battle: Battle, point: Point) => battle.map[point.y]?.[point.x] ?? ''
const forest = (battle: Battle, point: Point) => ['f', 'p', 'M'].includes(tile(battle, point))
const flooded = (battle: Battle, point: Point) => battle.flooded?.some(p => p.x === point.x && p.y === point.y)
const water = (battle: Battle, point: Point) => flooded(battle, point) || ['w', 'r', 'j', 'b', 'e', 'l'].includes(tile(battle, point)) || neighbors(point, battle.grid).some(p => ['w', 'r'].includes(tile(battle,p)))
const fortified = (battle: Battle, point: Point) => ['G', 'W', 'B'].includes(tile(battle,point))
const burning = (battle: Battle, point: Point) => battle.burning?.some(p => p.x === point.x && p.y === point.y) ?? false
const debuffed = (unit: Unit) => unit.seven?.effects.some(e => isHarmfulEffect(e.kind,e.value)) ?? false
const isHarmfulEffect = (kind: SevenEffectKind, value: number) => value < 0 || ['pin','confusion','noCounter','mark','link','silence','burn'].includes(kind)
const isControl = (kind: SevenEffectKind): kind is 'pin' | 'confusion' | 'silence' => ['pin','confusion','silence'].includes(kind)
function controlBlocked(unit: Unit, kind: 'pin' | 'confusion' | 'silence') {
  const state=unit.seven
  return !state || !!sevenEffect(unit,kind) || (state.statusImmuneUntil?.[kind] ?? -1)>=state.turn
    || kind==='pin' && (state.pinImmuneUntil>=state.turn || !!sevenEffect(unit,'immune'))
}
function grantControlImmunity(unit: Unit, kind: 'pin' | 'confusion' | 'silence') {
  const state=unit.seven!
  state.statusImmuneUntil={...state.statusImmuneUntil,[kind]:state.turn+1}
  if(kind==='pin') state.pinImmuneUntil=state.turn+1
}
const buffed = (unit: Unit) => unit.seven?.effects.some(e => ['defense','guard'].includes(e.kind) && e.value > 0) ?? false
const log = (battle: Battle, message: string) => { battle.log = [...battle.log.slice(-19), message] }
const alive = (battle: Battle, side: Unit['side']) => battle.units.filter(u => u.side === side && u.currentHP > 0)
const commander = (battle: Battle, unit: Unit) => unit.side === 'ally' ? unit.captain
  : battle.objectives?.includes(unit.name) ?? battle.units.find(u => u.side === 'enemy')?.id === unit.id
export const sevenTroop = (unit: Unit) => sevenOfficers[unit.name].troop
const troopAdvantage = { cavalry: 'shield', shield: 'crossbow', crossbow: 'spear', spear: 'cavalry' } as const
export const hasTroopAdvantage = (source: Unit, target: Unit) => troopAdvantage[sevenTroop(source)] === sevenTroop(target)
export function sevenEffect(unit: Unit, kind: SevenEffectKind) {
  const values = unit.seven?.effects.filter(e => e.kind === kind).map(e => e.value) ?? []
  // Keep the penalty tied to confusion and use the strongest defense reduction.
  if (kind === 'defense' && unit.seven?.effects.some(e => e.kind === 'confusion')) values.push(-10)
  return Math.max(0,...values) + Math.min(0,...values)
}
export function prepareSevenUnit(unit: Unit, loadout?: SevenLoadout) {
  if (!sevenOfficers[unit.name]) throw new Error(`칠령전기 능력 미등록: ${unit.name}`)
  unit.stats ??= freshStats()
  unit.seven = makeSevenState(unit.name, loadout)
  unit.role = sevenRoleFor(unit.name)
  const kind = sevenTroop(unit), stats = sevenClasses[kind]
  unit.troopClass = kind === 'cavalry' ? 'cavalry' : kind === 'crossbow' ? 'ranged' : 'infantry'
  unit.move = stats.move; unit.range = stats.range; unit.mp = unit.currentMP = 0
  delete unit.pinnedUntil; delete unit.confusedUntil
  unit.sevenOrigin = { x: unit.x, y: unit.y }
}
export function sevenPhysicalStats(unit: Unit, battle?: Battle) {
  const stats = sevenClasses[sevenTroop(unit)]
  const command = Math.floor(unit.currentHP * battleAttributes(unit)[2] / 20000)
  return {
    attack: Math.max(1,Math.floor((command + stats.attack + (unit.fieldAttack ?? 0)) * (100 + sevenEffect(unit,'attack')) / 100 * (battle && flooded(battle,unit) ? 0.85 : 1))),
    defense: Math.max(0,Math.floor((command + stats.defense + (unit.fieldDefense ?? 0)) * (100 + sevenEffect(unit,'defense')) / 100)),
  }
}
export function sevenMovement(unit: Unit) {
  if (sevenEffect(unit,'pin') || sevenEffect(unit,'confusion')) return 0
  return Math.max(1,sevenClasses[sevenTroop(unit)].move + sevenEffect(unit,'move'))
}
export function sevenTravelCost(map: readonly string[], point: Point, unit: Unit): number | null {
  const base = movementCost(map,point)
  if (base === null) return null
  return ['f','p','M'].includes(map[point.y]?.[point.x]) && (has(unit,'trail') || rule(unit)==='terrain') ? Math.max(1,base-1) : base
}

type DamageContext = { record?: boolean; power?: number; school?: 'physical' | 'strategy'; counter?: boolean; fire?: boolean; artId?: string; targets?: number; pierce?: number }
function condition(battle: Battle, source: Unit, target: Unit, name: string | undefined, context: DamageContext) {
  const r = source.currentHP / source.hp, t = target.currentHP / target.hp
  if (name && ['movingShot','stillShot','farShot','mountain','unacted','targetWater'].includes(name) && context.school==='strategy') return false
  switch(name) {
    case undefined: return true
    case 'morale': return (source.morale ?? 0) > (target.morale ?? 0)
    case 'still': return !source.seven?.moved
    case 'waterGate': return water(battle,source) || tile(battle,source)==='G'
    case 'wounded': return r<=.5
    case 'healthyTargetPhysical': return t>=.5 && context.school!=='strategy'
    case 'hurt': return !!source.seven?.hurt
    case 'isolatedTarget': return adjacent(battle,target).length===0
    case 'buffedTarget': return buffed(target)
    case 'woundedAlly': return adjacent(battle,source).some(u=>u.currentHP<=u.hp/2)
    case 'firstOrWater': return !source.seven?.lastTarget || water(battle,source)
    case 'force': return context.school!=='strategy' && battleAttributes(source)[0]>battleAttributes(target)[0]
    case 'firstDay': return !battle.units.some(u=>u.side===source.side && u.seven?.daily.attack===battle.round)
    case 'alone': return adjacent(battle,source).length===0
    case 'movingShot': return (source.seven?.moved ?? 0)>=2 && sevenTroop(source)==='crossbow'
    case 'stillShot': return !source.seven?.moved && sevenTroop(source)==='crossbow'
    case 'farShot': return distance(battle,source,target)>=2
    case 'repeat': return source.seven?.lastTarget===target.id
    case 'close': return distance(battle,source,target)===1
    case 'terrain': return forest(battle,source) || rule(source)==='ambush' && tile(battle,source)==='G'
    case 'campEnemy': return neighbors(target,battle.grid).some(p=>tile(battle,p)==='B')
    case 'competing': return battle.units.some(u=>u.side===source.side && u.seven?.daily.kill===battle.round)
    case 'cautious': return adjacent(battle,source).length>=2 && context.school==='strategy'
    case 'debuffedStrategy': return debuffed(target) && context.school==='strategy'
    case 'burning': return burning(battle,target) || neighbors(target,battle.grid).some(p=>burning(battle,p))
    case 'first': return !source.seven?.lastTarget
    case 'healthy': return r>=.5
    case 'mountain': return ['m','M'].includes(tile(battle,source))
    case 'moreTroops': return source.currentHP>target.currentHP
    case 'fireTarget': return burning(battle,target)
    case 'camp': return tile(battle,source)==='B'
    case 'debuffed': return debuffed(target)
    case 'grouped': return adjacent(battle,source).length>=2
    case 'full': return source.currentHP===source.hp
    case 'woundedTarget': return t<=.5
    case 'gate': return ['G','W'].includes(tile(battle,source))
    case 'damagedTarget': return t<1 && context.school!=='strategy'
    case 'captain': return adjacent(battle,source).some(u=>commander(battle,u))
    case 'nearGate': return neighbors(source,battle.grid).some(p=>tile(battle,p)==='G')
    case 'outnumbered': return alive(battle,source.side).length<alive(battle,target.side).length && context.school==='strategy'
    case 'allyCounter': return !!context.counter && adjacent(battle,source).length>0
    case 'campRange': return tile(battle,source)==='B' && distance(battle,source,target)>1
    case 'healthyCounter': return r>=.5 && !!context.counter
    case 'paired': return adjacent(battle,target,false).some(u=>u.id!==source.id)
    case 'unacted': return !target.done
    case 'ally': return adjacent(battle,source).length>0
    case 'targetWater': return water(battle,target)
    case 'formation': return adjacent(battle,source).some(u=>['shield','spear'].includes(sevenTroop(u)))
    case 'home': return !!source.sevenOrigin && distance(battle,source,source.sevenOrigin)<=1
    case 'fortified': return !source.seven?.moved && (context.school==='strategy' || distance(battle,source,target)>1)
    case 'slowed': return sevenEffect(target,'move')<0 || sevenEffect(target,'pin')>0
    case 'bigger': return source.currentHP<target.currentHP
    case 'loneGuard': return !!source.seven?.lastTarget && adjacent(battle,source).length===0
    default: return false
  }
}
function aura(units:Unit[], applies:(u:Unit)=>boolean, record?:boolean, sub?:string) {
  const owner=units.find(applies)
  if(owner && record) trigger(owner,sub)
  return !!owner
}
function outgoing(battle: Battle, source: Unit, target: Unit, context: DamageContext) {
  const passive = passiveRules[rule(source) ?? ''], state=source.seven!
  let bonus = passive?.attack && condition(battle,source,target,passive.condition,context) ? passive.attack : 0
  if(context.record && bonus) trigger(source)
  if(has(source,'assault') && context.school!=='strategy') { bonus+=10; if(context.record) trigger(source,'assault') }
  if(has(source,'strategist') && context.school==='strategy') { bonus+=10; if(context.record) trigger(source,'strategist') }
  const bonuses: [string,boolean,number][] = [
    ['advance',context.school!=='strategy' && !context.counter && state.moved>=2,15],
    ['marksman',context.school!=='strategy' && distance(battle,source,target)>=2,15],
    ['counterStrike',!!context.counter,20],
    ['tactician',context.school==='strategy' && debuffed(target),15],
    ['chainStrategy',context.school==='strategy' && (context.targets ?? 1)>=2,10],
    ['fireMastery',context.school==='strategy' && context.artId==='fire',15],
    ['fireFollowup',sevenEffect(target,'burn')>0,15],
    ['waterMastery',context.school==='strategy' && context.artId==='water',15],
    ['rockMastery',context.school==='strategy' && context.artId==='rock',15],
    ['loneWolf',adjacent(battle,source).length===0,15],
  ]
  for(const [id,applies,value] of bonuses) if(applies && has(source,id)) {
    bonus+=value
    if(context.record) trigger(source,id)
  }
  if(has(source,'pursuit') && target.currentHP<=target.hp/2) { bonus+=15; if(context.record) trigger(source,'pursuit') }
  if(has(source,'cooperate') && context.school!=='strategy' && condition(battle,source,target,'paired',context)) { bonus+=15; if(context.record) trigger(source,'cooperate') }
  if(rule(source)==='surrounded' && adjacent(battle,source,false).length) { bonus+=Math.min(15,adjacent(battle,source,false).length*5); if(context.record) trigger(source) }
  if(rule(source)==='momentum' && state.moved && context.school!=='strategy') { bonus+=Math.min(16,state.moved*4); if(context.record) trigger(source) }
  if(rule(source)==='hybrid' && !context.counter && state.lastSchool && state.lastSchool!==(context.school ?? 'physical')) { bonus+=15; if(context.record) trigger(source) }
  if(rule(source)==='patience' && state.charged && !context.counter) { bonus+=20; if(context.record) trigger(source) }
  if(rule(source)==='varied' && context.artId && state.lastArt && state.lastArt!==context.artId) { bonus+=10; if(context.record) trigger(source) }
  if(rule(source)==='fire' && context.fire) { bonus+=15; if(context.record) trigger(source) }
  if(rule(source)==='multi' && (context.targets ?? 1)>1) { bonus+=10; if(context.record) trigger(source) }
  const around=[source,...adjacent(battle,source)]
  if(context.school!=='strategy' && aura(around,u=>rule(u)==='attackAura',context.record)) bonus+=8
  if(aura(around,u=>rule(u)==='tyranny' && u!==source,context.record)) bonus+=10
  if(context.school!=='strategy' && sevenTroop(source)==='crossbow' && aura(around,u=>rule(u)==='waterShot' && water(battle,u),context.record)) bonus+=10
  if(sevenTroop(source)==='cavalry' && state.moved && aura(around,u=>u!==source && rule(u)==='cavalryAura',context.record)) bonus+=10
  const mark=target.seven?.effects.filter(e=>e.kind==='mark' && e.source!==source.id && battle.units.some(u=>u.id===e.source && u.side===source.side)).reduce((best,e)=>Math.max(best,e.value),0) ?? 0
  bonus+=mark
  return Math.min(60,bonus)
}
function mitigation(battle: Battle, target: Unit, source: Unit, context: DamageContext) {
  const passive=passiveRules[rule(target) ?? ''], values:number[]=[]
  if(passive?.guard && condition(battle,target,source,passive.condition,context)) { values.push(passive.guard); if(context.record) trigger(target) }
  if(has(target,'iron') && context.school!=='strategy') { values.push(10); if(context.record) trigger(target,'iron') }
  if(has(target,'insight') && context.school==='strategy') { values.push(10); if(context.record) trigger(target,'insight') }
  if(has(target,'grit') && target.currentHP<=target.hp*.3) { values.push(15); if(context.record) trigger(target,'grit') }
  if(has(target,'fireproof') && context.fire) { values.push(25); if(context.record) trigger(target,'fireproof') }
  if(rule(target)==='brave' && adjacent(battle,target,false).length>=2) { values.push(15); if(context.record) trigger(target) }
  if(rule(target)==='firstGuard' && target.seven?.daily.hurt!==battle.round) { values.push(20); if(context.record) trigger(target) }
  if(has(target,'formationGuard') && context.school!=='strategy' && adjacent(battle,target).some(u=>['shield','spear'].includes(sevenTroop(u)))) {
    values.push(10); if(context.record) trigger(target,'formationGuard')
  }
  if(has(target,'vigilance') && target.seven?.daily.directHurt!==battle.round && context.artId!=='trap') {
    values.push(15); if(context.record) trigger(target,'vigilance')
  }
  values.push(sevenEffect(target,'guard'))
  const friends=adjacent(battle,target)
  if(aura(friends,u=>has(u,'aide'),context.record,'aide')) values.push(5)
  if(target.currentHP<=target.hp/2 && aura(friends,u=>rule(u)==='benevolent',context.record)) values.push(10)
  if(aura([target,...friends],u=>rule(u)==='fort' && fortified(battle,u),context.record)) values.push(10)
  if(sevenTroop(target)==='crossbow' && aura(friends,u=>rule(u)==='rangedGuardAura',context.record)) values.push(10)
  if(buffed(target) && aura(friends,u=>rule(u)==='defenseAura',context.record)) values.push(5)
  let multiplier=values.reduce((n,value)=>n*(1-value/100),1)
  if(aura(friends,u=>rule(u)==='tyranny',context.record)) multiplier*=1.05
  const research = researchFor(battle, target)
  const reduction = 3 * ((research?.[`${sevenTroop(target)}Defense`] ?? 0) + (research?.armyDefense ?? 0))
  return Math.max(.35, Math.max(.65,multiplier) * (1 - reduction / 100) * (target.seven?.ranked ? 1 : 1 + moraleBand(target.morale).taken / 100))
}
// Only new late, non-boss expedition battles opt in. Keep the opening unchanged.
export const lateBattleStart = 8
export const lateBattleFactors = [1.7, 2.4, 3.1, 3.5] as const
export function lateBattleMultiplier(battle: Battle) {
  if (!battle.lateBattle || battle.objectives?.length || battle.round < lateBattleStart) return 1
  return lateBattleFactors[Math.min(battle.round - lateBattleStart, lateBattleFactors.length - 1)]
}

// Attribute 70 is the neutral value for support effects.
function supportMultiplier(value: number) {
  return 1 + (value - 70) * .01
}

function moraleArtAmount(source: Unit, amount: number, school?: DamageContext['school']) {
  const attributes = battleAttributes(source)
  return Math.round(amount * supportMultiplier(amount > 0 ? attributes[2] : attributes[school === 'strategy' ? 1 : 0])) + (amount>0 && has(source,'rally') ? 5 : 0)
}

export function sevenDamage(battle: Battle, source: Unit, target: Unit, context: DamageContext={}) {
  const stats=sevenPhysicalStats(source,battle), defense=sevenPhysicalStats(target).defense
  const research = researchFor(battle, source)
  const troop = sevenTroop(source)
  const bonus = 5 * ((research?.[`${troop}Attack`] ?? 0) + (research?.armyAttack ?? 0))
  const pierce = Math.min(25,(context.pierce ?? 0)+(has(source,'armorPierce') || rule(source)==='pierce' ? 10 : 0))
  const sourceAttributes = battleAttributes(source), targetAttributes = battleAttributes(target)
  const physicalArt = !!context.artId && !context.counter
  const forceDifference = sourceAttributes[0] - targetAttributes[0]
  let base=context.school==='strategy'
    ? Math.max(8,25+(sourceAttributes[1]-targetAttributes[1])*.25)
    : Math.max(1,25+Math.trunc((stats.attack-Math.floor(defense*(1-pierce/100)))/2)+forceDifference*(physicalArt ? .25 : .125))
  if(context.counter) base=Math.max(1,Math.floor(base*.75))
  const counterBonus=context.counter ? sevenEffect(source,'counter') : 0
  return Math.max(1,Math.floor(base*12*lateBattleMultiplier(battle)*(source.seven?.ranked ? 1 : 1+moraleBand(source.morale).dealt/100)*(context.power ?? 100)/100*(hasTroopAdvantage(source,target) ? 1.2 : 1)
    *(1+(outgoing(battle,source,target,context)+counterBonus)/100)*(1+Math.min(100,bonus)/100)*mitigation(battle,target,source,context)
    *(context.school==='strategy' ? 1+Math.max(0,sevenEffect(source,'strategyDamage'))/100 : 1)))
}
export function sevenMorale(battle: Battle, target: Unit, amount: number) {
  if(target.seven?.ranked) return
  if(amount>0 && aura(adjacent(battle,target),u=>rule(u)==='moraleAura',true)) amount=Math.ceil(amount*1.2)
  if (amount < 0) {
    if (has(target,'order')) { trigger(target,'order'); amount *= .5 }
    if (aura(adjacent(battle,target),u=>rule(u)==='moraleGuard',true)) amount *= .7
    amount = Math.ceil(amount)
  }
  target.morale=Math.max(0,Math.min(100,(target.morale ?? 50)+amount))
}
function effectBonus(battle: Battle, source: Unit, target: Unit, value: number, id: string) {
  let bonus=rule(source)==='varied' && source.seven?.lastArt && source.seven.lastArt!==id ? .1 : 0
  if(value>0 && rule(source)==='support') { trigger(source); bonus+=.2 }
  if(value>0 && rule(source)==='rearSupport' && !adjacent(battle,source,false).length) { trigger(source); bonus+=.15 }
  if(value>0 && rule(source)==='army') { trigger(source); bonus+=Math.min(.15,alive(battle,source.side).length*.03) }
  if(value<0) {
    if(rule(source)==='debuff') { trigger(source); bonus+=.2 }
    if(rule(source)==='cruel' && target.currentHP<=target.hp/2) { trigger(source); bonus+=.2 }
    if(rule(source)==='lowMorale' && (target.morale ?? BASE_MORALE)<40) { trigger(source); bonus+=.2 }
    if(rule(source)==='waterDebuff' && water(battle,target)) { trigger(source); bonus+=.2 }
    if(aura(adjacent(battle,source),u=>rule(u)==='debuffAura',true)) bonus+=.1
  }
  const attributes = battleAttributes(source)
  const multiplier = !id ? 1 : value > 0 ? supportMultiplier(attributes[2]) : 1 + (attributes[1] - battleAttributes(target)[1]) * .005
  return Math.round(value * (1 + bonus) * multiplier)
}
export function addSevenEffect(battle: Battle, source: Unit, target: Unit, kind: SevenEffectKind, value: number, artId='') {
  if(!target.seven || target.currentHP<=0) return
  if(kind==='protect' && source.id===target.id) return
  if(isControl(kind) && controlBlocked(target,kind)) return
  const art = artId ? artFor(source,artId) : undefined
  let duration=art?.effectTurns ?? SEVEN_EFFECT_TURNS
  if(kind==='pin' || kind==='confusion') {
    const trait=rule(target)
    if(kind==='pin' && ((trait==='discipline' && target.currentHP>=target.hp/2) || (trait==='stillImmune' && !target.seven.moved))) {
      trigger(target)
      return
    }
    if(has(target,'calm') || kind==='pin' && (trait==='brave' || trait==='immune')) {
      trigger(target,has(target,'calm') ? 'calm' : undefined)
      duration--
    }
  }
  const until=target.seven.turn+Math.max(1,duration)
  let actual=['attack','defense','guard'].includes(kind) && artId!=='intimidate' && artId!=='spearBreak' ? effectBonus(battle,source,target,value,artId) : value
  if(actual>0 && ['guard','defense'].includes(kind) && art && art.target==='ally' && !art.radius && !art.shape && !art.selfEffects && has(source,'guardian')) {
    actual+=3; trigger(source,'guardian')
  }
  const existing=target.seven.effects.find(e=>e.kind===kind && (kind==='burn' || e.source===source.id) && Math.sign(e.value)===Math.sign(actual))
  if(existing) {
    existing.value=Math.abs(actual)>Math.abs(existing.value) ? actual : existing.value
    existing.until=Math.max(existing.until,until)
    if(kind==='burn') existing.source=source.id
  }
  else target.seven.effects.push({kind,value:actual,until,source:source.id})
  return true
}
function cleanseSeven(target: Unit) {
  if(!target.seven) return
  for(const effect of target.seven.effects) if(isControl(effect.kind)) grantControlImmunity(target,effect.kind)
  target.seven.effects=target.seven.effects.filter(e=>!isHarmfulEffect(e.kind,e.value))
  delete target.pinnedUntil; delete target.confusedUntil
}
export function healSeven(battle: Battle, source: Unit, target: Unit, percent: number, shared=false, politicalHeal=false) {
  if(!target.seven || target.currentHP<=0) return 0
  const remedy=has(source,'physician') && target.currentHP<=target.hp*.3 ? 'physician' : has(source,'medicine') ? 'medicine' : undefined
  let multiplier=1+(remedy==='physician' ? .3 : remedy==='medicine' ? .2 : 0)
  if(aura(adjacent(battle,target),u=>rule(u)==='supply',true)) multiplier+=.15
  if(rule(source)==='rearSupport' && !adjacent(battle,source,false).length) multiplier+=.15
  const politicalMultiplier = politicalHeal ? battleAttributes(source)[3] : shared ? 1 : supportMultiplier(battleAttributes(source)[3])
  const restored=restoreTroops(battle,source,target,target.hp*(percent*multiplier)/100 * politicalMultiplier,shared,politicalHeal)
  if(restored && remedy) trigger(source,remedy)
  if(restored && rule(source)==='rearSupport' && !adjacent(battle,source,false).length) trigger(source)
  return restored
}

function restoreTroops(battle: Battle, source: Unit, target: Unit, troops: number, shared=false, unlimited=false) {
  if (!target.seven || target.currentHP <= 0) return 0
  const amount=Math.max(0,Math.min(target.hp-target.currentHP,unlimited ? Infinity : Math.floor(target.hp*.2)-target.seven.healed,Math.floor(troops)))
  target.currentHP+=amount; target.seven.healed+=amount
  if(source.stats) source.stats.healed+=amount
  if(amount) log(battle,`${source.name} → ${target.name} · 병력 ${amount} 회복 (누적 ${target.seven.healed}${unlimited ? '' : '/'+Math.floor(target.hp*.2)})`)
  if(amount && !shared && rule(target)==='healShare') for(const friend of adjacent(battle,target)) {
    if(healSeven(battle,target,friend,amount*.3/friend.hp*100,true)) trigger(target)
  }
  return amount
}
// Resolve action-wide absorb and passive recovery once, using actual direct losses.
export function recoverSevenAttack(battle: Battle, source: Unit, physicalDamage: number, drain=0) {
  const trait=has(source,'heartCapture') ? Math.min(physicalDamage*.1,source.hp*.03) : 0
  const art=physicalDamage*drain/100
  const amount=restoreTroops(battle,source,source,Math.max(trait,art),false,drain>0)
  if(amount && trait>0 && trait>=art) trigger(source,'heartCapture')
  return amount
}
const actionKillers = new WeakMap<Battle, Set<Unit>>()

function grantKillMorale(battle: Battle, unit: Unit) {
  const before = unit.morale ?? BASE_MORALE
  unit.morale = Math.min(100, before + (has(unit,'elated') ? 10 : 5))
  if (unit.morale > before) log(battle,`${unit.name} · 격파 보상 · 사기 +${unit.morale - before}`)
}

// One reward per attacker per action, including multiple targets and counterattacks.
export function withSevenKillRewards<T>(battle: Battle, action: () => T): T {
  if (actionKillers.has(battle)) return action()
  const killers = new Set<Unit>()
  actionKillers.set(battle,killers)
  try {
    return action()
  } finally {
    actionKillers.delete(battle)
    for (const unit of killers) if (unit.currentHP > 0) grantKillMorale(battle,unit)
  }
}

// Redirect, linked damage and reactions are deliberately one level deep.
export function sevenHit(battle: Battle, source: Unit | undefined, target: Unit, damage: number, reactive=false, kind: DamageType='normal') {
  if(!target.seven || target.currentHP<=0) return 0
  let protector:Unit|undefined, share=0
  if(!reactive) {
    const guard=target.seven.effects.find(e=>e.kind==='protect' && battle.units.some(u=>u.id===e.source && u.currentHP>0 && u.side===target.side))
    if(guard) { protector=battle.units.find(u=>u.id===guard.source); share=guard.value }
    if(!protector && commander(battle,target)) { protector=adjacent(battle,target).find(u=>rule(u)==='captainGuard'); if(protector) share=30 }
  }
  if(protector && protector!==target) {
    const redirected=Math.floor(damage*Math.min(30,share)/100)
    const absorbed=sevenHit(battle,source,protector,redirected,true,kind)
    if(protector.stats) protector.stats.shared+=absorbed
    if(absorbed && rule(protector)==='captainGuard' && !target.seven.effects.some(e=>e.kind==='protect')) trigger(protector)
    damage-=redirected
    log(battle,`${protector.name} · ${target.name}의 피해 ${redirected} 대신 부담`)
  }
  const before=target.currentHP
  target.currentHP=Math.max(0,before-Math.max(0,damage))
  if(!target.currentHP && rule(target)==='immortal' && !target.seven.survived) { target.currentHP=1; target.seven.survived=true; trigger(target); log(battle,`${target.name} · 불굴의 호위 발동`) }
  const actual=before-target.currentHP
  if(target.stats) target.stats.received+=actual
  if(source?.stats && source.side!==target.side) {
    source.stats.dealt+=actual
    source.stats[kind]+=actual
    if(!target.currentHP) source.stats.kills++
  }
  // Count each threshold once per battle, even after healing across it.
  const crossed = target.currentHP <= target.hp / 4 ? 2 : target.currentHP <= target.hp / 2 ? 1 : 0
  const prior = target.seven.moraleLosses ?? (before <= target.hp / 4 ? 2 : before <= target.hp / 2 ? 1 : 0)
  if (!target.seven.ranked && target.currentHP > 0 && crossed > prior) {
    target.seven.moraleLosses = crossed
    for (let i = prior; i < crossed; i++) sevenMorale(battle, target, -10)
  }
  target.seven.hurt=true; target.seven.daily.hurt=battle.round
  if(actual>0 && kind!=='fire' && kind!=='trap' && (source && source.side!==target.side) && (!reactive || kind==='counter')) target.seven.daily.directHurt=battle.round
  if(source && source.side!==target.side && !reactive) {
    if(rule(target)==='charm' && actual>0) { trigger(target); addSevenEffect(battle,target,source,'attack',-10) }
    const links=target.seven.effects.filter(e=>e.kind==='link')
    for(const link of links) for(const other of battle.units.filter(u=>u!==target && u.side===target.side && u.currentHP>0 && u.seven?.effects.some(e=>e.kind==='link' && e.source===link.source))) sevenHit(battle,source,other,Math.floor(actual*link.value/100),true,kind)
    const revenge=adjacent(battle,target).find(u=>rule(u)==='revenge' && !sevenEffect(u,'confusion') && u.seven?.daily.revenge!==battle.round && distance(battle,u,source)<=1)
    if(revenge && source.currentHP>0) { trigger(revenge); revenge.seven!.daily.revenge=battle.round; sevenHit(battle,revenge,source,sevenDamage(battle,revenge,source,{power:40,record:true}),true,'counter'); log(battle,`${revenge.name} · 고지악래 보복`) }
  }
  if(before>0 && !target.currentHP) {
    for(const friend of alive(battle,target.side)) {
      sevenMorale(battle,friend,-5)
      if(rule(friend)==='deathHeal') { trigger(friend); restoreTroops(battle,friend,friend,friend.hp*5/100) }
      if(rule(friend)==='deathGuard' && distance(battle,friend,target)<=1) { trigger(friend); addSevenEffect(battle,friend,friend,'defense',15) }
    }
    if(source && source.currentHP>0 && source.side!==target.side) {
      const elated = has(source,'elated')
      if (source.seven?.ranked) {
        if (kind !== 'fire' && kind !== 'trap' && (!reactive || kind === 'counter')) {
          const killers = actionKillers.get(battle)
          if (killers) killers.add(source)
          else grantKillMorale(battle,source)
        }
      } else sevenMorale(battle,source,elated ? 15 : 10)
      const heal = (elated ? 3 : 0) + (rule(source)==='killHeal' ? 5 : 0)
      if(elated) trigger(source,'elated')
      if(rule(source)==='killHeal') trigger(source)
      if (heal) restoreTroops(battle,source,source,source.hp*heal/100)
      source.seven!.daily.kill=battle.round
      if(rule(source)==='terror') { trigger(source); for(const enemy of adjacent(battle,source,false)) sevenMorale(battle,enemy,-10) }
      for(const commander of [source,...adjacent(battle,source)].filter(u=>rule(u)==='leader' && u.seven?.daily.leader!==battle.round)) {
        trigger(commander)
        commander.seven!.daily.leader=battle.round
        for(const friend of [commander,...adjacent(battle,commander)]) sevenMorale(battle,friend,8)
      }
    }
  }
  return actual
}
export function sevenAfterAttack(battle: Battle, source: Unit, target: Unit, school: 'physical' | 'strategy' = 'physical') {
  if(!source.seven) return
  source.seven.charged=false
  source.seven.lastSchool=school
  if(rule(source)==='mark' && target.currentHP>0) { trigger(source); addSevenEffect(battle,source,target,'mark',15) }
  source.seven.hurt=false
  source.seven.lastTarget=target.id; source.seven.daily.attack=battle.round
}
export function beginSevenTurn(battle: Battle, unit: Unit) {
  const state=unit.seven
  if(!state || state.begunRound===battle.round) return
  state.begunRound=battle.round; state.turn++; state.moved=0
  const burn=state.effects.find(effect=>effect.kind==='burn' && effect.until>=state.turn)
  if(burn) {
    const caster=battle.units.find(other=>other.id===burn.source)
    const reduction=has(unit,'fireproof') ? .75 : 1
    const damage=Math.max(1,Math.floor(unit.hp*burn.value*reduction/100))
    const lost=sevenHit(battle,caster,unit,damage,true,'fire')
    log(battle,`${unit.name} · 화상 피해 ${lost}`)
    if(!unit.currentHP) return
  }
  if (!state.ranked) for(const id of Object.keys(state.cooldowns)) state.cooldowns[id]=Math.max(0,state.cooldowns[id]-1)
  if(rule(unit)==='opening' && state.turn===1) { trigger(unit); for(const friend of adjacent(battle,unit)) addSevenEffect(battle,unit,friend,'defense',15) }
  const rear=adjacent(battle,unit).find(u=>rule(u)==='rear' && u.seven?.daily.rear!==battle.round)
  if(rear && sevenEffect(unit,'pin')) { trigger(rear); cleanseSeven(unit); rear.seven!.daily.rear=battle.round }
}
export function finishSevenTurn(battle: Battle, unit: Unit, waited=false) {
  const state=unit.seven
  if(!state) return
  if(waited) {
    sevenMorale(battle,unit,5)
    if(has(unit,'prepare')) { trigger(unit,'prepare'); addSevenEffect(battle,unit,unit,'guard',10) }
    if(rule(unit)==='patience') state.charged=true
    if(rule(unit)==='waitAura') { trigger(unit); for(const friend of adjacent(battle,unit)) addSevenEffect(battle,unit,friend,'guard',10) }
  }
  for(const effect of state.effects) if(isControl(effect.kind) && effect.until<=state.turn) grantControlImmunity(unit,effect.kind)
  state.effects=state.effects.filter(e=>e.until>state.turn)
  for(const kind of ['pin','confusion','silence'] as const) if(state.statusImmuneUntil && (state.statusImmuneUntil[kind] ?? Infinity)<=state.turn) delete state.statusImmuneUntil[kind]
  if(state.pinImmuneUntil<=state.turn) state.pinImmuneUntil=-1
}
function safeCell(battle: Battle, unit: Unit, point: Point) {
  return validCell(point,battle.map) && !unitAt(battle,point) && sevenTravelCost(battle.map,point,unit)!==null
}
function escapeCell(battle: Battle, unit: Unit, threat?: Point) {
  return neighbors(unit,battle.grid).filter(p=>safeCell(battle,unit,p)).sort((a,b)=>
    (threat ? distance(battle,b,threat)-distance(battle,a,threat) : 0) || a.y-b.y || a.x-b.x)[0]
}
function specialMovePath(battle: Battle, unit: Unit, aim: Point, rescue: boolean) {
  if(sevenEffect(unit,'pin') || sevenEffect(unit,'confusion')) return undefined
  const limit=Math.min(2,movementLimit(unit))
  const cells=reachable(battle,unit,limit)
  const choices=cells.filter(p=>!p.occupied && (rescue ? distance(battle,p,aim)===1 : p.cost>0 && distance(battle,p,aim)===0 && !battle.units.some(enemy=>enemy.side!==unit.side && enemy.currentHP>0 && distance(battle,p,enemy)===1)))
  choices.sort((a,b)=>a.cost-b.cost || a.y-b.y || a.x-b.x)
  return choices.length ? movementPath(cells,choices[0]).slice(1) : undefined
}
function artRange(unit: Unit, art: SevenArt) {
  return art.troopRange ? unit.range : art.range
}
function artFor(unit: Unit, id: string) { return unit.seven && sevenArts(unit.name,unit.seven).find(row=>row.id===id)?.art }
function artResourceAvailable(unit: Unit, art: SevenArt, id: string, nextTurn = false) {
  return art.moraleCost !== undefined
    ? (unit.morale ?? BASE_MORALE) >= art.moraleCost
    : (unit.seven?.cooldowns[id] ?? 0) <= (nextTurn ? 1 : 0)
}
function aimedArtCells(battle: Battle, unit: Unit, aim: Point, shape: 'aimLine' | 'aimFan') {
  aim = {x:aim.x,y:aim.y}
  if (battle.grid !== 'hex') return [aim]
  // Pick the closest hex axis for targets between two axes.
  const steps = distance(battle,unit,aim)
  let direction = 0
  for (let side = 1; side < 6; side++) {
    if (distance(battle,hexStep(unit,side,steps),aim) < distance(battle,hexStep(unit,direction,steps),aim)) direction = side
  }
  const cells = shape === 'aimLine'
    ? [aim, hexStep(aim,direction), hexStep(aim,direction,2)]
    : [aim, hexStep(aim,direction+2), hexStep(aim,direction-2)]
  return cells.filter(point => validCell(point,battle.map))
}
export function sevenArtOverlay(battle: Battle, unit: Unit, id: string, aim?: Point) {
  const art = artFor(unit,id)
  if (!art) return { range: [], area: [] }
  const cells = battle.map.flatMap((row,y) => Array.from(row,(_,x) => ({x,y}))).filter(point => validCell(point,battle.map))
  const range = cells.filter(point => distance(battle,unit,point) <= artRange(unit,art))
  if (!aim) return { range, area: [] }

  let area = [aim]
  const direction = battle.grid === 'hex' ? hexDirection(unit,aim) : -1
  if (art.shape === 'aimLine' || art.shape === 'aimFan') {
    area = aimedArtCells(battle,unit,aim,art.shape)
  } else if (art.shape === 'fan' && direction >= 0) {
    area = [-1,0,1].map(offset => hexStep(unit,direction+offset))
  } else if (art.linePower && direction >= 0) {
    area.push(hexStep(unit,direction,distance(battle,unit,aim)+1))
  } else if (art.movement === 'through' && direction >= 0) {
    area = Array.from({length:distance(battle,unit,aim)},(_,i) => hexStep(unit,direction,i+1))
  } else if (art.radius || art.extinguish) {
    area = cells.filter(point => distance(battle,aim,point) <= (art.radius ?? 1))
  } else if (art.shape === 'around') {
    area = neighbors(unit,battle.grid)
  }
  return { range, area: area.filter(point => validCell(point,battle.map)) }
}
export function sevenArtTargets(battle: Battle, unit: Unit, id: string): Point[] {
  const art=artFor(unit,id)
  if(!art || !unit.seven || unit.done || unit.currentHP<=0 || !artResourceAvailable(unit,art,id) || sevenEffect(unit,'confusion') || unit.confusedUntil!==undefined) return []
  if(sevenEffect(unit,'silence') && sevenArtCategory(art)==='책략') return []
  if(art.requirement==='forest' && !forest(battle,unit)) return []
  const cells:Point[]=[]
  const points:Point[]=art.target==='cell'
    ? battle.map.flatMap((row,y)=>Array.from(row,(_,x)=>({x,y})))
    : battle.units.filter(u=>u.currentHP>0).map(({x,y})=>({x,y}))
  for(const point of points) {
    const d=distance(battle,unit,point), target=unitAt(battle,point)
    if(!validCell(point,battle.map) || d>artRange(unit,art)) continue
    if(art.target==='cell') {
      if(art.movement==='retreatSafe' && !target && specialMovePath(battle,unit,point,false)?.length) cells.push(point)
      else if(art.trap && !target && safeCell(battle,unit,point)) cells.push(point)
      else if(art.extinguish && [point,...neighbors(point,battle.grid)].some(p=>burning(battle,p))) cells.push(point)
      continue
    }
    if(!target || (art.target==='ally')!==(target.side===unit.side)) continue
    if(art.target==='enemy' && d===0) continue
    if(art.linePower && battle.grid==='hex') {
      const direction=hexDirection(unit,target)
      if(direction<0 || Array.from({length:d-1},(_,i)=>hexStep(unit,direction,i+1)).some(p=>!validCell(p,battle.map) || !!unitAt(battle,p))) continue
    }
    if(art.requirement==='water' && !water(battle,target)) continue
    if(art.movement==='through') {
      const direction=battle.grid==='hex' ? hexDirection(unit,target) : -1
      if(direction<0 || sevenEffect(unit,'pin')) continue
      const end=hexStep(unit,direction,d+1)
      if(!safeCell(battle,unit,end)) continue
      const line=Array.from({length:d},(_,i)=>hexStep(unit,direction,i+1))
      if(line.some(p=>sevenTravelCost(battle.map,p,unit)===null || unitAt(battle,p)?.side===unit.side)) continue
    } else if(art.movement==='approach' && d>1) {
      if(sevenEffect(unit,'pin')) continue
      const cells=reachable(battle,unit,movementLimit(unit))
      if(!cells.some(p=>!p.occupied && distance(battle,p,target)===1)) continue
    }
    if(art.movement==='rescue' && (unit===target || (id==='shieldRescue' ? !specialMovePath(battle,unit,point,true) : sevenEffect(unit,'pin') || !neighbors(target,battle.grid).some(p=>safeCell(battle,unit,p))))) continue
    if(art.movement==='displace' && !escapeCell(battle,target)) continue
    if(art.effects?.protect && unit===target) continue
    cells.push(point)
  }
  return cells
}
export function sevenArtArea(battle: Battle, unit: Unit, id: string, aim: Point): Unit[] {
  const art=artFor(unit,id)
  if(!art) return []
  const appropriate=(u:Unit)=>u.currentHP>0 && (art.target==='ally')===(u.side===unit.side)
  const first=unitAt(battle,aim)
  let targets=first && appropriate(first) ? [first] : []
  if (art.shape === 'aimLine' || art.shape === 'aimFan') {
    targets = aimedArtCells(battle,unit,aim,art.shape).flatMap(point => {
      const target = unitAt(battle,point)
      return target && appropriate(target) ? [target] : []
    })
  } else if(art.movement==='through' && battle.grid==='hex') {
    const direction=hexDirection(unit,aim), d=distance(battle,unit,aim)
    targets=Array.from({length:d},(_,i)=>unitAt(battle,hexStep(unit,direction,i+1))).filter((u):u is Unit=>!!u && appropriate(u))
  } else if(art.linePower && battle.grid==='hex') {
    const direction=hexDirection(unit,aim)
    const behind=direction>=0 && unitAt(battle,hexStep(unit,direction,distance(battle,unit,aim)+1))
    if(behind && appropriate(behind) && behind!==first) targets.push(behind)
  } else if(art.shape==='fan' && battle.grid==='hex') {
    const direction=hexDirection(unit,aim)
    const points=direction>=0 ? [-1,0,1].map(offset=>hexStep(unit,direction+offset)) : [aim]
    targets=points.flatMap(p=>{const u=unitAt(battle,p);return u && appropriate(u) ? [u] : []})
  } else if(art.shape==='around') targets=battle.units.filter(u=>appropriate(u) && distance(battle,unit,u)===1)
  else if(art.radius) targets=[...targets,...battle.units.filter(u=>u!==first && appropriate(u) && distance(battle,aim,u)<=art.radius!)]
  else if(art.shape==='chain') {
    while(targets.length<(art.maxTargets ?? 3)) {
      const next=battle.units.find(u=>appropriate(u) && !targets.includes(u) && targets.some(other=>distance(battle,other,u)===1))
      if(!next) break
      targets.push(next)
    }
  }
  return targets.slice(0,art.maxTargets ?? (art.radius || art.linePower ? targets.length : 1))
}
export function disruptionChance(casterIntelligence: number, targetIntelligence: number) {
  return Math.max(10, Math.min(90, 50 + casterIntelligence - targetIntelligence))
}
function statusChance(caster: Unit, target: Unit, art: SevenArt) {
  const difference=battleAttributes(caster)[1]-battleAttributes(target)[1]
  const penalty=has(target,'clearMind') ? 10 : 0
  if(art.controlChanceBase !== undefined) return Math.max(0,Math.min(100,art.controlChanceBase+difference*.5)-penalty)
  if(art.statusChance) return Math.max(20,Math.min(80,50+difference*.5)-penalty)
  if(art.power) return Math.max(0,Math.min(100,30+difference*.5)-penalty)
  return Math.max(10,disruptionChance(battleAttributes(caster)[1],battleAttributes(target)[1])-penalty)
}
function effectiveStatusChance(caster: Unit, target: Unit, art: SevenArt) {
  const effects=Object.keys(art.effects ?? {}) as SevenEffectKind[]
  if(effects.length && effects.every(kind=>isControl(kind) && controlBlocked(target,kind))) return 0
  return art.controlChanceBase !== undefined || art.statusChance || art.effects?.confusion ? statusChance(caster,target,art) : 100
}
export function sevenArtPreview(battle: Battle, unit: Unit, id: string, aim: Point) {
  const art=artFor(unit,id)
  if(!art || !sevenArtTargets(battle,unit,id).some(p=>p.x===aim.x && p.y===aim.y)) return []
  const targets=sevenArtArea(battle,unit,id,aim)
  const simulation=structuredClone(battle)
  simulation.events=[]
  const source=simulation.units.find(u=>u.id===unit.id)!
  if(!useSevenArt(simulation,source,id,aim,()=>art.extraHitChance ? 99 : 0)) return []
  const recovery=art.drain || has(unit,'heartCapture') && art.school==='physical' ? source.seven!.healed-unit.seven!.healed : undefined
  return targets.map(target=>{
    const simulatedTarget=simulation.units.find(u=>u.id===target.id)!
    return {target,recovery,
      targetRecovery:art.heal ? Math.max(0,simulatedTarget.currentHP-target.currentHP) : undefined,
      perHit:!!art.extraHitChance,
      chance:art.controlChanceBase !== undefined || art.effects?.confusion || art.statusChance ? effectiveStatusChance(unit,target,art) : undefined,
      damage:art.power ? Math.max(0,target.currentHP-simulatedTarget.currentHP) : 0}
  })
}
function moveSeven(battle: Battle, unit: Unit, path: Point[]) {
  if(!path.length) return
  const start={x:unit.x,y:unit.y}
  const eventIndex = battle.events?.length ?? 0
  const actual=walkSeven(battle,unit,path)
  unit.seven!.moved+=actual.length
  if(actual.length) battle.events?.splice(eventIndex, 0, {move:{unit:unit.id,path:[start,...actual]}})
}
export function walkSeven(battle: Battle, unit: Unit, path: Point[]) {
  const result:Point[]=[]
  if(path.length && unit.seven) unit.seven.previousCell={x:unit.x,y:unit.y}
  for(const point of path) {
    const trap=battle.sevenTraps?.find(t=>t.side!==unit.side && t.x===point.x && t.y===point.y)
    const occupied=unitAt(battle,point)
    if(!trap || !occupied || occupied===unit) { unit.x=point.x; unit.y=point.y; result.push(point) }
    if(trap) {
      const source=battle.units.find(u=>u.id===trap.source)
      battle.sevenTraps=battle.sevenTraps?.filter(t=>t!==trap)
      if (source) {
        sevenHit(battle,source,unit,sevenDamage(battle,source,unit,{power:90,school:'strategy',artId:'trap',record:true}),false,'trap')
        if (addSevenEffect(battle, source, unit, 'pin', 1)) battle.events?.push({ pin: [unit.id] })
      }
      log(battle,`${unit.name} · 십면매복 함정 발동`)
      delete battle.pendingMove
      break
    }
  }
  return result
}
export function useSevenArt(battle: Battle, unit: Unit, id: string, aim: Point, roll: () => number = () => Math.random()*100) {
  return withSevenKillRewards(battle, () => resolveSevenArt(battle,unit,id,aim,roll))
}
function resolveSevenArt(battle: Battle, unit: Unit, id: string, aim: Point, roll: () => number) {
  const art=artFor(unit,id), state=unit.seven
  if(!art || !state || !sevenArtTargets(battle,unit,id).some(p=>p.x===aim.x && p.y===aim.y)) return false
  const targets=sevenArtArea(battle,unit,id,aim)
  if (art.moraleCost !== undefined) unit.morale = (unit.morale ?? BASE_MORALE) - art.moraleCost
  if(art.movement==='approach' && distance(battle,unit,aim)>1) {
    const cells=reachable(battle,unit,movementLimit(unit))
    const end=cells.filter(p=>!p.occupied && distance(battle,p,aim)===1).sort((a,b)=>a.cost-b.cost)[0]
    if(!end) return false
    moveSeven(battle,unit,movementPath(cells,end).slice(1))
  }
  if(art.movement==='through') {
    const direction=hexDirection(unit,aim), steps=distance(battle,unit,aim)+1
    moveSeven(battle,unit,Array.from({length:steps},(_,i)=>hexStep(unit,direction,i+1)))
  }
  if(art.movement==='retreatSafe' || id==='shieldRescue') {
    const path=specialMovePath(battle,unit,aim,id==='shieldRescue')
    if(!path) return false
    moveSeven(battle,unit,path)
  } else if(art.movement==='rescue') {
    const end=neighbors(aim,battle.grid).filter(p=>safeCell(battle,unit,p)).sort((a,b)=>distance(battle,unit,a)-distance(battle,unit,b))[0]
    if(!end) return false
    moveSeven(battle,unit,[end])
  }
  if(unit.stats) countUse(unit.stats.arts,art.name)
  unit.done=true
  if (art.moraleCost === undefined) state.cooldowns[id]=art.cooldown
  const cost = art.moraleCost === undefined ? `쿨타임 ${art.cooldown - 1}턴` : `사기 ${art.moraleCost} 소모`
  log(battle,`${unit.name} · ${art.name} 사용 · ${cost}`)
  if(art.trap) battle.sevenTraps=[...(battle.sevenTraps ?? []).filter(t=>t.source!==unit.id),{x:aim.x,y:aim.y,source:unit.id,side:unit.side}]
  if(art.extinguish) {
    const center=art.target==='cell' ? aim : unit
    battle.burning=battle.burning?.filter(p=>distance(battle,p,center)>1)
  }
  if(unit.currentHP<=0 || sevenEffect(unit,'pin') && art.movement) return true
  // Face the aim after advancing, before displacement effects change target positions.
  if (art.power && targets.length) {
    const point = aim.x === unit.x && aim.y === unit.y ? targets[0] : aim
    unit.facing = facingBetween(unit,point,battle.grid)
  }
  if (art.flood) {
    const cells = art.shape === 'aimFan' ? aimedArtCells(battle,unit,aim,art.shape) : [aim, ...neighbors(aim,battle.grid)].filter(p=>validCell(p,battle.map))
    battle.flooded = [
      ...(battle.flooded ?? []).filter(p=>!cells.some(cell=>cell.x===p.x && cell.y===p.y)),
      ...cells.map(({x,y})=>({x,y,round:battle.round})),
    ]
  }
  let hits = art.hits ?? 1
  if (art.extraHitChance) {
    while (hits < 3 && roll() < art.extraHitChance) hits++
  }
  const impacts=[]
  const flameCells = id === 'fire' ? aimedArtCells(battle, unit, aim, 'aimLine').map(point => ({
    point, target: targets.find(target => target.x === point.x && target.y === point.y)?.id,
  })) : undefined
  const confusedTargets: string[] = []
  const pinnedTargets: string[] = []
  const silencedTargets: string[] = []
  const applyEffects = (target: Unit, effects: SevenArt['effects']) => {
    for (const [kind, value] of Object.entries(effects ?? {})) {
      const applied = addSevenEffect(battle, unit, target, kind as SevenEffectKind, value!, id)
      if (applied && kind === 'confusion') confusedTargets.push(target.id)
      if (applied && kind === 'pin') pinnedTargets.push(target.id)
      if (applied && kind === 'silence') silencedTargets.push(target.id)
    }
  }
  let physicalDamage=0
  for(const target of targets) {
    if(unit.currentHP<=0) break
    if(target.currentHP<=0) continue
    if(art.removeBuff) target.seven!.effects=target.seven!.effects.filter(e=>!(e.value>0 && ['defense','guard'].includes(e.kind)))
    if(art.beforeDamage) applyEffects(target, art.effects)
    if(art.power) {
      let power=art.linePower && target!==targets[0] ? art.linePower : art.movingPower && state.moved>=1 ? art.movingPower : art.power
      if(art.terrainBonus && (forest(battle,unit) || forest(battle,target) || water(battle,target))) power*=1.15
      if(art.healthyBonus && target.currentHP>=target.hp/2) power*=1.1
      if(art.actedBonus && target.done) power*=1.15
      let damage=0
      for(let hit=0;hit<hits && target.currentHP>0 && unit.currentHP>0;hit++) damage+=sevenHit(battle,unit,target,sevenDamage(battle,unit,target,{power,school:art.school,artId:id,targets:targets.length,pierce:art.pierce,fire:art.fire,record:true}),false,art.school ?? 'physical')
      if(art.school!=='strategy') physicalDamage+=damage
      if (art.strategyPower && target.currentHP > 0 && unit.currentHP > 0) {
        const extra = sevenDamage(battle,unit,target,{power:art.strategyPower,school:'strategy',artId:id,record:true})
        damage += sevenHit(battle,unit,target,extra,false,'strategy')
      }
      impacts.push({attacker:unit.id,target:target.id,kind:'attack' as const,damage,remainingHP:target.currentHP,blocked:false,technique:art.name,...(art.fire ? {element:'fire' as const} : {})})
    }
    if(art.heal) healSeven(battle,unit,target,art.heal*(rule(unit)==='varied' && state.lastArt && state.lastArt!==id ? 1.1 : 1),false,art.politicalHeal)
    if(art.cleanse) cleanseSeven(target)
    if(art.morale && target.currentHP>0) { if(art.morale>0 && has(unit,'rally')) trigger(unit,'rally'); sevenMorale(battle,target,moraleArtAmount(unit,art.morale,art.school)) }
    let statusSuccess=true
    if (art.controlChanceBase !== undefined || art.effects?.confusion || art.statusChance) {
      const chance=effectiveStatusChance(unit,target,art)
      statusSuccess=target.currentHP>0 && roll()<chance
      if(target.currentHP>0) {
        if(chance>0 && has(target,'clearMind')) trigger(target,'clearMind')
        log(battle,`${unit.name} → ${target.name} · ${art.effects?.confusion?'혼란':'상태이상'} ${statusSuccess?'성공':'실패'} (성공률 ${chance}%)`)
      }
    }
    if(!art.beforeDamage && statusSuccess) applyEffects(target, art.effects)
    if((art.fire && !art.effects?.burn) || (art.igniteChance && roll()<art.igniteChance)) battle.burning=[...(battle.burning ?? []).filter(p=>p.x!==target.x || p.y!==target.y),{x:target.x,y:target.y,round:battle.round,source:unit.id}]
    if(art.push && target.currentHP>0 && unit.currentHP>0) {
      const direction=hexDirection(unit,target), point=direction>=0 ? hexStep(target,direction) : undefined
      if(point && safeCell(battle,target,point)) moveSeven(battle,target,[point])
      else sevenHit(battle,unit,target,Math.floor(sevenDamage(battle,unit,target,{power:20,record:true,artId:id,school:art.school})),true,art.school ?? 'physical')
    }
    if(art.movement==='displace' && target.currentHP>0) { const end=escapeCell(battle,target,adjacent(battle,target,false)[0]); if(end) moveSeven(battle,target,[end]) }
  }
  if(physicalDamage) recoverSevenAttack(battle,unit,physicalDamage,art.drain)
  if (impacts.length) {
    const [impact, ...additionalImpacts] = impacts
    battle.events?.push({ impact: { ...impact, facing: unit.facing ?? 'down', artId: id }, additionalImpacts,
      ...(flameCells && { flameCells }) })
  }
  applyEffects(unit, art.selfEffects)
  if (confusedTargets.length) battle.events?.push({ confusion: confusedTargets })
  if (pinnedTargets.length) battle.events?.push({ pin: pinnedTargets })
  if (silencedTargets.length) battle.events?.push({ silence: silencedTargets })
  if(art.selfMorale) {
    if(has(unit,'rally')) trigger(unit,'rally')
    for(const friend of [unit,...adjacent(battle,unit)]) sevenMorale(battle,friend,moraleArtAmount(unit,art.selfMorale,art.school))
  }
  if(art.selfCleanse) cleanseSeven(unit)
  if(unit.currentHP>0 && (art.movement==='retreat' || rule(unit)==='agile' && art.power)) {
    const end=escapeCell(battle,unit,aim)
    if(end && !sevenEffect(unit,'pin') && unit.currentHP>0) { if(rule(unit)==='agile') trigger(unit); moveSeven(battle,unit,[end]) }
  }
  if(art.power && targets[0]) {
    for(const target of targets) sevenAfterAttack(battle,unit,target,art.school)
    state.lastTarget=targets[0].id
  }
  state.lastArt=id
  return true
}

// Candidate evaluation never sees enemy traps. Only execution can reveal them.
function trialBattle(battle: Battle, actor: Unit) {
  return {...battle, events:undefined, sevenTraps:battle.sevenTraps?.filter(t=>t.side===actor.side),
    units:battle.units.map(u=>({...u,stats:undefined,seven:u.seven && {...u.seven,
      effects:u.seven.effects.map(e=>({...e})),daily:{...u.seven.daily},cooldowns:{...u.seven.cooldowns},statusImmuneUntil:{...u.seven.statusImmuneUntil}}}))}
}
type Plan = { path:Point[]; score:number; id?:string; aim?:Point; target?:string }

export function sevenAIPlan(battle: Battle, unit: Unit): Plan | undefined {
  if(!unit.seven || unit.done || unit.currentHP<=0 || sevenEffect(unit,'confusion')) return
  const troop=sevenTroop(unit), arts=sevenArts(unit.name,unit.seven)
  const [force,,,politics]=battleAttributes(unit)
  const support=unit.seven.ranked
    ? politics >= 85 && politics > force || has(unit,'physician') || has(unit,'medicine')
    : arts[0]?.art.target==='ally'
  const foes=battle.units.filter(u=>u.currentHP>0 && u.side!==unit.side)
  if(!foes.length) return
  const friends=alive(battle,unit.side).filter(u=>u!==unit)
  const important=(u:Unit)=>u.captain || u.side==='enemy' && battle.objectives?.includes(u.name)
  const threats=foes.filter(u=>!sevenEffect(u,'confusion')).map(u=>({u,reach:sevenMovement(u)+Math.max(u.range,...sevenArts(u.name,u.seven!)
    .filter(a=>a.art.target==='enemy' && artResourceAvailable(u,a.art,a.id,true) && !(sevenEffect(u,'silence') && sevenArtCategory(a.art)==='책략')).map(a=>artRange(u,a.art)))}))
  const risk=(p:Point)=>threats.filter(t=>distance(battle,p,t.u)<=t.reach).length
  const nearest=(p:Point)=>Math.min(...foes.map(t=>distance(battle,p,t)))
  const vulnerable=friends.filter(f=>important(f) || sevenTroop(f)==='crossbow' || f.currentHP<f.hp*.5)
  const cells=reachable(battle,unit,unit.moved ? 0 : sevenMovement(unit))
  const ready=arts.filter(a=>artResourceAvailable(unit,a.art,a.id) && !(sevenEffect(unit,'silence') && sevenArtCategory(a.art)==='책략'))
  const range=Math.max(unit.range,...ready.filter(a=>a.art.target==='enemy').map(a=>artRange(unit,a.art)))
  const positions=cells.filter(p=>!p.occupied).map(p=>{
    const d=nearest(p)
    const screen=troop==='shield' && vulnerable.some(f=>distance(battle,p,f)===1 && d<nearest(f))
    const adjacentFriend=friends.some(f=>distance(battle,p,f)<=2)
    const danger=risk(p)
    const safety=(important(unit) || unit.currentHP<unit.hp*.4 ? 1.6 : 1)*(!unit.seven?.ranked && unit.morale!<=40 ? 1.2 : 1)
    const exposed=(troop==='crossbow' || support) && d===1
    const isolation=troop==='cavalry' && friends.length && !adjacentFriend && danger>=2
    const returning=unit.seven?.previousCell && distance(battle,p,unit.seven.previousCell)===0 && p.cost>0
    const value= (returning ? -120 : 0) + (screen ? 95 : 0) - (exposed ? 145 : 0) - (isolation ? 170 : 0)
      - danger*(troop==='shield'?24:49)*safety - p.cost*4 - (burning(battle,p)?400:0)
    const approach=-Math.max(0,d-range)* (battle.round>3 ? 115 : 47)
    const rank=value+approach+foes.filter(t=>distance(battle,p,t)<=range).length*140
    return {p,d,value,approach,rank}
  }).sort((a,b)=>b.rank-a.rank)
  // Keep the origin, a safe advance, and attack positions for each enemy.
  const candidates=new Set(positions.slice(0,5))
  candidates.add(positions.find(x=>!x.p.cost)!)
  for(const foe of foes) {
    const spot=positions.find(x=>distance(battle,x.p,foe)<=unit.range)
    if(spot) candidates.add(spot)
  }
  let best:Plan|undefined
  for(const {p,d,value,approach} of candidates) {
    const path=movementPath(cells,p).slice(1)
    const actor={...unit,x:p.x,y:p.y,seven:{...unit.seven,moved:unit.seven.moved+path.length}}
    const board={...battle,units:battle.units.map(u=>u===unit?actor:u)}
    const consider=(score:number,action:Partial<Plan>)=>{
      score+=value
      if(!best || score>best.score) best={score,path,...action}
    }
    consider(approach-(path.length && d>range && battle.round<=3 ? risk(p)*100 : 0),{})
    function reward(t:Unit,damage:number) {
      const kill=damage>=t.currentHP
      const matchup=hasTroopAdvantage(unit,t)
      const rearTarget=troop==='cavalry' && sevenTroop(t)==='crossbow'
      const isolated=troop==='cavalry' && !adjacent(board,t).length
      return Math.min(t.currentHP,damage)+(kill ? important(t)?10000:500 : 0)
        +(important(t)?90:0)+(matchup?70:0)+(rearTarget?70:0)+(isolated?40:0)+80*(1-t.currentHP/t.hp)
    }
    for(const t of foes) if(canAttack(actor,t,false,battle.grid)) {
      const sim=trialBattle(board,actor)
      const attacker=sim.units.find(u=>u.id===actor.id)!
      const defender=sim.units.find(u=>u.id===t.id)!
      const damage=sevenHit(sim,attacker,defender,sevenDamage(sim,attacker,defender))
      const recovery=recoverSevenAttack(sim,attacker,damage)
      const counter=canCounter(defender,attacker,battle.grid)
        ? sevenDamage(sim,defender,attacker,{counter:true}) : 0
      consider(reward(t,damage)+recovery-counter*.8-(counter>=attacker.currentHP?1000:0),{target:t.id})
    }
    for(const {id,art} of ready) {
      if(art.target==='enemy' && d>artRange(actor,art)) continue
      for(const aim of sevenArtTargets(board,actor,id)) {
        const targets=sevenArtArea(board,actor,id,aim)
        if (art.heal && !targets.some(t=>t.currentHP<t.hp)) continue
        if (art.cleanse && !art.power && !targets.some(debuffed)) continue
        let score=0
        if(art.power && targets.length) {
          const sim=trialBattle(board,actor)
          const caster=sim.units.find(u=>u.id===unit.id)!
          if(!useSevenArt(sim,caster,id,aim,()=>99)) continue
          for(const t of foes) {
            const loss=t.currentHP-sim.units.find(u=>u.id===t.id)!.currentHP
            if (loss > 0) {
              const chance = (art.extraHitChance ?? 0) / 100
              score += reward(t,loss) * (1 + chance + chance * chance)
            }
          }
          score-=actor.currentHP-caster.currentHP
          score-=(risk(caster)-risk(actor))*60
          if(burning(board,caster)) score-=250
        }
        for(const t of targets) {
          if(art.heal) {
            const sim=trialBattle(board,actor)
            const caster=sim.units.find(u=>u.id===actor.id)!
            const recipient=sim.units.find(u=>u.id===t.id)!
            score+=healSeven(sim,caster,recipient,art.heal,false,art.politicalHeal)*(important(t)?2:1.4)
          }
          if(art.cleanse && debuffed(t)) score+=170
          if(art.effects && (art.target==='enemy' || risk(t)>0)) {
            for(const [kind,n] of Object.entries(art.effects)) {
              if(Math.abs(sevenEffect(t,kind as SevenEffectKind))>=Math.abs(n!)) continue
              if(isControl(kind as SevenEffectKind) && controlBlocked(t,kind as 'pin'|'confusion'|'silence')) continue
              const chance=effectiveStatusChance(actor,t,art)/100
              if(art.target==='enemy') {
                const future=alive(board,actor.side).filter(friend=>distance(board,friend,t)<=friend.range+sevenMovement(friend))
                const enemyThreat=alive(board,t.side==='ally'?'enemy':'ally').filter(friend=>distance(board,t,friend)<=t.range+sevenMovement(t))
                const attackValue=Math.max(0,...enemyThreat.map(friend=>Math.min(friend.currentHP,sevenDamage(board,t,friend))))
                if(kind==='confusion') score+=chance*(attackValue || 100)*(has(t,'calm')?1:2)
                else if(kind==='silence') score+=chance*(sevenArts(t.name,t.seven!).some(a=>sevenArtCategory(a.art)==='책략') ? (attackValue||100)*.8 : 0)
                else if(kind==='pin' || kind==='move') score+=chance*(enemyThreat.length?60:95)
                else if(kind==='mark') score+=chance*future.length*45
                else score+=chance*65
              } else if(kind==='strategyDamage') {
                if(sevenArts(t.name,t.seven!).some(a=>a.art.school==='strategy' || a.art.strategyPower)) score+=95
              } else score+=important(t) || t.currentHP<t.hp*.5 ? 145 : 80
            }
          }
          if(art.morale && (art.target==='enemy' || risk(t))) score+=Math.min(Math.abs(moraleArtAmount(actor,art.morale,art.school)),art.morale>0 ? 100-t.morale! : t.morale!)*4
        }
        if(art.movement==='retreatSafe') score+=Math.max(0,(risk(actor)-risk(aim))*90) + (actor.currentHP<actor.hp*.5 ? 35 : 0)
        if(art.trap && foes.some(t=>distance(board,t,aim)===1) && !battle.sevenTraps?.some(t=>t.source===unit.id)) score+=190
        if(art.extinguish && [actor,...friends].some(t=>burning(board,t) && distance(board,t,aim)<=1)) score+=180
        const resourceValue = (art.moraleCost ?? 0) * ((actor.morale ?? BASE_MORALE) <= 40 ? 4 : 2)
        if(score>resourceValue) consider(score-resourceValue+(art.power?10:approach),{id,aim})
      }
    }
  }
  return best
}
