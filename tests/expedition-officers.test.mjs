import { studies } from '../src/research.ts'
import assert from 'node:assert/strict'
import test from 'node:test'
import { campaignReducer, createCampaign, loadCampaign, saveCampaign, currentCampaignStage } from '../src/campaign.ts'
import { isSoldier } from '../src/combat.ts'
import { stageDeployment, terrains } from '../src/data.ts'
import { expeditionCampaign, expeditionOriginalNumbers, legacyExpeditionStage } from '../src/expedition.ts'
import { sevenOfficers, sevenRoleFor } from '../src/seven-abilities.ts'

const reduce = (state, action) => campaignReducer(state, action, expeditionCampaign)
const draft = reduce(createCampaign(true), { type: 'recommended' })
function enter(number) {
  return reduce(number === 1 ? draft : { ...draft, phase: 'camp', stage: number - 1 }, { type: 'deploy' })
}

test('enemy officers start at 1000 each and the total grows by 600 per stage including bosses', () => {
  for (const stage of expeditionCampaign.stages) {
    const enemies = enter(stage.number).battle.units.filter(unit => unit.side === 'enemy')
    if (stage.number === 1) assert.ok(enemies.every(unit => unit.hp === 1000 && unit.currentHP === 1000))
    assert.equal(enemies.reduce((sum, unit) => sum + unit.hp, 0), 3000 + (expeditionOriginalNumbers[stage.number - 1] - 1) * 600)
  }
})

test('all 35 deployments contain only unique named officers on open cells and include the objective', () => {
  assert.equal(expeditionCampaign.stages.length, 35)
  assert.deepEqual(expeditionCampaign.stages.filter(stage => stage.expedition.chief).map(stage => stage.expedition.chief),
    ['파재', '장각', '화웅', '여포', '안량', '원소', '조순', '조조', '학소', '사마의'])
  assert.equal(expeditionCampaign.stages.filter(stage => stage.expedition.approach).length, 10)
  for (const stage of expeditionCampaign.stages) {
    const original = legacyExpeditionStage(expeditionOriginalNumbers[stage.number - 1])
    assert.deepEqual(stage.enemies, original.enemies)
    if (stage.expedition.approach) assert.notDeepEqual(stage.map, original.map)
    const battle = enter(stage.number).battle
    const enemies = battle.units.filter(unit => unit.side === 'enemy')
    assert.deepEqual(enemies.map(unit => unit.name), stage.enemies.map(unit => unit.name))
    assert.equal(new Set(enemies.map(unit => unit.name)).size, enemies.length)
    const occupied = new Set(stageDeployment(stage).map(p => p.x + ',' + p.y))
    for (const unit of enemies) {
      assert.match(unit.name, /^[가-힣]+$/u)
      assert.equal(unit.enemyKind, 'officer')
      assert.equal(isSoldier(unit), false)
      assert.equal(unit.role, sevenRoleFor(unit.name))
      assert.notEqual(terrains[stage.map[unit.y][unit.x]].moveCost, null)
      const cell = unit.x + ',' + unit.y
      assert.ok(!occupied.has(cell), stage.name + ' ' + cell)
      occupied.add(cell)
    }
    assert.deepEqual(battle.objectives, [3, 7, 11, 14, 17, 21, 25, 28, 32, 35].includes(stage.number) ? [enemies[0].name] : undefined)
  }
})

test('loading an old battle converts living and defeated enemies without restarting the turn', t => {
  const state = enter(32)
  delete state.expeditionRouteVersion
  state.stage = 45
  const enemies = state.battle.units.filter(unit => unit.side === 'enemy')
  enemies.forEach((unit, i) => {
    unit.name = i ? '위군병' + (i + 1) : '장합'
    unit.enemyKind = i ? 'soldier' : 'officer'
  })
  enemies[0].currentHP = 77
  enemies[1].currentHP = 0
  enemies[2].x = 4
  state.battle.objectives = ['장합']
  state.battle.round = 3
  state.battle.log = ['위군병2 격파']
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  t.after(() => { if (previous) Object.defineProperty(globalThis, 'localStorage', previous); else delete globalThis.localStorage })
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: () => JSON.stringify(state) } })
  const restored = loadCampaign('expedition').battle
  const after = restored.units.filter(unit => unit.side === 'enemy')
  assert.deepEqual(after.map(unit => unit.name), expeditionCampaign.stages[31].enemies.map(u => u.name))
  assert.deepEqual(after.map(u => [u.id, u.x, u.y, u.currentHP]), enemies.map(u => [u.id, u.x, u.y, u.currentHP]))
  assert.deepEqual(restored.initiative, state.battle.initiative)
  assert.equal(restored.round, 3)
  assert.deepEqual(restored.objectives, ['학소'])
  assert.deepEqual(restored.log, ['왕쌍 격파'])
})

test('all expeditions replace flat enemy bonuses with bounded research based on the leader', () => {
  for (const stage of expeditionCampaign.stages) {
    const { battle } = enter(stage.number)
    const enemies = battle.units.filter(unit => unit.side === 'enemy')
    assert.ok(enemies.every(unit => unit.fieldAttack === 0 && unit.fieldDefense === 0))
    const research = battle.enemyResearch
    assert.deepEqual(battle.research, {})
    if (stage.number < 3) assert.deepEqual(research, {})
    else {
      assert.equal(research[`${sevenOfficers[enemies[0].name].troop}Attack`], stage.tier + 1)
      assert.equal(Object.keys(research).length,1)
      for (const [id, level] of Object.entries(research)) assert.ok(level > 0 && level <= studies[id].max)
    }
  }
  assert.deepEqual(enter(35).battle.enemyResearch, {crossbowAttack:5})
})

test('old camps, removed battles, and completed expeditions continue on the 35-stage route', t => {
  let raw
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  t.after(() => { if (previous) Object.defineProperty(globalThis, 'localStorage', previous); else delete globalThis.localStorage })
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: () => raw, setItem: (_, value) => { raw = value },
  } })
  const loadOld = state => {
    const { expeditionRouteVersion, ...legacy } = state
    raw = JSON.stringify(legacy)
    return loadCampaign('expedition', true)
  }
  const data = expeditionCampaign
  const finalBattle = enter(35)
  finalBattle.battle.result = 'win'
  const completion = reduce(finalBattle, { type: 'collect', rolls: Array(10).fill(0) })
  assert.equal(completion.phase, 'complete')
  assert.equal(loadOld({ ...completion, stage: 50 }).stage, 35)

  for (let oldStage = 1; oldStage <= 49; oldStage++) {
    const camp = loadOld({ ...draft, phase: 'camp', stage: oldStage, gold: 975 })
    const next = reduce(camp, { type: 'deploy' })
    assert.equal(camp.gold, 975)
    assert.equal(expeditionOriginalNumbers[next.stage - 1], expeditionOriginalNumbers.find(n => n > oldStage))
  }

  const removed = legacyExpeditionStage(49)
  const oldBattle = enter(35)
  oldBattle.stage = 49
  oldBattle.battle = campaignReducer({ ...draft, phase: 'camp', stage: 34, legacyExpeditionBattle: 49 },
    { type: 'deploy' }, data).battle
  oldBattle.battle.round = 4
  const resumed = loadOld(oldBattle)
  assert.equal(resumed.stage, 35)
  assert.equal(resumed.battle.round, 4)
  assert.equal(currentCampaignStage(resumed, data).name, '위수 대치')
  assert.ok(saveCampaign(resumed, 'expedition'))
  const reloaded = loadCampaign('expedition', true)
  assert.equal(reloaded.stage, 35)
  assert.equal(reloaded.legacyExpeditionBattle, 49)
  assert.equal(reloaded.battle.round, 4)
  reloaded.battle.result = 'loss'
  const retry = reduce(reloaded, { type: 'retry' })
  assert.equal(retry.battle.round, 1)
  assert.deepEqual(retry.battle.units.filter(unit => unit.side === 'enemy').map(unit => unit.name),
    removed.enemies.map(unit => unit.name))
  retry.battle.result = 'win'
  const camp = reduce(retry, { type: 'collect', rolls: Array(10).fill(0) })
  assert.equal(camp.phase, 'camp')
  assert.equal(camp.stage, 34)
  assert.equal(camp.legacyExpeditionBattle, undefined)
  assert.equal(currentCampaignStage(reduce(camp, { type: 'deploy' }), data).name, '오장원 결전')
})
