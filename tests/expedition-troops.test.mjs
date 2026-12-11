import test from 'node:test'
import assert from 'node:assert/strict'
import { campaignReducer, createCampaign, loadCampaign, saveCampaign } from '../src/campaign.ts'
import { assignedTroops, drawSpoils, expeditionCampaign, troopBudget, troopCapacity } from '../src/expedition.ts'

const reduce = (state, action) => campaignReducer(state, action, expeditionCampaign)
const assign = (state, id, count) => reduce(state, { type: 'assignTroops', id, count })
const lobby = () => reduce(reduce(createCampaign(true), { type: 'recommended' }), { type: 'confirmDraft' })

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

test('capacity rewards raise every officer limit by 100 without changing actual or reserve troops', () => {
  let state = { ...lobby(), phase: 'camp', spoilChoices: ['capacity'] }
  assert.ok(drawSpoils([.5, 0, 0]).includes('capacity'))
  const before = troopBudget(state)
  const originalAssignments = { ...state.troopAssignments }
  state = reduce(state, { type: 'claimSpoil', id: 'capacity' })
  assert.equal(troopCapacity(state), 1100)
  assert.deepEqual(troopBudget(state), before)
  assert.deepEqual(state.troopAssignments, originalAssignments)
  const [captain, second] = state.lineup
  assert.equal(assign(state, captain, 1100), state, 'capacity is not a supply of actual troops')
  state = assign(state, second, 900)
  state = assign(state, captain, 1100)
  assert.equal(assignedTroops(state, captain), 1100)
  assert.equal(troopBudget(state).reserve, 0)
  const after = troopBudget(state)
  state = reduce({ ...state, spoilChoices: ['capacity'] }, { type: 'claimSpoil', id: 'capacity' })
  assert.equal(troopCapacity(state), 1200)
  assert.deepEqual(troopBudget(state), after)
  const id = 'guard-1'
  state = reduce({ ...state, gold: 10000, offers: { officers: [id], treasures: [] } }, { type: 'buy', kind: 'officers', id })
  assert.equal(assignedTroops(state, id), 0)
  assert.equal(troopCapacity(state), 1200, 'later recruits use the same upgraded limit')
  assert.equal(troopBudget(state).total, before.total)
  state = reduce(state, { type: 'lineup', id: second })
  state = reduce(state, { type: 'lineup', id })
  assert.equal(assignedTroops(state, id), 100)
  const invalid = assign(state, id, 1300)
  assert.equal(invalid, state)
})

test('recruitment reward adds 1000 actual reserve troops without raising per-officer capacity', () => {
  const state = { ...lobby(), phase: 'camp', spoilChoices: ['levy'] }
  const next = reduce(state, { type: 'claimSpoil', id: 'levy' })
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
  state = reduce({ ...state, battle: { ...state.battle, result: 'win' } }, { type: 'collect', rolls: Array(13).fill(0) })
  assert.deepEqual(state.offers.treasures, [])
  assert.equal(state.spoilChoices.includes('provisions'), false)
  state = reduce(state, { type: 'claimSpoil', id: 'levy' })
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
  assert.equal(new Set(camp.spoilChoices).size, 3)
  assert.equal(camp.spoilChoices.includes('provisions'), false)
  for (const kind of ['items', 'treasures']) assert.equal(reduce(camp, { type: 'buy', kind, id: 'salve' }), camp)
  assert.equal(reduce(camp, { type: 'equip', officer: unit.id, treasure: 'attack-1' }), camp)
  const assigned = assign(camp, unit.id, 3500)
  saveCampaign(assigned, 'expedition')
  assert.deepEqual(loadCampaign('expedition'), JSON.parse(JSON.stringify(assigned)))
  const grown = reduce({ ...assigned, spoilChoices: ['capacity'] }, { type: 'claimSpoil', id: 'capacity' })
  const budget = troopBudget(grown)
  saveCampaign(grown, 'expedition')
  const loaded = loadCampaign('expedition')
  assert.equal(troopCapacity(loaded), troopCapacity(assigned) + 100)
  assert.deepEqual(troopBudget(loaded), budget)
  const id = loaded.offers.officers.find(officer => !loaded.roster.includes(officer))
  const recruitment = reduce({ ...loaded, gold: 10000 }, { type: 'buy', kind: 'officers', id })
  assert.deepEqual(troopBudget(recruitment), budget, 'migrated saves must not mint troops on recruitment')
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
  state = reduce(state, { type: 'claimSpoil', id: state.spoilChoices.find(id => id !== 'levy') })
  state = reduce(state, { type: 'deploy' })
  assert.equal(state.battle.units.find(unit => unit.id === captain).currentHP, 900)
  assert.equal(state.battle.units.some(unit => unit.id === second), false)
})
