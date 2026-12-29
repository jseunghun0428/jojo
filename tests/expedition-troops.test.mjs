import test from 'node:test'
import assert from 'node:assert/strict'
import { campaignReducer, createCampaign, expeditionReward, loadCampaign, saveCampaign } from '../src/campaign.ts'
import { battleAttributes } from '../src/combat.ts'
import { assignedTroops, assignmentLimit, expeditionCampaign, troopBudget, troopCapacity, TROOP_STEP } from '../src/expedition.ts'

import { studies, tiers } from '../src/research.ts'

const reduce = (state, action) => campaignReducer(state, action, expeditionCampaign)
const assign = (state, id, count) => reduce(state, { type: 'assignTroops', id, count })
const lobby = () => reduce(reduce(createCampaign(true), { type: 'recommended' }), { type: 'confirmDraft' })

test('MIN and MAX assignments only change the specified officer against the shared reserve', () => {
  const state = { ...lobby(), phase: 'camp', troopCapacityBase: 2000 }
  const [first, second, ...others] = state.lineup
  const reduced = assign(state, first, TROOP_STEP)
  const increased = assign(reduced, second, assignmentLimit(reduced, second))
  assert.equal(assignedTroops(increased, first), TROOP_STEP)
  assert.equal(assignedTroops(increased, second), 1900)
  for (const id of others) assert.equal(assignedTroops(increased, id), assignedTroops(state, id))
  assert.deepEqual(troopBudget(increased), troopBudget(state))
})

test('new expeditions start at 1000 per initial officer with a fixed troop pool and 100-person steps', () => {
  const state = lobby()
  assert.equal(troopCapacity(state), 1000)
  assert.equal(state.initialTroops, 4000)
  assert.deepEqual(troopBudget(state), { total: 4000, assigned: 4000, reserve: 0 })
  assert.ok(state.lineup.every(id => assignedTroops(state, id) === 1000))
  const id = state.lineup[0]
  assert.equal(assign(state, id, 950), state)
  const reduced = assign(state, id, 900)
  assert.equal(assignedTroops(reduced, id), 900)
  assert.equal(troopBudget(reduced).reserve, 100)
  const deployed = reduce(state, { type: 'deploy' })
  assert.ok(deployed.battle.units.filter(unit => unit.side === 'ally').every(unit => unit.currentHP === 1000))
})

test('capacity studies raise every officer limit by 400 without changing actual or reserve troops', () => {
  let state = { ...lobby(), phase: 'camp', gold: 105 }
  const before = troopBudget(state)
  const originalAssignments = { ...state.troopAssignments }
  state = reduce(state, { type: 'research', id: 'capacity' })
  assert.equal(troopCapacity(state), 1400)
  assert.deepEqual(troopBudget(state), before)
  assert.deepEqual(state.troopAssignments, originalAssignments)
  const [captain, second] = state.lineup
  assert.equal(assign(state, captain, 1100), state, 'capacity is not a supply of actual troops')
  state = assign(state, second, 900)
  state = assign(state, captain, 1100)
  assert.equal(assignedTroops(state, captain), 1100)
  assert.equal(troopBudget(state).reserve, 0)
  const after = troopBudget(state)
  state = reduce(state, { type: 'research', id: 'capacity' })
  assert.equal(state.gold, 0)
  assert.equal(troopCapacity(state), 1800)
  assert.deepEqual(troopBudget(state), after)
  const id = 'guard-1'
  state = reduce({ ...state, gold: 10000, offers: { officers: [id], treasures: [] } }, { type: 'buy', kind: 'officers', id })
  assert.equal(assignedTroops(state, id), 0)
  assert.equal(troopCapacity(state), 1800, 'later recruits use the same upgraded limit')
  assert.equal(troopBudget(state).total, before.total)
  state = reduce(state, { type: 'lineup', id: second })
  state = reduce(state, { type: 'lineup', id })
  assert.equal(assignedTroops(state, id), 100)
  const invalid = assign(state, id, 1300)
  assert.equal(invalid, state)
})

test('paid recruitment adds 1000 actual reserve troops without raising per-officer capacity', () => {
  const state = { ...lobby(), phase: 'camp', gold: 50 }
  const next = reduce(state, { type: 'recruitTroops', count: 1000 })
  assert.deepEqual(troopBudget(next), { total: 5000, assigned: 4000, reserve: 1000 })
  assert.equal(troopCapacity(next), 1000)
  assert.equal(assign(next, state.captain, 1100), next)
})

test('recruiting an officer adds no troops and deployment draws only from reserves', () => {
  const id = 'guard-1'
  let state = { ...lobby(), phase: 'camp', gold: 10000, offers: { officers: [id], treasures: [] } }
  const before = troopBudget(state)
  state = reduce(state, { type: 'buy', kind: 'officers', id })
  assert.ok(state.roster.includes(id))
  assert.deepEqual(troopBudget(state), before)
  assert.equal(assignedTroops(state, id), 0)
  assert.equal(reduce(state, { type: 'lineup', id }), state)
  const released = state.lineup.find(officer => officer !== state.captain)
  state = reduce(state, { type: 'lineup', id: released })
  const reserves = troopBudget(state).reserve
  state = reduce(state, { type: 'lineup', id })
  assert.ok(state.lineup.includes(id))
  assert.equal(troopBudget(state).total, before.total)
  assert.equal(troopBudget(state).reserve, reserves - assignedTroops(state, id))
})

test('first deployment, retry and next stage deploy the assigned full strengths', () => {
  let state = lobby()
  const [captain, second] = state.lineup
  for (const count of [0, 150, 1100, NaN]) assert.equal(assign(state, captain, count), state)
  state = assign(state, second, 500)
  assert.equal(troopBudget(state).reserve, 500)
  state = assign(state, captain, 900)
  state = reduce(state, { type: 'deploy' })
  const units = state.battle.units
  assert.equal(units.find(u => u.id === captain).hp, 900)
  assert.equal(units.find(u => u.id === second).currentHP, 500)
  assert.equal(assign(state, captain, 1000), state)
  const retried = reduce({ ...state, battle: { ...state.battle, result: 'loss' } }, { type: 'retry' })
  assert.deepEqual(retried.battle.units, units)
  const expectedReward = expeditionReward(state.battle, 400)
  state = reduce({ ...state, battle: { ...state.battle, result: 'win' } }, { type: 'collect', rolls: Array(13).fill(0) })
  assert.deepEqual(state.offers.treasures, [])
  assert.equal(state.spoilChoices, undefined)
  assert.equal(state.gold, expectedReward)
  state = reduce(state, { type: 'recruitTroops', count: 1000 })
  state = assign(state, second, 900)
  state = reduce(state, { type: 'deploy' })
  assert.equal(state.stage, 2)
  assert.equal(state.battle.units.find(u => u.id === second).currentHP, 900)
})

test('benching releases troops and reactivating a unit respects reserves and captain selection', () => {
  let state = { ...lobby(), phase: 'camp', spoils: { capacity: 10 } }
  const [captain, second, third] = state.lineup
  state = reduce(state, { type: 'lineup', id: second })
  state = assign(state, captain, 2000)
  assert.equal(troopBudget(state).reserve, 0)
  assert.equal(reduce(state, { type: 'captain', id: second }), state)
  state = assign(state, third, 500)
  state = reduce(state, { type: 'captain', id: second })
  assert.equal(state.captain, second)
  assert.equal(assignedTroops(state, second), 500)
  assert.equal(troopBudget(state).reserve, 0)
  state = reduce(state, { type: 'lineup', id: third })
  state = reduce(state, { type: 'lineup', id: captain })
  assert.equal(assign(state, second, 11000), state)
})

test('old expedition saves migrate inventory, shop, pending rewards and injured units', t => {
  const storage = new Map()
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, 'localStorage', previous)
    else delete globalThis.localStorage
  })
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: key => storage.get(key), setItem: (key, value) => storage.set(key, value),
  } })
  const old = reduce(lobby(), { type: 'deploy' })
  delete old.troopRulesVersion
  delete old.troopCapacityBase
  delete old.initialTroops
  delete old.troopAssignments
  const unit = old.battle.units[0]
  unit.hp = 4300
  unit.currentHP = 2150
  unit.treasure = 'attack-1'
  old.inventory = { salve: 5, tonic: 2 }
  old.treasures = ['attack-1']
  old.equipment[unit.id] = 'attack-1'
  old.spoils = { provisions: 2, levy: 1 }
  saveCampaign(old, 'expedition')
  const restored = loadCampaign('expedition')
  assert.deepEqual(restored.inventory, { salve: 0, tonic: 0 })
  assert.deepEqual(restored.treasures, [])
  assert.deepEqual(restored.equipment, {})
  assert.deepEqual(restored.spoils, { levy: 1 })
  assert.equal(restored.initialTroops, 16000)
  assert.equal(restored.troopRulesVersion, 2)
  assert.ok(troopCapacity(restored) >= 4000)
  assert.equal(restored.battle.units[0].currentHP, 2000)
  assert.equal(restored.battle.units[0].treasure, undefined)
  assert.equal(reduce(restored, { type: 'battle', action: { type: 'item', unit: unit.id, item: 'salve' } }), restored)
  saveCampaign({ ...old, phase: 'camp', battle: null, spoilChoices: ['drum', 'provisions', 'pay'] }, 'expedition')
  const camp = loadCampaign('expedition')
  assert.equal(camp.spoilChoices, undefined)
  for (const kind of ['items', 'treasures']) assert.equal(reduce(camp, { type: 'buy', kind, id: 'salve' }), camp)
  assert.equal(reduce(camp, { type: 'equip', officer: unit.id, treasure: 'attack-1' }), camp)
  const assigned = assign(camp, unit.id, 3500)
  saveCampaign(assigned, 'expedition')
  assert.deepEqual(loadCampaign('expedition'), JSON.parse(JSON.stringify(assigned)))
  saveCampaign({...assigned,gold:0,research:{morale:6,spirit:3,physical:1,strategy:2,area:4,weakness:5,healing:1}},'expedition')
  const converted=loadCampaign('expedition')
  assert.deepEqual(converted.research,{})
  assert.equal(converted.gold,2810)
  saveCampaign(converted,'expedition')
  assert.equal(loadCampaign('expedition').gold,2810)
  assert.equal(Object.keys(studies).length,14)
  assert.equal(studies.morale,undefined)
  assert.ok(Object.values(studies).filter(study=>study.group==='전군').length === 2)
  for (const id of ['attack','defense']) assert.equal(reduce(camp,{type:'research',id}),camp)
  const oldResearch={attack:10,defense:2,morale:4,shieldDefense:2}
  saveCampaign({...assigned,gold:100,research:oldResearch},'expedition')
  const refunded=loadCampaign('expedition')
  assert.deepEqual(refunded.research,{shieldDefense:2})
  assert.equal(refunded.gold,100+2350+230+500)
  saveCampaign(refunded,'expedition')
  assert.equal(loadCampaign('expedition').gold,refunded.gold)
  saveCampaign({...assigned,researchTree:undefined,gold:0,research:{capacity:21,still:2,levy:6}},'expedition')
  const migrated = loadCampaign('expedition')
  assert.deepEqual(migrated.research,{capacity:5,capacityII:1,levy:5})
  assert.equal(migrated.gold,420)
  saveCampaign(migrated,'expedition')
  assert.deepEqual(loadCampaign('expedition').research,migrated.research)
  assert.equal(loadCampaign('expedition').gold,420)
  const grown = reduce({ ...assigned, gold: 105 }, { type: 'research', id: 'capacity' })
  const budget = troopBudget(grown)
  saveCampaign(grown, 'expedition')
  const loaded = loadCampaign('expedition')
  assert.equal(troopCapacity(loaded), troopCapacity(assigned) + 400)
  assert.deepEqual(troopBudget(loaded), budget)
  const id = loaded.offers.officers.find(officer => !loaded.roster.includes(officer))
  const recruitment = reduce({ ...loaded, gold: 10000 }, { type: 'buy', kind: 'officers', id })
  assert.deepEqual(troopBudget(recruitment), budget, 'migrated saves must not mint troops on recruitment')

  saveCampaign({ ...loaded, stage: 21, gold: 700, lastClearReward: 1050 }, 'expedition')
  const paid = loadCampaign('expedition')
  assert.equal(paid.gold, 700)
  assert.equal(paid.lastClearReward, 1050)
  const upcoming = reduce(paid, { type: 'deploy' })
  assert.equal(upcoming.stage, 22)
  upcoming.battle.result = 'win'
  const collected = reduce(upcoming, { type: 'collect', rolls: Array(10).fill(0) })
  assert.equal(collected.lastClearReward, expeditionReward(upcoming.battle, 1350))
  assert.equal(collected.gold, 700 + collected.lastClearReward)
})

test('expedition carries full hundreds forward and returns only leftover survivors to reserves', () => {
  let state = reduce(lobby(), { type: 'deploy' })
  const [captain, second] = state.lineup
  state.battle.units.find(unit => unit.id === captain).currentHP = 901
  state.battle.units.find(unit => unit.id === second).currentHP = 0
  state.battle.result = 'win'
  state = reduce(state, { type: 'collect', rolls: Array(13).fill(0) })
  assert.equal(assignedTroops(state, captain), 900)
  assert.equal(assignedTroops(state, second), 0)
  assert.equal(troopBudget(state).reserve, 1)
  state = reduce(state, { type: 'deploy' })
  assert.equal(state.battle.units.find(unit => unit.id === captain).currentHP, 900)
  assert.equal(state.battle.units.some(unit => unit.id === second), false)
})

test('gold only, research limits, discounted reserves and casualty recovery', () => {
  const rewards = expeditionCampaign.stages.map(s => s.reward)
  assert.deepEqual([rewards[0], rewards[2], rewards.at(-1)], [400, 700, 2240])
  const chapterTotals = [0, 0, 0, 0, 0]
  for (const stage of expeditionCampaign.stages) chapterTotals[stage.tier] += stage.reward
  assert.deepEqual(chapterTotals, [4340, 6240, 8240, 10840, 13140])
  const study = id => ({type:'research', id})
  const recruit = count => ({type:'recruitTroops', count})
  const start = lobby()
  assert.equal(reduce(start,study('levy')), start)
  let state = {...start, phase:'camp', gold:10000}
  for (const [index, tier] of tiers.slice(0,4).entries()) {
    for (const id of tier.ids) {
      for (const locked of tiers[index+1].ids) assert.equal(reduce(state,study(locked)),state)
      state = reduce(state,study(id))
      assert.equal(state.research[id],1)
    }
  }
  for (let i=0;i<6;i++) state=reduce(state,study('levy'))
  assert.equal(reduce(state,study('levy')),state)
  assert.equal(reduce(state,study('bogus')),state)
  assert.equal(reduce(state,recruit(-100)),state)
  assert.equal(reduce(state,recruit(150)),state)
  const poor = {...state,gold:3}
  assert.equal(reduce(poor,recruit(100)),poor)
  assert.equal(reduce(poor,study('attack')),poor)
  const funded=reduce(reduce(state,recruit(100)),recruit(1000))
  assert.equal(funded.gold,state.gold-4-35)
  assert.equal(troopBudget(funded).reserve,1100)
  state=reduce(funded,study('medic'))
  assert.equal(reduce(state,study('morale')),state)
  for (const id of tiers[5].ids) assert.equal(reduce(state,study(id)).research[id],1)
  const deployed=reduce(state,{type:'deploy'})
  assert.equal(reduce(deployed,study('attack')),deployed)
  assert.equal(reduce(deployed,recruit(100)),deployed)
  assert.equal(deployed.battle.research.medic,1)
  const captain=deployed.battle.units.find(u=>u.id===state.captain)
  assert.equal(captain.morale,100)
  captain.currentHP=600
  deployed.battle.result='win'
  const collect={type:'collect',rolls:Array(10).fill(0)}
  const won=reduce(deployed,collect)
  assert.equal(won.gold,state.gold+expeditionReward(deployed.battle,rewards[1]))
  assert.equal(won.spoilChoices,undefined)
  assert.equal(won.troopLosses,376)
  assert.equal(troopBudget(won).reserve,1124)
  assert.equal(reduce(won,collect),won)
  assert.equal(createCampaign(true).research,undefined)
})

test('politics reward combines deployed officers, including defeated ones, but excludes guests and enemies', () => {
  const deployed = reduce(lobby(), { type: 'deploy' })
  const allies = deployed.battle.units.filter(unit => unit.side === 'ally' && !unit.guest)
  assert.ok(allies.length > 1)
  allies[0].currentHP = 0
  const politics = allies.reduce((total, unit) => total + battleAttributes(unit)[3], 0)
  const guest = { ...allies[1], id: 'guest', guest: true }
  assert.equal(expeditionReward({ ...deployed.battle, units: [...deployed.battle.units, guest] }, 2000), 2000 + politics)
})
