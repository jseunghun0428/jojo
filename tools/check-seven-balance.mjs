import assert from 'node:assert/strict'
import { campaignReducer, createCampaign } from '../src/campaign.ts'
import { expeditionCampaign } from '../src/expedition.ts'
import { canAttack, forecastAttack, initiativeQueue, movementLimit, playBattle, reachable } from '../src/combat.ts'
import { gridDistance } from '../src/grid.ts'
import { sevenAIPlan } from '../src/seven-combat.ts'

// Independent stage smoke test, not a campaign win-rate estimate: four recommended
// officers, 1,000 troops each, no accumulated rewards, recruitment or casualty carry.
const reduce=(state,action)=>campaignReducer(state,action,expeditionCampaign)
const lobby=reduce(reduce(createCampaign(true),{type:'recommended'}),{type:'confirmDraft'})
const stock={salve:0,tonic:0}
const results=[]
for(const stage of expeditionCampaign.stages) {
  let battle=reduce(stage.number===1 ? lobby : {...lobby,phase:'camp',stage:stage.number-1},{type:'deploy'}).battle
  let actions=0
  while(!battle.result && actions<600 && battle.round<=60) {
    const unit=initiativeQueue(battle)[0]
    assert.ok(unit,stage.name+' missing active unit')
    let action
    if(unit.side==='enemy') action={type:'initiative-ai',unit:unit.id,day:battle.round}
    else {
      const plan=sevenAIPlan(battle,unit)
      if(plan) action={type:'sevenArt',unit:unit.id,art:plan.id,target:plan.aim}
      else {
        const targets=battle.units.filter(u=>u.side!==unit.side && u.currentHP>0)
        const attack=targets.filter(t=>canAttack(unit,t,false,battle.grid)).sort((a,b)=>forecastAttack(battle,unit,b).damage-forecastAttack(battle,unit,a).damage)[0]
        if(attack) action={type:'attack',unit:unit.id,target:attack.id}
        else if(!unit.moved) {
          const positions=reachable(battle,unit,movementLimit(unit)).filter(p=>!p.occupied && p.cost>0)
          positions.sort((a,b)=>Math.min(...targets.map(t=>gridDistance(a,t,battle.grid)))-Math.min(...targets.map(t=>gridDistance(b,t,battle.grid))) || a.cost-b.cost)
          if(positions[0]) action={type:'move',unit:unit.id,to:{x:positions[0].x,y:positions[0].y}}
        }
      }
      action??={type:'wait',unit:unit.id}
    }
    const previous=battle
    battle=playBattle(battle,stock,action,actions+1).battle
    assert.notEqual(battle,previous,`${stage.name}: rejected ${JSON.stringify(action)}`)
    const living=battle.units.filter(u=>u.currentHP>0)
    assert.equal(new Set(living.map(u=>u.x+','+u.y)).size,living.length,stage.name+' overlapping units')
    for(const u of battle.units) {
      assert.ok(Number.isFinite(u.currentHP) && u.currentHP>=0 && u.currentHP<=u.hp,stage.name+' invalid troops')
      assert.ok(Object.values(u.seven.cooldowns).every(n=>Number.isInteger(n) && n>=0 && n<=2),stage.name+' invalid cooldown')
      assert.ok(u.seven.healed<=Math.floor(u.hp*.2),stage.name+' excess healing')
      assert.equal(u.currentMP,0)
    }
    actions++
  }
  results.push({stage:stage.number,name:stage.name,result:battle.result ?? 'limit',rounds:battle.round,actions})
}
console.log(JSON.stringify({scope:'50 independent stages; four recommended officers with 1000 troops, no growth or recruitment. Engineering smoke check, not player win rate.',
  stages:results.length,wins:results.filter(r=>r.result==='win').length,losses:results.filter(r=>r.result==='loss').length,
  limits:results.filter(r=>r.result==='limit').length,results},null,2))
