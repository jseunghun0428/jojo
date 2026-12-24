import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

// Run the same independent scenarios against two source trees.
const [root = '.', output = 'seven-expansion.json.local'] = process.argv.slice(2)
const moduleAt = name => import(pathToFileURL(resolve(root, 'src', name)).href)
const { campaignReducer, createCampaign, draftCost } = await moduleAt('campaign.ts')
const { expeditionCampaign, troopCapacity } = await moduleAt('expedition.ts')
const { initiativeQueue } = await moduleAt('combat.ts')
const { officerById, officers } = await moduleAt('data.ts')
const reduce = (state, action) => campaignReducer(state, action, expeditionCampaign)
const recommended = reduce(createCampaign(true), { type: 'recommended' })
assert.ok(draftCost(recommended.roster, true) <= 10)
const captainIds = [recommended.captain, recommended.lineup.at(-1)]
assert.notEqual(...captainIds)
const elite = ['조인', '관우', '조운', '하후연', '제갈량'].map(name => officers.find(o => o.name === name).id)
const scenarios = [
  ...captainIds.map(captain => ({ name: 'fixed-' + officerById[captain].name, captain, grown: false })),
  { name: 'elite-progression', captain: captainIds[1], grown: true },
]

const rows = []
const areaArts = new Set(['낙뢰', '열화', '낙석', '격류'])
for (const scenario of scenarios) {
  const opening = reduce(reduce(recommended, { type: 'captain', id: scenario.captain }), { type: 'confirmDraft' })
  assert.equal(opening.draftConfirmed, true)
  for (const stage of expeditionCampaign.stages) {
    const n = stage.number
    const level = Math.min(9, Math.floor((n - 1) / 5))
    const grown = scenario.grown && n >= 6
    const capacityLevel = grown ? Math.min(10, Math.floor((n + 4) / 5)) : level
    const research = { capacity: Math.min(5, capacityLevel), capacityII: Math.max(0, capacityLevel - 5) }
    // Fixed, independent late-stage progression with identical investments on both runs.
    const damageLevel = grown ? Math.min(10, Math.floor(n / 5)) : Math.min(5, Math.floor((n - 1) / 10))
    for (const troop of ['shield', 'spear', 'cavalry', 'crossbow']) {
      research[troop + 'Attack'] = damageLevel
      research[troop + 'Defense'] = damageLevel
    }
    if (grown && n >= 31) {
      research.armyAttack = research.armyDefense = Math.min(5, Math.floor((n - 26) / 4))
    }
    const lineup = grown ? elite : opening.lineup
    const captain = grown ? elite[0] : scenario.captain
    const troops = troopCapacity({ ...opening, research })
    let state = {
      ...opening, research, lineup, captain, roster: grown ? [...new Set([...opening.roster, ...elite])] : opening.roster,
      phase: n === 1 ? 'draft' : 'camp', stage: Math.max(1, n - 1),
      troopAssignments: Object.fromEntries(lineup.map(id => [id, troops])),
      recruited: troops * lineup.length - opening.initialTroops,
    }
    state = reduce(state, { type: 'deploy' })
    assert.equal(state.stage, n)
    assert.ok(state.battle)
    let actions = 0, rejected = 0, confusionSkips = 0, moraleRewards = 0
    const observedMorale = new Map()
    const previousArea = new Set()
    let consecutiveArea = 0, openingArea = 0
    const seed = 10000 * n + 123
    while (!state.battle.result && actions < 600 && state.battle.round <= 60) {
      const unit = initiativeQueue(state.battle)[0]
      assert.ok(unit, 'Missing initiative actor')
      const action = { type: unit.side === 'ally' ? 'ally-ai' : 'initiative-ai', unit: unit.id, day: state.battle.round }
      const next = reduce(state, { type: 'battle', action, seed: seed + actions })
      if (next === state) { rejected++; break }
      const actorAfter = next.battle.units.find(u => u.id === unit.id)
      const usedArea = [...areaArts].some(name => (actorAfter?.stats?.arts[name] ?? 0) > (unit.stats?.arts[name] ?? 0))
      if (usedArea) {
        if (previousArea.has(unit.id)) consecutiveArea++
        if (state.battle.round <= 2) openingArea++
        previousArea.add(unit.id)
      } else if (next.battle.round !== state.battle.round || !actorAfter || actorAfter.done) {
        previousArea.delete(unit.id)
      }
      const previousLog = state.battle.log
      const nextLog = next.battle.log
      let overlap = Math.min(previousLog.length, nextLog.length)
      while (overlap && previousLog.slice(-overlap).some((line, i) => line !== nextLog[i])) overlap--
      for (const line of nextLog.slice(overlap)) {
        if (line.includes('혼란으로 행동 불가')) confusionSkips++
        const reward = line.match(/격파 보상 · 사기 \+(\d+)/)
        if (reward) moraleRewards += Number(reward[1])
      }
      state = next
      actions++
      const live = state.battle.units.filter(u => u.currentHP > 0)
      assert.equal(new Set(live.map(u => u.x + ',' + u.y)).size, live.length, 'Overlapping units')
      for (const u of state.battle.units) {
        if (u.morale !== undefined) observedMorale.set(u.id, Math.min(observedMorale.get(u.id) ?? 100, u.morale))
        assert.ok(Number.isFinite(u.currentHP) && u.currentHP >= 0 && u.currentHP <= u.hp, 'Invalid troops')
        assert.ok(Number.isFinite(u.seven.healed) && u.seven.healed >= 0, 'Invalid healing')
        if (u.stats) assert.equal(u.hp + u.seven.healed - u.stats.received, u.currentHP, 'Troop accounting mismatch')
      }
    }
    const loss = side => {
      const units = state.battle.units.filter(u => u.side === side)
      return 1 - units.reduce((sum, u) => sum + u.currentHP, 0) / units.reduce((sum, u) => sum + u.hp, 0)
    }
    const arts = Object.create(null)
    for (const u of state.battle.units) for (const [name, count] of Object.entries(u.stats?.arts ?? {})) arts[name] = (arts[name] ?? 0) + count
    rows.push({ scenario: scenario.name, captain: officerById[captain].name, stage: n, boss: !!stage.expedition?.chief,
      troops, seed, result: state.battle.result ?? 'limit', rounds: state.battle.round,
      actions, rejected, openingArea, consecutiveArea, confusionSkips, moraleRewards, moraleBelowTen: [...observedMorale.values()].filter(value => value < 10).length, allyLoss: loss('ally'), enemyLoss: loss('enemy'), arts })
    if (n % 10 === 0) console.log(scenario.name, n, 'of', expeditionCampaign.stages.length)
  }
}
writeFileSync(output, JSON.stringify({ team: recommended.lineup.map(id => officerById[id].name), rows }, null, 2))
console.log(output, rows.length, 'battles', rows.filter(r => r.result === 'win').length, 'wins', rows.filter(r => r.result === 'limit').length, 'limits')
