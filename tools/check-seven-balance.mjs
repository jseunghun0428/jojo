import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { campaignReducer, createCampaign } from '../src/campaign.ts'
import { expeditionCampaign, troopBudget, troopCapacity, assignedTroops } from '../src/expedition.ts'
import { initiativeQueue } from '../src/combat.ts'
import { sevenAIPlan, sevenTroop } from '../src/seven-combat.ts'
import { moraleBand, sevenClasses } from '../src/seven-abilities.ts'
import { officers, officerById } from '../src/data.ts'
import { studies, tiers, unlockedTier, studyCost, recruitCounts, recruitCost } from '../src/research.ts'

// Reproduce the pre-tuning baseline in this process only.
if(process.argv.includes('--baseline')) Object.assign(sevenClasses.shield,{attack:13,defense:12})
// --baseline predates both the shield change and the late battle adjustment.
const originalPace=process.argv.includes('--baseline') || process.argv.includes('--pre-late')
const reduce=(state,action)=>campaignReducer(state,action,expeditionCampaign)
const teams={
  추천:'조조 관우 하후연 곽가', 균형:'조인 관우 장료 곽가', 방패:'조조 우금 조인 곽가',
  창:'관우 장비 서황 위연', 기병:'조운 마초 장료 하후돈', 노병:'조인 하후연 곽가 순욱',
  책략:'곽가 주유 제갈량 사마의', 회복:'유비 노숙 순욱 조인', 혼합:'조조 관우 장료 하후연',
}
const plans={
  없음:[], 병력:['capacity'], 절반:['capacity','capacity','shieldAttack','shieldDefense','morale'],
  균형:['capacity','capacity','shieldDefense','capacity','crossbowAttack','morale'],
  공격:['shieldAttack','crossbowAttack','capacity','capacity','morale'],
  방어:['capacity','shieldDefense','capacity','crossbowDefense','medic'],
  특화:['crossbowAttack','armyAttack','capacity','crossbowDefense','capacity','spearAttack','armyDefense'],
  군수:['levy','medic','capacity','capacity','capacity','morale'],
}
const presets={
  공격:{traits:['assault','strategist'],arts:['strike','fire']},
  생존:{traits:['insight','medicine'],arts:['heal','defend']},
}
const rows=[], cache=new Map()
function start(team,preset){
  const ids=teams[team].split(' ').map(name=>officers.find(o=>o.name===name).id)
  let state=createCampaign(true)
  for(const id of ids) state=reduce(state,{type:'draft',id})
  const experimental=state.roster.length!==ids.length
  if(experimental) state={...state,roster:ids,lineup:ids}
  state=reduce(reduce(state,{type:'captain',id:ids[0]}),{type:'confirmDraft'})
  assert.deepEqual(state.lineup,ids)
  if(preset) for(const id of ids) {
    state=reduce(state,{type:'abilityLoadout',id,loadout:presets[preset]})
    assert.deepEqual(state.abilityLoadouts[id],presets[preset])
  }
  return {state,experimental}
}
function camp(initial,plan,continuous){
  let state=initial
  const costs={troops:0,hire:0,research:0}
  function pay(action,key){
    const next=reduce(state,action)
    if(next===state) return false
    costs[key]+=state.gold-next.gold
    state=next
    return true
  }
  if(continuous && state.lineup.length<5){
    const id=state.offers.officers.find(id=>state.gold>=officerById[id].price+100)
    if(id && pay({type:'buy',kind:'officers',id},'hire')) assert.equal(assignedTroops(state,id),0)
  }
  const team=state.roster.slice(0,5)
  function refill(){
    const gap=team.length*troopCapacity(state)-troopBudget(state).total
    for(const count of [...recruitCounts].reverse()){
      if(count>Math.ceil(gap/100)*100) continue
      if(pay({type:'recruitTroops',count},'troops')) return true
    }
    return false
  }
  while(refill()) { /* buy in legal batches */ }
  const sequence=plans[plan]
  const budget=plan==='절반'?Math.floor(state.gold/2):state.gold
  for(let i=0;i<200 && sequence.length;i++){
    const current = unlockedTier(state.research)
    const pending = sequence.filter(k => (state.research?.[k] ?? 0) < studies[k].max)
    if (!pending.length) break
    const id = pending.filter(k => tiers.findIndex(t => t.ids.includes(k)) <= current)
      .sort((a,b)=>(state.research?.[a]??0)/sequence.filter(k=>k===a).length-(state.research?.[b]??0)/sequence.filter(k=>k===b).length)[0]
      ?? tiers[current].ids.find(k => !state.research?.[k])
    if(!id) break
    const cost=studyCost(id,state.research?.[id]??0)
    const reserve=id.startsWith('capacity')?recruitCost(400*team.length,state.research?.levy):0
    if(cost+reserve>state.gold || costs.research+cost>budget) break
    assert.ok(pay({type:'research',id},'research'))
    while(refill()) { /* capacity creates no troops */ }
  }
  for(const id of team) if(!state.lineup.includes(id)) state=reduce(state,{type:'lineup',id})
  for(const id of state.lineup){
    const count=Math.min(troopCapacity(state),assignedTroops(state,id)+Math.floor(troopBudget(state).reserve/100)*100)
    if(count) state=reduce(state,{type:'assignTroops',id,count})
  }
  return {state,costs}
}
function fight(state){
  const stage=expeditionCampaign.stages[state.stage-1]
  let battle=state.battle,actions=0,turns=0,waits=0,firstHit=0
  if(originalPace) battle.lateBattle=false
  const morale={ally:{},enemy:{}}
  assert.equal(battle.units.filter(u=>u.side==='enemy').reduce((s,u)=>s+u.hp,0),3000+600*(stage.number-1))
  while(!battle.result && actions<600 && battle.round<=60){
    const unit=initiativeQueue(battle)[0]
    assert.ok(unit,stage.name+' missing active unit')
    const band=moraleBand(unit.morale).name
    if(!unit.moved) turns++
    if(!unit.moved) morale[unit.side][band]=(morale[unit.side][band]??0)+1
    let action
    if(unit.side==='enemy') action={type:'initiative-ai',unit:unit.id,day:battle.round}
    else {
      const plan=sevenAIPlan(battle,unit)
      if(plan?.path.length) action={type:'move',unit:unit.id,to:plan.path.at(-1)}
      else if(plan?.id) action={type:'sevenArt',unit:unit.id,art:plan.id,target:plan.aim}
      else if(plan?.target) action={type:'attack',unit:unit.id,target:plan.target}
      action??={type:'wait',unit:unit.id}
    }
    const previous=battle
    state=reduce(state,{type:'battle',action,seed:actions+1})
    battle=state.battle
    assert.notEqual(battle,previous,stage.name+' rejected '+JSON.stringify(action))
    const actor=battle.units.find(u=>u.id===unit.id)
    if(action.type==='wait' || (action.type==='initiative-ai' && actor.currentHP>0 &&
      actor.stats.attacks===unit.stats.attacks && Object.entries(actor.stats.arts).every(([name,n])=>unit.stats.arts[name]===n))) waits++
    if(!firstHit && battle.units.some(u=>u.currentHP<u.hp)) firstHit=previous.round
    const living=battle.units.filter(u=>u.currentHP>0)
    assert.equal(new Set(living.map(u=>u.x+','+u.y)).size,living.length,stage.name+' overlapping units')
    for(const u of battle.units) {
      assert.ok(Number.isFinite(u.currentHP) && u.currentHP>=0 && u.currentHP<=u.hp,stage.name+' invalid troops')
      assert.ok(Object.values(u.seven.cooldowns).every(n=>Number.isInteger(n) && n>=0 && n<=2),stage.name+' invalid cooldown')
      assert.ok(u.seven.healed<=Math.floor(u.hp*.2),stage.name+' excess healing')
      assert.equal(u.currentMP,0)
      assert.equal(u.hp+u.seven.healed-u.stats.received,u.currentHP)
    }
    actions++
  }
  const units=battle.units.map(u=>({name:u.name,side:u.side,troop:sevenTroop(u),start:u.hp,end:u.currentHP,...u.stats}))
  const loss=side=>{
    const group=units.filter(u=>u.side===side)
    return 1-group.reduce((s,u)=>s+u.end,0)/group.reduce((s,u)=>s+u.start,0)
  }
  return {state,metrics:{stage:stage.number,boss:!!stage.expedition?.chief,result:battle.result??'limit',rounds:battle.round,actions,turns,waits,firstHit,
    allyLoss:loss('ally'),enemyLoss:loss('enemy'),units,morale}}
}
function encounter(state,info,costs){
  state=reduce(state,{type:'deploy'})
  assert.ok(state.battle,JSON.stringify(info))
  const key=JSON.stringify([state.stage,state.lineup,state.captain,state.abilityLoadouts,state.troopAssignments,state.research])
  if(!cache.has(key)) cache.set(key,{...fight(state),sample:cache.size+1})
  const {state:finished,metrics,sample}=cache.get(key)
  const row={...info,...metrics,sample,costs,gold:state.gold,reserve:troopBudget(state).reserve,research:state.research??{},income:0}
  rows.push(row)
  return {state:{...state,battle:finished.battle,clearResult:finished.clearResult},row}
}
const zero={troops:0,hire:0,research:0}
function independent(team,plan,preset){
  console.error('독립',team,plan,preset??'',cache.size)
  const {state,experimental}=start(team,preset)
  let funds=0
  for(const stage of expeditionCampaign.stages){
    const prepared=funds ? camp({...state,phase:'camp',stage:stage.number-1,gold:funds},plan,false) : {state,costs:zero}
    const {row}=encounter(prepared.state,{mode:'independent',team,experimental,plan,preset,funds},prepared.costs)
    if(row.result==='win') row.income=stage.reward
    funds+=stage.reward
  }
}
function campaign(team,plan,seed,preset){
  console.error('연속',team,plan,seed,preset??'',cache.size)
  let {state,experimental}=start(team,preset)
  assert.ok(!experimental)
  let rng=seed,costs=zero
  while(state.phase!=='complete'){
    const result=encounter(state,{mode:'campaign',team,plan,seed,preset},costs)
    state=result.state
    if(result.row.result!=='win'){
      if(state.battle.result==='loss'){
        const retry=reduce(state,{type:'retry'})
        assert.equal(retry.gold,state.gold)
        assert.equal(retry.battle.result,null)
        assert.ok(retry.battle.units.every(u=>!u.stats.dealt))
      }
      break
    }
    const rolls=Array.from({length:10},()=>((rng=(Math.imul(1664525,rng)+1013904223)>>>0)/2**32))
    const next=reduce(state,{type:'collect',rolls})
    result.row.income=next.gold-state.gold
    assert.equal(result.row.income,expeditionCampaign.stages[state.stage-1].reward)
    assert.equal(reduce(next,{type:'collect',rolls}),next)
    state=next
    if(state.phase==='camp') ({state,costs}=camp(state,plan,true))
  }
}
for(const team of Object.keys(teams)) start(team)
for(const plan of Object.keys(plans)) independent('추천',plan)
for(const team of Object.keys(teams)) if(team!=='추천') independent(team,'균형')
for(const preset of Object.keys(presets)) independent('추천','균형',preset)
for(const seed of [7,42]){
  for(const plan of Object.keys(plans)) campaign('추천',plan,seed)
  for(const team of ['균형','방패','노병','혼합']) campaign(team,'균형',seed)
  for(const preset of Object.keys(presets)) campaign('추천','균형',seed,preset)
}
const output=process.argv.slice(2).find(arg=>!arg.startsWith('--'))??'seven-balance.json.local'
writeFileSync(output,JSON.stringify({originalPace,classes:sevenClasses,teams,plans,presets,unique:cache.size,rows}))
console.log(output,cache.size,'unique battles',rows.filter(r=>r.result==='limit').length,'limits')
for(const [name,group] of Object.entries(Object.groupBy(rows,r=>[r.mode,r.team,r.plan,r.seed,r.preset].filter(Boolean).join('/')))){
  const mean=k=>(group.reduce((s,r)=>s+r[k],0)/group.length).toFixed(2)
  console.log(name,group.filter(r=>r.result==='win').length+'/'+group.length,mean('rounds'),mean('allyLoss'),group.at(-1).gold)
}
