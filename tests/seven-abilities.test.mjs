import { readFileSync } from 'node:fs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { hexStep } from '../src/grid.ts'
import { officers } from '../src/data.ts'
import { campaignReducer, createCampaign, loadCampaign, saveCampaign } from '../src/campaign.ts'
import { expeditionCampaign } from '../src/expedition.ts'
import { battleAttributes, canCounter, forecastAttack, forecastExchange, initiativeQueue, movementLimit, reachable, physicalStats, playBattle, resumeInitiativeBattle, startInitiativeBattle, warArtsFor } from '../src/combat.ts'
import { assignedSlots, baseSkills, defaultSevenLoadout, sevenArtCategory, sevenArtDescription, sevenArtKind, sevenArts, sevenClasses, sevenOfficers, signatureId, subArts, subTraits, validSevenLoadout } from '../src/seven-abilities.ts'
import { disruptionChance, addSevenEffect, beginSevenTurn, finishSevenTurn, healSeven, hasTroopAdvantage, lateBattleMultiplier, prepareSevenUnit, sevenAIPlan, sevenArtArea, sevenArtOverlay, sevenArtPreview, sevenArtTargets, sevenDamage, sevenEffect, sevenHit, useSevenArt } from '../src/seven-combat.ts'

const empty = () => ({ traits: [null,null], arts: [null,null] })
function unit(name, side, x, y=3, hp=4000) {
  const result={id:side+'-'+name,name,side,x,y,hp,currentHP:hp,mp:0,currentMP:0,attack:0,defense:0,move:4,range:1,
    role:'lightInfantry',captain:side==='ally',morale:50,moved:false,done:false,enemyKind:'officer'}
  prepareSevenUnit(result,empty())
  return result
}
const arena=(...units)=>({map:Array(8).fill('............'),grid:'hex',units,round:1,result:null,log:[],events:[]})
const reduce=(state,action)=>campaignReducer(state,action,expeditionCampaign)
const lobby=()=>reduce(reduce(createCampaign(true),{type:'recommended'}),{type:'confirmDraft'})
const stock={salve:0,tonic:0}
const step=(battle,action)=>playBattle(battle,stock,action).battle
test('normal attack exchange preview matches hit, counter and remaining troops without changing battle', () => {
  const attacker = unit('관우', 'ally', 2), defender = unit('등무', 'enemy', 3)
  const battle = arena(attacker, defender)
  const before = structuredClone(battle)
  const preview = forecastExchange(battle, attacker, defender)
  assert.deepEqual(battle, before)
  const actual = step(battle, {type:'attack', unit: attacker.id, target: defender.id})
  assert.equal(preview.damage, actual.events[0].impact.damage)
  assert.equal(preview.counterDamage, actual.events[1]?.impact.damage ?? 0)
  assert.equal(preview.attackerRemaining, actual.units.find(u => u.id === attacker.id).currentHP)
  assert.equal(preview.targetRemaining, actual.units.find(u => u.id === defender.id).currentHP)
})
function finishOthers(battle,id) {
  for(let limit=0;limit<20;limit++) {
    const active=initiativeQueue(battle)[0]
    if(!active || active.id===id) return battle
    battle=step(battle,active.side==='enemy' ? {type:'initiative-ai',unit:active.id,day:battle.round} : {type:'wait',unit:active.id})
  }
  assert.fail('initiative did not advance')
}

test('ally AI takes one initiative action and respects side, day and queue',()=>{
  const a=unit('관우','ally',1), b=unit('등무','enemy',2,3,8000)
  const battle=startInitiativeBattle(arena(a,b))
  const action={type:'ally-ai',unit:a.id,day:1}
  assert.equal(step(battle,{...action,day:2}),battle)
  assert.equal(step(battle,{...action,type:'initiative-ai'}),battle)
  const next=step(battle,action)
  assert.ok(next.units[1].currentHP<b.currentHP)
  assert.equal(initiativeQueue(next)[0].id,b.id)
  assert.equal(step(next,action),next)
  assert.equal(step(next,{...action,unit:b.id}),next)
})

test('ally AI finishes a manual move in place and leaves other allies ready',()=>{
  const a=unit('관우','ally',1), b=unit('등무','enemy',7), c=unit('조조','ally',0)
  for(const u of [a,b,c]) delete u.seven
  const battle=step(arena(a,b,c),{type:'move',unit:a.id,to:{x:2,y:3}})
  assert.equal(battle.pendingMove.unit,a.id)
  const action={type:'ally-ai',unit:a.id,day:1}
  const next=step(battle,action)
  assert.equal(next.pendingMove,undefined)
  assert.equal(next.units[0].x,2)
  assert.ok(next.units[0].done)
  assert.ok(!next.units[2].done)
  assert.equal(step(next,action),next)
})

test('every playable officer and all enemy candidates have four-class abilities and valid default slots',()=>{
  const names=new Set([...officers.map(o=>o.name),...expeditionCampaign.stages.flatMap(s=>s.enemies.map(e=>e.name))])
  assert.equal(names.size,129)
  assert.deepEqual(Object.keys(sevenClasses),['shield','spear','cavalry','crossbow'])
  for(const name of names) {
    const officer=sevenOfficers[name]
    assert.ok(officer,name)
    const base=baseSkills(name)
    if(base.traitId) assert.equal(base.trait,subTraits[base.traitId],name)
    else assert.equal(base.trait.name,'없음',name)
    assert.ok(validSevenLoadout(name,defaultSevenLoadout(name)),name)
    assert.ok([1,2].includes(officer.art.cooldown),name)
    assert.ok(!sevenArtDescription(officer.art).includes('기력'))
  }
  for(const art of Object.values(subArts)) assert.ok(art.cooldown>=2,art.name)
})

test('new battles remove old arts and energy, give enemies individual stats, and separate shield defense',()=>{
  const state=reduce(lobby(),{type:'deploy'})
  for(const u of state.battle.units) { assert.equal(u.mp,0); assert.deepEqual(warArtsFor(u),[]); assert.equal(sevenArts(u.name,u.seven).length,['제갈량','장각'].includes(u.name)?13:12) }
  const enemy=state.battle.units.find(u=>u.side==='enemy')
  assert.notDeepEqual(battleAttributes(enemy).slice(0,3),[75,70,75])
  const cao=state.battle.units.find(u=>u.name==='조조' && u.side==='ally')
  assert.equal(cao.role,sevenClasses.cavalry.role)
  assert.ok(sevenArts(cao.name,cao.seven).some(({id})=>id==='charge'))
  const shield=unit('조인','ally',1), spear=unit('관우','enemy',2)
  // Same leadership and troops are achieved using a clone with another class identity.
  const sameShield={...shield,name:'조인'},sameSpear={...shield,name:'관우'}
  assert.ok(physicalStats(sameShield).defense>physicalStats(sameSpear).defense)
  for(const action of [{type:'fire',unit:shield.id,target:spear.id},{type:'warArt',unit:shield.id,target:spear.id,art:'blaze'},
    {type:'item',unit:shield.id,item:'salve'},{type:'extinguish',unit:shield.id,target:shield}]) {
    const b=arena(shield,spear); assert.equal(step(b,action),b)
  }
})

test('cooldowns advance once per owner turn, independently; displayed CD1 skips one owner turn',()=>{
  for(const [name,art,expected] of [['조운','charge',1],['관우','thrust',1],['관우',signatureId('관우'),1]]) {
    const a=unit(name,'ally',1),b=unit('등무','enemy',2,3,8000)
    a.seven.loadout.arts=[subArts[art] ? art : 'thrust','sweep']
    a.facing='left'
    let battle=startInitiativeBattle(arena(a,b))
    assert.equal(initiativeQueue(battle)[0].id,a.id)
    battle=step(battle,{type:'sevenArt',unit:a.id,art,target:{x:b.x,y:b.y}})
    assert.equal(battle.events.find(event=>event.impact).impact.facing,'right')
    assert.equal(battle.units[0].facing,'right')
    assert.equal(battle.units[0].seven.cooldowns[art],expected+1)
    battle=finishOthers(battle,a.id)
    assert.equal(battle.units[0].seven.cooldowns[art],expected)
    const before=JSON.stringify(battle.units[0].seven)
    beginSevenTurn(battle,battle.units[0])
    assert.equal(JSON.stringify(battle.units[0].seven),before)
    assert.equal(battle.units[0].seven.cooldowns.sweep,undefined)
    if(expected) {
      assert.equal(step(battle,{type:'sevenArt',unit:a.id,art,target:{x:b.x,y:b.y}}),battle)
      battle=step(battle,{type:'wait',unit:a.id}); battle=finishOthers(battle,a.id)
      assert.equal(battle.units[0].seven.cooldowns[art],0)
    }
  }
})

test('physical arts gain twice the normal attack force-difference correction',()=>{
  const source=unit('여포','ally',1),target=unit('등무','enemy',2),battle=arena(source,target)
  const normal=sevenDamage(battle,source,target,{school:'physical'})
  const art=sevenDamage(battle,source,target,{school:'physical',power:150,artId:'test'})
  assert.ok(art>normal*1.5)
  assert.ok(battleAttributes(source)[0]>battleAttributes(target)[0]+20)
})

test('art previews match actual damage, including conditional, multi-hit and area signatures',()=>{
  for(const name of ['관우','곽가','하후연','장비','주유','육손','법정','허저']) {
    const source=unit(name,'ally',2),targets=[unit('등무','enemy',3),unit('정원지','enemy',4),unit('고승','enemy',3,4)]
    const battle=arena(source,...targets),id=signatureId(name),aim={x:3,y:3}
    const before=JSON.stringify(battle), preview=sevenArtPreview(battle,source,id,aim)
    assert.ok(preview.length,name)
    assert.equal(JSON.stringify(battle),before,'preview must not mutate live state')
    assert.ok(useSevenArt(battle,source,id,aim),name)
    for(const row of preview) assert.equal(row.damage,4000-battle.units.find(u=>u.id===row.target.id).currentHP,name)
  }
})

test('area arts cap targets at three including fire placement',()=>{
  const source=unit('주유','ally',1),enemies=[unit('등무','enemy',3),unit('정원지','enemy',4),unit('고승','enemy',3,4),unit('팽탈','enemy',2),unit('한충','enemy',3,2)]
  const battle=arena(source,...enemies),id=signatureId(source.name),aim={x:3,y:3}
  assert.equal(sevenArtArea(battle,source,id,aim).length,3)
  assert.ok(useSevenArt(battle,source,id,aim))
  assert.equal(enemies.filter(u=>u.currentHP<4000).length,3)
  assert.equal(battle.burning.length,3)
})

test('healing cannot resurrect or refill the casualty budget with multiple healers',()=>{
  const a=unit('유비','ally',1),b=unit('노숙','ally',2),c=unit('장각','ally',3)
  a.seven.loadout.traits=['medicine',null]
  const battle=arena(a,b,c,unit('등무','enemy',9))
  c.currentHP=400
  for(let i=0;i<20;i++) { healSeven(battle,a,c,8); healSeven(battle,b,c,8) }
  assert.equal(c.seven.healed,800); assert.equal(c.currentHP,1200)
  c.currentHP=0; assert.equal(healSeven(battle,a,c,100),0)
  assert.equal(c.currentHP,0)
})

test('보급은 정치 비례 회복량을 예측하고 누적 20%를 넘겨 출전 병력까지 회복한다',()=>{
  for(const name of ['유비','곽가','노숙']){
    const source=unit(name,'ally',1), target=unit('장각','ally',2)
    const fight=arena(source,target,unit('등무','enemy',9))
    source.seven.loadout={traits:[null,null],arts:['heal',null]}
    target.currentHP=400
    target.seven.healed=1000
    const expected=Math.floor(target.hp*battleAttributes(source)[3]/1000)
    const [preview]=sevenArtPreview(fight,source,'heal',target)
    assert.equal(preview.targetRecovery,expected)
    assert.ok(useSevenArt(fight,source,'heal',target))
    assert.equal(target.currentHP,400+expected)
    assert.equal(target.seven.healed,1000+expected)
    assert.equal(source.stats.healed,expected)
    assert.ok(source.seven.cooldowns.heal>=2)
    source.done=false; source.seven.cooldowns.heal=0
    target.currentHP=target.hp-1
    assert.equal(sevenArtPreview(fight,source,'heal',target)[0].targetRecovery,1)
    assert.ok(useSevenArt(fight,source,'heal',target))
    assert.equal(target.currentHP,target.hp)
    source.done=false; source.seven.cooldowns.heal=0
    target.currentHP=0
    assert.equal(useSevenArt(fight,source,'heal',target),false)
    assert.equal(target.currentHP,0)
  }
})

test('stacked reductions cap at 35%, protection cannot recurse, and 주태 takes lethal damage',()=>{
  const source=unit('정원지','enemy',2),target=unit('손책','ally',3),friend=unit('조홍','ally',4)
  const battle=arena(source,target,friend)
  target.currentHP=1000
  const base=sevenDamage(battle,source,target,{})
  target.seven.loadout.traits=['iron','grit']; friend.seven.loadout.traits=['aide',null]
  addSevenEffect(battle,target,target,'guard',30)
  const reduced=sevenDamage(battle,source,target,{})
  assert.ok(Math.abs(reduced-Math.floor(base*.65))<=1)
  addSevenEffect(battle,friend,target,'protect',30); addSevenEffect(battle,target,friend,'protect',30)
  sevenHit(battle,source,target,1000)
  assert.equal(target.currentHP,300); assert.equal(friend.currentHP,3700)
  const defender=unit('주태','ally',5); battle.units.push(defender)
  sevenHit(battle,source,defender,99999); assert.equal(defender.currentHP,0)
})

test('two-turn root expires at owner action end and grants one owner turn of immunity',()=>{
  const a=unit('문빙','enemy',1),b=unit('손책','ally',2),battle=arena(a,b)
  addSevenEffect(battle,a,b,'pin',1)
  assert.equal(movementLimit(b),0)
  beginSevenTurn(battle,b); finishSevenTurn(battle,b)
  assert.equal(sevenEffect(b,'pin'),1)
  battle.round++; beginSevenTurn(battle,b); finishSevenTurn(battle,b)
  assert.equal(sevenEffect(b,'pin'),0)
  addSevenEffect(battle,a,b,'pin',1); assert.equal(sevenEffect(b,'pin'),0)
  battle.round++; beginSevenTurn(battle,b); finishSevenTurn(battle,b)
  addSevenEffect(battle,a,b,'pin',1); assert.equal(sevenEffect(b,'pin'),1)
})

test('enemy initiative uses equipped arts and reducer leaves the previous nested state untouched',()=>{
  const a=unit('조인','ally',2),b=unit('여포','enemy',3),battle=arena(a,b)
  battle.initiative={order:[b.id,a.id],index:0}; beginSevenTurn(battle,b)
  const before=JSON.stringify(battle)
  const next=step(battle,{type:'initiative-ai',unit:b.id,day:1})
  assert.notEqual(next,battle); assert.equal(JSON.stringify(battle),before)
  assert.ok(next.log.some(s=>s.includes('사용')))
  assert.ok(Object.values(next.units.find(u=>u.id===b.id).seven.cooldowns).some(n=>n>0))
})

test('charges cannot cross blocked routes, breakthrough keeps distinct positions, and traps commit movement',()=>{
  const source=unit('조운','ally',1),a=unit('등무','enemy',2),b=unit('정원지','enemy',3)
  const battle=arena(source,a,b),id=signatureId('조운')
  assert.ok(useSevenArt(battle,source,id,{x:3,y:3}))
  assert.equal(source.x,4)
  assert.equal(new Set(battle.units.map(u=>u.x+','+u.y)).size,3)
  assert.ok(a.currentHP<4000 && b.currentHP<4000)
  const blocked=arena(unit('장료','ally',0,0),unit('등무','enemy',2,0))
  blocked.map=['.W.']
  assert.deepEqual(sevenArtTargets(blocked,blocked.units[0],signatureId('장료')),[])
  const trapped=arena(unit('관우','ally',1),unit('정욱','enemy',6))
  trapped.sevenTraps=[{x:2,y:3,source:trapped.units[1].id,side:'enemy'}]
  const next=step(trapped,{type:'move',unit:trapped.units[0].id,to:{x:2,y:3}})
  assert.ok(next.units[0].currentHP<4000)
  assert.equal(next.units[1].stats.trap,4000-next.units[0].currentHP)
  assert.equal(next.pendingMove,undefined)
  assert.equal(next.sevenTraps.length,0)
  assert.deepEqual(next.events, [
    { move: { unit: trapped.units[0].id, path: [{ x: 1, y: 3 }, { x: 2, y: 3 }] } },
    { pin: [trapped.units[0].id] },
  ])
  assert.equal(step(next,{type:'cancel-move',unit:next.units[0].id}),next)
  assert.equal(trapped.sevenTraps.length,1,'previous state must retain its trap')
})

test('a lethal movement trap advances initiative and old saves recover without skipping the next turn',()=>{
  const mover=unit('관우','ally',1), next=unit('조조','ally',4), caster=unit('정욱','enemy',6)
  mover.captain=false
  mover.currentHP=1
  next.seven.loadout.arts=['defend',null]
  const battle=arena(mover,next,caster)
  battle.initiative={order:[mover.id,next.id,caster.id],index:0}
  battle.sevenTraps=[{x:2,y:3,source:caster.id,side:'enemy'}]
  const old=structuredClone(battle)
  old.units[0].currentHP=0
  old.sevenTraps=[]
  resumeInitiativeBattle(old)
  const moved=step(battle,{type:'move',unit:mover.id,to:{x:2,y:3}})
  assert.equal(moved.units[2].stats.trap,1)
  assert.equal(moved.units[2].stats.kills,1)
  for(const state of [old,moved]){
    assert.equal(state.units[0].currentHP,0)
    assert.equal(state.pendingMove,undefined)
    assert.equal(state.initiative.index,1)
    assert.equal(state.units[1].seven.turn,1)
    const cast=step(state,{type:'sevenArt',unit:next.id,art:'defend',target:{x:4,y:3}})
    assert.equal(cast.initiative.index,2)
    assert.ok(cast.units[1].seven.cooldowns.defend)
  }
})

test('saves preserve morale, effects, healing budget and traits; legacy battles migrate in place',t=>{
  const storage=new Map(), previous=Object.getOwnPropertyDescriptor(globalThis,'localStorage')
  t.after(()=>{if(previous) Object.defineProperty(globalThis,'localStorage',previous); else delete globalThis.localStorage})
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)}})
  const state=reduce(lobby(),{type:'deploy'}),active=initiativeQueue(state.battle)[0]
  active.morale=45; active.seven.healed=123
  addSevenEffect(state.battle,active,active,'guard',15)
  const expected=structuredClone(active.seven)
  saveCampaign(state,'expedition')
  const restored=loadCampaign('expedition').battle.units.find(u=>u.id===active.id)
  assert.deepEqual(restored.seven,expected)
  assert.equal(restored.morale,45)
  for(const u of state.battle.units) delete u.seven
  const hp=state.battle.units.map(u=>u.currentHP), positions=state.battle.units.map(u=>[u.x,u.y])
  saveCampaign(state,'expedition')
  const migrated=loadCampaign('expedition')
  assert.deepEqual(migrated.battle.units.map(u=>u.currentHP),hp)
  assert.deepEqual(migrated.battle.units.map(u=>[u.x,u.y]),positions)
  assert.ok(migrated.battle.units.every(u=>u.seven && u.mp===0))
})

test('retired art studies do not modify damage even in a legacy battle',()=>{
  const source=unit('주유','ally',2), target=unit('정원지','enemy',3)
  const battle=arena(source,target)
  const hit=(artId,targets=1)=>sevenDamage(battle,source,target,{artId,targets,school:'strategy'})
  const id=signatureId(source.name)
  const base=hit(id), normal=sevenDamage(battle,source,target)
  battle.research={strategy:5,area:5,weakness:5}
  assert.equal(sevenDamage(battle,source,target),normal)
  assert.equal(hit(id),hit('fire'))
  assert.equal(hit(id),base)
  assert.equal(hit(id,2),base)
  target.seven.effects.push({kind:'move',value:-1,until:1,source:source.id})
  assert.equal(hit(id,2),base)
  const physical=()=>sevenDamage(battle,source,target,{artId:'strike',school:'physical'})
  battle.research={}
  const before=physical()
  battle.research={physical:5}
  assert.equal(physical(),before)
})

test('research applies to allies, healing keeps its cap and retired studies do not modify defense or healing',()=>{
  const ally=unit('조인','ally',2), enemy=unit('정원지','enemy',3)
  const b=arena(ally,enemy)
  const attack=()=>sevenDamage(b,ally,enemy)
  const incoming=()=>sevenDamage(b,enemy,ally)
  const base=attack(), damage=incoming()
  b.research={spearAttack:10,shieldAttack:10,shieldDefense:10,defense:10,attack:10}
  assert.ok(Math.abs(attack()/base-1.5)<.01)
  assert.ok(Math.abs(incoming()/damage-.7)<.01)
  b.research.armyAttack=5
  b.research.armyDefense=5
  assert.ok(Math.abs(attack()/base-1.75)<.01)
  assert.ok(Math.abs(incoming()/damage-.55)<.01)
  b.research={}
  const art=()=>sevenDamage(b,enemy,ally,{artId:'strike',school:'physical'})
  const before=art()
  b.research={spirit:5,healing:5}
  assert.equal(art(),before)
  assert.equal(incoming(),damage)
  ally.currentHP=1000
  assert.equal(healSeven(b,ally,ally,10),Math.floor(400*(1+(battleAttributes(ally)[3]-70)*.01)))
  assert.equal(healSeven(b,ally,ally,10),Math.floor(400*(1+(battleAttributes(ally)[3]-70)*.01)))
  ally.seven.loadout.arts=['defend',null]
  assert.ok(useSevenArt(b,ally,'defend',ally))
  assert.equal(ally.morale,50)
  assert.equal(useSevenArt(b,ally,'defend',ally),false)
  assert.equal(ally.morale,50)
})

test('enemy studies use the same damage rules without buffing the player',()=>{
  const ally=unit('조인','ally',2), enemy=unit('정원지','enemy',3)
  const b=arena(ally,enemy)
  const strike=(attacker,defender)=>sevenDamage(b,attacker,defender,{artId:'strike',school:'physical'})
  const incoming=strike(enemy,ally), outgoing=strike(ally,enemy)
  b.enemyResearch={attack:4,physical:4,defense:4,spearAttack:4,spearDefense:4}
  assert.ok(Math.abs(strike(enemy,ally)/incoming-1.2)<.01)
  assert.ok(Math.abs(strike(ally,enemy)/outgoing-.88)<.01)
  b.research={shieldAttack:1}
  assert.ok(Math.abs(strike(ally,enemy)/outgoing-.88*1.05)<.01)
  assert.ok(Math.abs(strike(enemy,ally)/incoming-1.2)<.01)
})

test('high morale never triggers a second attacker and cooperate boosts the user’s physical attacks',()=>{
  const source=unit('조조','ally',2), target=unit('정원지','enemy',3), friend=unit('하후연','ally',3,2)
  source.morale=60
  const b=arena(source,target,friend)
  const hit=()=>sevenDamage(b,source,target,{})
  const base=hit(), art=sevenDamage(b,source,target,{artId:'strike'})
  source.seven.loadout.traits=['cooperate',null]
  const boosted=hit()
  assert.ok(Math.abs(boosted/base-1.15)<.01)
  assert.ok(sevenDamage(b,source,target,{artId:'strike'})>art)
  const after=step(b,{type:'attack',unit:source.id,target:target.id})
  assert.equal(after.units[0].morale,60)
  assert.equal(after.units[1].currentHP,target.hp-boosted)
  assert.ok(after.events.some(e=>e.impact?.kind==='counter'))
  friend.x=1
  assert.equal(hit(),base)
})

test('morale tiers change direct damage on both sides at exact boundaries',()=>{
  const a=unit('관우','ally',2), b=unit('관우','enemy',3), fight=arena(a,b)
  const hit=()=>sevenDamage(fight,a,b,{school:'strategy',artId:'fire'})
  for(const [value,dealt,taken] of [[0,270,315],[20,270,315],[21,285,300],[40,285,300],[41,300,300],[60,300,300],[61,315,300],[80,315,300],[81,330,285],[100,330,285]]){
    a.morale=value; b.morale=50
    assert.equal(hit(),dealt)
    a.morale=50; b.morale=value
    assert.equal(hit(),taken)
  }
})

test('threshold morale losses happen once each, including a single hit crossing both',()=>{
  const a=unit('조인','ally',2), b=unit('정원지','enemy',3), fight=arena(a,b)
  sevenHit(fight,b,a,2000)
  assert.equal(a.morale,40)
  healSeven(fight,a,a,10)
  sevenHit(fight,b,a,400)
  assert.equal(a.morale,40)
  sevenHit(fight,b,a,1000)
  assert.equal(a.morale,30)
  sevenHit(fight,a,b,3000)
  assert.equal(b.morale,30)
  healSeven(fight,b,b,10)
  sevenHit(fight,a,b,400)
  assert.equal(b.morale,30)
})

test('kill, casualty, discipline, waiting and elated recovery apply without free daily morale',()=>{
  const a=unit('배원소','ally',2), b=unit('정원지','enemy',3), c=unit('유벽','enemy',5)
  const fight=arena(a,b,c)
  a.seven.loadout.traits=['elated','order']
  a.currentHP=c.currentHP=3000
  beginSevenTurn(fight,a)
  assert.equal(a.morale,50)
  sevenHit(fight,a,b,4000)
  assert.deepEqual([a.morale,a.currentHP,c.morale,c.currentHP],[65,3120,45,3000])
  sevenHit(fight,c,a,1320)
  assert.equal(a.morale,60)
  finishSevenTurn(fight,a,true)
  assert.equal(a.morale,65)
  const alone=unit('관우','ally',1), foe=unit('관우','enemy',6)
  const start=startInitiativeBattle(arena(alone,foe))
  const waited=step(start,{type:'wait',unit:alone.id})
  const next=step(waited,{type:'initiative-ai',unit:foe.id,day:1})
  assert.equal(next.round,2)
  assert.equal(next.units[0].morale,55)
})

test('고유 특기 제거 후 개전·피격 효과와 부손의 약화 보너스가 발동하지 않는다',()=>{
  const leader=unit('장막','ally',1), ally=unit('초선','ally',2), foe=unit('부손','enemy',3)
  const fight=arena(leader,ally,foe)
  beginSevenTurn(fight,leader)
  assert.equal(sevenEffect(ally,'defense'),0)
  sevenHit(fight,foe,ally,2000)
  assert.equal(sevenEffect(foe,'attack'),0)
  assert.ok(useSevenArt(fight,foe,signatureId(foe.name),ally))
  assert.equal(ally.morale,29)
  assert.equal(ally.seven.effects.find(e=>e.source===foe.id && e.kind==='defense').value,-10)
})

test('all catalog entries resolve, every art casts and agrees with preview',()=>{
  assert.deepEqual([sevenOfficers,subTraits,subArts].map(x=>Object.keys(x).length),[137,35,36])
  for(const trait of Object.values(subTraits)) assert.ok(trait.description)
  const rows=Object.entries(sevenOfficers).map(([name,o])=>[name,signatureId(name),o.art])
  for(const [id,art] of Object.entries(subArts))
    rows.push([Object.keys(sevenOfficers).find(n=>!art.troop || sevenOfficers[n].troop===art.troop),id,art])
  for(const [name,id,art] of rows) {
    assert.ok(validSevenLoadout(name,defaultSevenLoadout(name)))
    assert.ok([1,2].includes(art.cooldown) && sevenArtDescription(art))
    const a=unit(name,'ally',3), b=unit('조조','enemy',4), c=unit('유비','ally',2)
    if(subArts[id]) a.seven.loadout.arts[0]=id
    const fight=arena(a,b,c)
    fight.map[3]='...fr.......'
    fight.burning=[{x:3,y:3,round:1}]
    a.currentHP=c.currentHP=3000
    const aim=sevenArtTargets(fight,a,id)[0]
    assert.ok(aim,id)
    const preview=sevenArtPreview(fight,a,id,aim)
    assert.ok(preview.length<=(art.maxTargets??1))
    assert.ok(useSevenArt(fight,a,id,aim,()=>99),id)
    assert.equal(a.seven.cooldowns[id],art.cooldown)
    for(const row of preview) if(art.power) assert.equal(row.damage,row.target.hp-row.target.currentHP,id)
  }
})

test('맹공은 물리 공격에만 적용되고 추격은 적 병력이 절반일 때부터 적용된다',()=>{
  const a=unit('관우','ally',3), b=unit('조조','enemy',4)
  const fight=arena(a,b)
  for(const hp of [2001,2000]){
    b.currentHP=hp
    for(const school of ['physical','strategy']){
      const hit=()=>sevenDamage(fight,a,b,{school})
      a.seven.loadout.traits=[null,null]
      const base=hit()
      a.seven.loadout.traits=['assault',null]
      assert.equal(hit()>base,school==='physical')
      a.seven.loadout.traits=['pursuit',null]
      assert.equal(hit()>base,hp<=b.hp/2)
    }
  }
})

test('statistics use actual casualties, keep shares disjoint and survive campaign storage',t=>{
  const a=unit('관우','ally',3), b=unit('조조','enemy',4), c=unit('유비','enemy',5)
  const fight=arena(a,b,c)
  addSevenEffect(fight,c,b,'protect',30)
  c.currentHP=20
  sevenHit(fight,a,b,1000,false,'physical')
  assert.equal(a.stats.physical,720)
  assert.equal(c.stats.shared,20)
  assert.equal(a.stats.kills,1)
  assert.equal(healSeven(fight,b,b,40),700)
  assert.equal(b.stats.healed,700)
  const before=structuredClone(fight)
  sevenArtPreview(fight,a,signatureId(a.name),b)
  assert.deepEqual(fight,before)
  const state=reduce(lobby(),{type:'deploy'})
  const u=state.battle.units[0], v=state.battle.units.find(x=>x.side!==u.side)
  sevenHit(state.battle,u,v,99999,true,'fire')
  assert.equal(u.stats.fire,v.hp)
  const storage=new Map()
  const old=globalThis.localStorage
  globalThis.localStorage={getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)}
  t.after(()=>{globalThis.localStorage=old})
  saveCampaign(state,'expedition')
  assert.deepEqual(loadCampaign('expedition').battle.units[0].stats,u.stats)
  state.battle.result='loss'
  assert.equal(reduce(state,{type:'retry'}).battle.units[0].stats.dealt,0)
})

test('planning respects hidden traps and leaves statistics and positions intact',()=>{
  const a=unit('하후연','ally',2), b=unit('조조','enemy',6), fight=arena(a,b)
  b.currentHP=10
  const initial=structuredClone(fight)
  const choice=sevenAIPlan(fight,a)
  assert.ok(choice.path.length && (choice.target || choice.id))
  assert.deepEqual(fight,initial)
  fight.sevenTraps=[{...choice.path[0],source:b.id,side:'enemy'}]
  assert.deepEqual(sevenAIPlan(fight,a),choice)
})

test('catalogs agree with registered names, passive text, cooldown and range',()=>{
  const catalog=name=>readFileSync(new URL('../'+name+'-목록.md',import.meta.url),'utf8')
  const traits=catalog('특기'), arts=catalog('전법'), strategies=catalog('책략')
  for(const name of Object.keys(sevenOfficers)){
    const o=baseSkills(name)
    assert.ok(traits.includes([name,o.traitId?'공용':'미배정',o.trait.name].join(' | ')),name)
    if(!o.traitId) assert.equal(o.trait.name,'없음',name)
  }
  for(const t of Object.values(subTraits)) assert.ok(traits.includes(t.name+' | '+t.description),t.name)
  const entries=new Map()
  for(const name of Object.keys(sevenOfficers)) {
    for(const {id,art} of sevenArts(name,{ranked:true,loadout:assignedSlots(name,1)})) entries.set(id,art)
  }
  assert.equal(entries.size,28)
  for(const art of entries.values()) {
    const isStrategy=sevenArtCategory(art)==='책략'
    const fields=(isStrategy?strategies:arts).split(/\r?\n/).map(line=>line.split('|').map(x=>x.trim()))
    const row=fields.find(cells=>cells.includes(art.name))
    assert.ok(row,art.name)
    assert.ok(row.includes(String(art.moraleCost)) || row.includes(art.moraleCost+'점'),art.name+' morale cost')
    assert.ok(row.includes(art.troopRange?'병종 사거리':art.range+'hex'),art.name+' range')
  }
})

test('direct forecasts include lethal damage and actual redirected troops',()=>{
  const a=unit('관우','ally',2), b=unit('조조','enemy',3), c=unit('유비','enemy',4)
  const fight=arena(a,b,c)
  addSevenEffect(fight,c,b,'protect',30)
  const predicted=forecastAttack(fight,a,b)
  assert.equal(a.stats.dealt,0)
  const [source,target,guard]=step(fight,{type:'attack',unit:a.id,target:b.id}).units
  assert.equal(target.stats.received,predicted.damage)
  assert.equal(source.stats.dealt,predicted.damage+guard.stats.shared)
  assert.equal(source.stats.attacks,1)
  const survivor=unit('주태','enemy',3)
  survivor.currentHP=2
  assert.equal(forecastAttack(arena(a,survivor),a,survivor).damage,2)
  assert.equal(survivor.seven.survived,false)
})

test('fire ticks credit the caster, extinguish removes tiles, blocked pushes include collision',()=>{
  const a=unit('주유','ally',2), b=unit('조조','enemy',3)
  const fight=arena(a,b)
  fight.initiative={order:[a.id,b.id],index:0}
  a.seven.loadout.arts=['fire','extinguish']
  const burned=step(fight,{type:'sevenArt',unit:a.id,art:'fire',target:b})
  const [caster,target]=burned.units
  assert.ok(caster.stats.fire>0 && caster.stats.strategy>0)
  assert.equal(caster.stats.dealt,target.stats.received)
  assert.equal(burned.burning?.length ?? 0,0)
  assert.equal(sevenEffect(target,'burn'),5)
  fight.burning=[{x:b.x,y:b.y,round:fight.round}]
  assert.ok(useSevenArt(fight,a,'extinguish',b))
  assert.equal(fight.burning.length,0)
  const p=unit('마초','ally',2), t=unit('조조','enemy',3)
  const wall=arena(p,t)
  wall.map[3]='....W.......'
  const preview=sevenArtPreview(wall,p,signatureId('마초'),t)[0]
  assert.ok(useSevenArt(wall,p,signatureId('마초'),t))
  assert.equal(t.x,3)
  assert.equal(p.stats.physical,preview.damage)
  assert.equal(t.stats.received,p.stats.physical)
})

test('only the 10 late regular stages accelerate, starting on day eight',()=>{
  const stages=[]
  for(const stage of expeditionCampaign.stages) {
    const state=stage.number===1 ? lobby() : {...lobby(),phase:'camp',stage:stage.number-1}
    const {battle}=reduce(state,{type:'deploy'})
    const applies=stage.tier>=3 && !stage.expedition.chief
    if(battle.lateBattle) stages.push(stage.number)
    for(const [round,factor] of [[1,1],[7,1],[8,1.7],[9,2.4],[10,3.1],[11,3.5],[30,3.5]]) {
      battle.round=round
      assert.equal(lateBattleMultiplier(battle),applies ? factor : 1,stage.name)
    }
  }
  assert.equal(stages.length,10)
})

test('late battle tempo is symmetric, forecasts agree, and healing and residual fire stay fixed',()=>{
  const a=unit('관우','ally',2),b=unit('관우','enemy',3)
  const battle=arena(a,b)
  battle.round=11
  const contexts=[{},{counter:true},{artId:'strike',school:'physical'},{artId:'fire',school:'strategy'}]
  for(const ctx of contexts){
    const base=sevenDamage(battle,a,b,ctx)
    const late={...battle,lateBattle:true}
    const boosted=sevenDamage(late,a,b,ctx)
    assert.ok(Math.abs(boosted-base*3.5)<4)
    assert.equal(boosted,sevenDamage(late,b,a,ctx))
    assert.equal(sevenDamage({...late,objectives:[b.name]},a,b,ctx),base)
  }
  battle.lateBattle=true
  const prediction=forecastAttack(battle,a,b)
  assert.equal(step(battle,{type:'attack',unit:a.id,target:b.id}).units[1].stats.received,prediction.damage)
  a.currentHP=3000
  assert.equal(healSeven(battle,a,a,10),Math.floor(400*(1+(battleAttributes(a)[3]-70)*.01)))
  battle.initiative={order:[a.id,b.id],index:0}
  battle.burning=[{x:b.x,y:b.y,round:11,source:a.id}]
  assert.equal(step(battle,{type:'wait',unit:a.id}).units[0].stats.fire,200)
})

test('late battle pace survives saves and old in-progress battles keep their original rules',t=>{
  const storage=new Map(), previous=Object.getOwnPropertyDescriptor(globalThis,'localStorage')
  t.after(()=>{if(previous) Object.defineProperty(globalThis,'localStorage',previous); else delete globalThis.localStorage})
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)}})
  const state=reduce({...lobby(),phase:'camp',stage:21},{type:'deploy'})
  state.battle.round=9
  saveCampaign(state,'expedition')
  assert.equal(lateBattleMultiplier(loadCampaign('expedition').battle),2.4)
  delete state.battle.lateBattle
  saveCampaign(state,'expedition')
  const old=loadCampaign('expedition')
  assert.equal(lateBattleMultiplier(old.battle),1)
  old.battle.result='loss'
  const retry=reduce(old,{type:'retry'})
  assert.equal(retry.battle.lateBattle,true)
  assert.equal(lateBattleMultiplier(retry.battle),1)
})

test('강격과 연격은 단일 대상, 난사는 중심과 인접 여섯 칸을 공격한다',()=>{
  for(const [id,name,power,hits] of [['strike','강격',120,1],['thrust','연격',60,2],['volley','난사',45,1]]){
    const art=subArts[id]
    assert.deepEqual([art.name,art.power,art.hits??1],[name,power,hits])
    assert.ok(sevenArtDescription(art).includes(art.troopRange ? "병종 사거리" : `사거리 ${art.range}hex`))
    if(id==='volley') assert.match(sevenArtDescription(art),/범위 2hex/)
    else assert.doesNotMatch(sevenArtDescription(art),/범위 [01]hex/)
    const a=unit(id==='volley'?'황충':id==='strike'?'조인':'손책','ally',id==='volley'?2:3)
    const b=unit('조조','enemy',4)
    a.seven.ranked=true
    const ring=['유비','관우','장비','조운','곽가','장료'].map((n,i)=>{
      const p=hexStep(b,i)
      return unit(n,'enemy',p.x,p.y)
    })
    const far=unit('하후연','enemy',6)
    const fight=arena(a,b,...(id==='volley'?ring:[]),far)
    const preview=sevenArtPreview(fight,a,id,b)
    assert.equal(preview.length,id==='volley'?7:1,id)
    assert.ok(useSevenArt(fight,a,id,b))
    const impacts=fight.events.filter(event=>'impact' in event)
    assert.equal(impacts.length,1,id)
    assert.equal(impacts[0].impact.artId,id)
    assert.equal(impacts[0].impact.target,b.id)
    for(const row of preview) assert.ok(row.damage>0 && row.damage===row.target.hp-row.target.currentHP)
    assert.equal(far.hp,far.currentHP)
    if(id==='thrust') assert.ok(ring.every(u=>u.hp===u.currentHP))
  }
})

test('교란은 즉시 반격을 막고 다음 행동 두 번을 생략하며 재사용까지 두 턴이 걸린다',()=>{
  const a=unit('관우','ally',1), b=unit('등무','enemy',2)
  a.seven.loadout.arts[0]='disrupt'
  const fight=startInitiativeBattle(arena(a,b))
  assert.equal(forecastAttack(fight,a,b).counter,true)
  const trial=structuredClone(fight)
  const [caster,target]=trial.units
  assert.ok(useSevenArt(trial,caster,'disrupt',target,()=>0))
  assert.equal(caster.seven.cooldowns.disrupt,2)
  assert.equal(forecastAttack(trial,caster,target).counter,false)
  assert.equal(movementLimit(target),0)
  assert.equal(sevenAIPlan(trial,target),undefined)
  const next=step(fight,{type:'sevenArt',unit:a.id,art:'disrupt',target:{x:b.x,y:b.y}})
  assert.equal(next.round,2)
  assert.equal(initiativeQueue(next)[0].id,a.id)
  assert.equal(next.units[1].morale,b.morale)
  assert.equal(sevenEffect(next.units[1],'confusion'),1)
  assert.equal(forecastAttack(next,...next.units).counter,false)
  assert.equal(next.units[0].seven.cooldowns.disrupt,1)
  const third=step(next,{type:'wait',unit:a.id})
  assert.equal(third.round,3)
  assert.equal(sevenEffect(third.units[1],'confusion'),0)
  assert.equal(forecastAttack(third,...third.units).counter,true)
  assert.equal(initiativeQueue(step(third,{type:'wait',unit:a.id}))[0].id,b.id)
})

test('기본 원정 병종별 평지 이동력과 숲 이동 비용',()=>{
  for(const [name,limit] of [['조인',2],['관우',3],['조운',4],['하후연',2]]){
    const a=unit(name,'ally',0,0), fight=arena(a)
    assert.equal(movementLimit(a),limit)
    fight.map=['.f..........']
    assert.equal(Math.max(...reachable(fight,a,limit).map(p=>p.x)),limit-1)
  }
})

test('양측 모두 적 옆에서 이동을 멈추고 아군을 통과해 돌파할 수 없다',()=>{
  for(const side of ['ally','enemy']){
    const a=unit('조운',side,1,0), b=unit('등무',side==='ally'?'enemy':'ally',3,1)
    const fight=arena(a,b)
    fight.map=['.........','WWW.WWWWW']
    const canReach=x=>reachable(fight,a,movementLimit(a)).some(p=>p.x===x && p.y===0 && !p.occupied)
    assert.ok(canReach(3) && !canReach(4))
    if(side==='ally'){
      assert.equal(step(fight,{type:'move',unit:a.id,to:{x:4,y:0}}),fight)
      const moved=step(fight,{type:'move',unit:a.id,to:{x:3,y:0}})
      assert.equal(moved.units[0].x,3)
      assert.equal(moved.units[0].done,false)
    }
    a.x=3
    assert.ok(canReach(0) && canReach(4) && !canReach(5))
    a.x=1
    fight.units.push(unit('관우',side,3,0))
    assert.ok(!canReach(4))
    b.currentHP=0
    assert.ok(canReach(5))
  }
})

test('교란의 지력 차 보정, 상하한, 미리보기와 실제 판정 경계',()=>{
  assert.deepEqual([10,50,70,90,100].map(int=>disruptionChance(int,70)),[10,30,50,70,80])
  assert.equal(disruptionChance(100,10),90)
  for(const side of ['ally','enemy']){
    const caster=unit('서서',side,1), target=unit('관우',side==='ally'?'enemy':'ally',2)
    caster.seven.ranked=true
    const fight=arena(caster,target)
    const chance=disruptionChance(battleAttributes(caster)[1],battleAttributes(target)[1])
    assert.equal(sevenArtPreview(fight,caster,'disrupt',target)[0].chance,chance)
    assert.equal(sevenEffect(target,'confusion'),0)
    for(const success of [true,false]){
      const sim=structuredClone(fight), [a,b]=sim.units
      assert.ok(useSevenArt(sim,a,'disrupt',b,()=>success?chance-.01:chance))
      assert.equal(!!sevenEffect(b,'confusion'),success)
      assert.deepEqual(sim.events, success ? [{ confusion: [b.id] }] : [])
      assert.equal(a.seven.cooldowns.disrupt,undefined)
      assert.equal(a.morale,30)
      assert.equal(a.done,true)
      assert.ok(sim.log.some(line=>line.includes(success?'혼란 성공':'혼란 실패')))
    }
    for (const immune of [false, true]) {
      const sim=structuredClone(fight), [a,b]=sim.units
      if (immune) b.seven.statusImmuneUntil={ confusion: b.seven.turn }
      else addSevenEffect(sim,a,b,'confusion',1)
      assert.ok(useSevenArt(sim,a,'disrupt',b,()=>0))
      assert.deepEqual(sim.events, [])
    }
  }
})

test('강화·약화·상태이상은 2턴, 침착으로 단축한 저지는 1턴 유지된다',()=>{
  const a=unit('관우','ally',1), b=unit('등무','enemy',2), fight=arena(a,b)
  b.seven.loadout.traits[0]='calm'
  const effects=['move','attack','defense','noCounter','mark','link']
  for(const kind of effects) addSevenEffect(fight,a,b,kind,['move','attack','defense'].includes(kind)?-1:1)
  addSevenEffect(fight,a,b,'pin',1)
  addSevenEffect(fight,b,b,'guard',10)
  assert.equal(sevenEffect(b,'pin'),1)
  beginSevenTurn(fight,b); finishSevenTurn(fight,b)
  assert.equal(sevenEffect(b,'pin'),0)
  assert.equal(sevenEffect(b,'guard'),10)
  for(const kind of effects) assert.notEqual(sevenEffect(b,kind),0)
  addSevenEffect(fight,a,b,'move',-1)
  fight.round++; beginSevenTurn(fight,b); finishSevenTurn(fight,b)
  assert.deepEqual(b.seven.effects.map(e=>e.kind),['move'])
  fight.round++; beginSevenTurn(fight,b); finishSevenTurn(fight,b)
  assert.equal(b.seven.effects.length,0)
})

test('혼란 중 방어력 10% 감소는 강한 약화와 중첩되지 않고 혼란 만료 시 사라진다',()=>{
  const a=unit('관우','ally',1), b=unit('조인','enemy',2), fight=arena(a,b)
  const base=physicalStats(b).defense
  const normal=forecastAttack(fight,a,b).damage
  addSevenEffect(fight,a,b,'confusion',1)
  assert.equal(physicalStats(b).defense,Math.floor(base*90/100))
  assert.ok(forecastAttack(fight,a,b).damage>normal)
  addSevenEffect(fight,a,b,'defense',-15)
  assert.equal(sevenEffect(b,'defense'),-15)
  addSevenEffect(fight,b,b,'defense',10)
  assert.equal(sevenEffect(b,'defense'),-5)
  for(let i=0;i<2;i++){
    beginSevenTurn(fight,b); finishSevenTurn(fight,b); fight.round++
  }
  assert.equal(physicalStats(b).defense,base)
})

test('맹공·무예·책사·철벽·간파는 일반 공격과 전법 구분 없이 피해 유형을 따른다',()=>{
  const a=unit('조조','ally',1), b=unit('조조','enemy',2), fight=arena(a,b)
  for(const ctx of [{},{artId:'strike',school:'physical'},{counter:true},{artId:'fire',school:'strategy'}]){
    const hit=()=>sevenDamage(fight,a,b,ctx)
    const base=hit(), physical=ctx.school!=='strategy'
    for(const [trait,ratio] of [['assault',physical?1.1:1],['strategist',physical?1:1.1]]){
      a.seven.loadout.traits=[trait,null]
      assert.ok(Math.abs(hit()-base*ratio)<1,trait)
    }
    a.seven.loadout.traits=[null,null]
    for(const trait of ['iron','insight']){
      b.seven.loadout.traits=[trait,null]
      assert.ok(Math.abs(hit()-base*((trait==='iron')===physical?.9:1))<1,trait)
    }
    b.seven.loadout.traits=[null,null]
  }
})

test('공용 특기를 배정한 장수는 구 고유 특기의 대기나 공격 유형 보너스를 얻지 않는다',()=>{
  for(const name of ['사마의','강유']){
    const a=unit(name,'ally',1), b=unit('조조','enemy',2), fight=arena(a,b)
    a.seven.ranked=true
    const base=forecastAttack(fight,a,b).damage
    if(name==='사마의') finishSevenTurn(fight,a,true)
    else a.seven.lastSchool='strategy'
    const predicted=forecastAttack(fight,a,b).damage
    assert.equal(predicted,base)
    const next=step(fight,{type:'attack',unit:a.id,target:b.id})
    assert.equal(next.units[1].currentHP,b.hp-predicted)
    assert.equal(next.units[0].seven.lastSchool,'physical')
    assert.equal(next.units[0].seven.charged,false)
  }
})

test('가사는 2hex 적 하나만 현재 위치에서 공격하고 3hex에는 닿지 않는다',()=>{
  const a=unit('마초','ally',1), b=unit('등무','enemy',3), c=unit('조인','enemy',4)
  a.seven.ranked=true
  a.seven.loadout.arts[0]='mountedShot'
  const fight=arena(a,b,c)
  assert.deepEqual(sevenArtTargets(fight,a,'mountedShot'),[{x:3,y:3}])
  assert.equal(useSevenArt(fight,a,'mountedShot',c),false)
  const preview=sevenArtPreview(fight,a,'mountedShot',b)
  assert.equal(preview.length,1)
  assert.ok(preview[0].damage>0)
  assert.ok(useSevenArt(fight,a,'mountedShot',b))
  assert.equal(b.hp-b.currentHP,preview[0].damage)
  assert.deepEqual([a.x,a.y,c.currentHP,a.morale,a.seven.cooldowns.mountedShot],[1,3,c.hp,35,undefined])
  assert.ok(a.stats.strategy>0,'가사의 혼합 책략 피해를 기록한다')
})

test('돌격과 돌파는 인접한 적만 조준하고 돌파는 대상 뒤 빈칸으로 이동한다',()=>{
  for(const id of ['charge','breakthrough']){
    const a=unit(id==='charge'?'하후돈':'장합','ally',1), b=unit('등무','enemy',2)
    a.seven.ranked=true
    const fight=arena(a,b)
    for(const x of [4,3]){
      b.x=x
      assert.deepEqual(sevenArtTargets(fight,a,id),[])
      assert.equal(useSevenArt(fight,a,id,b),false)
    }
    b.x=2
    fight.units.push(unit('유비','ally',3))
    assert.equal(sevenArtTargets(fight,a,id).length,id==='charge'?1:0)
    fight.units.pop()
    const [preview]=sevenArtPreview(fight,a,id,b)
    assert.ok(useSevenArt(fight,a,id,b))
    assert.equal(a.x,id==='charge'?1:3)
    assert.equal(b.hp-b.currentHP,preview.damage)
    assert.ok(preview.damage>0)
  }
})

test('흡격은 실제 피해의 30%를 결손 병력까지 회복하며 누적 20% 제한을 받지 않는다',()=>{
  for(const [missing,healed,expected] of [[500,0,30],[500,795,30],[500,900,30],[10,0,10],[0,0,0]]){
    const a=unit('조조','ally',1), b=unit('등무','enemy',2)
    const battle=arena(a,b)
    a.seven.loadout.arts=['convert',null]
    a.currentHP-=missing
    a.seven.healed=healed
    b.currentHP=101
    const [preview]=sevenArtPreview(battle,a,'convert',b)
    assert.equal(preview.damage,101)
    assert.equal(preview.recovery,expected)
    assert.ok(useSevenArt(battle,a,'convert',b))
    assert.equal(a.currentHP,a.hp-missing+expected)
    assert.equal(a.stats.healed,expected)
    assert.equal(a.seven.healed,healed+expected)
    assert.equal(a.seven.cooldowns.convert,2)
  }
})

test('전 병종이 흡격과 호위를 장착하고 다른 아군의 피해를 30% 부담한다',()=>{
  for(const name of ['조조','관우','조운','하후연']){
    const a=unit(name,'ally',1), friend=unit('유비','ally',3), foe=unit('등무','enemy',4)
    const fight=arena(a,friend,foe)
    const slots={...empty(),arts:['convert','escort']}
    assert.ok(validSevenLoadout(name,slots))
    a.seven.loadout=slots
    assert.equal(useSevenArt(fight,a,'escort',a),false)
    assert.ok(useSevenArt(fight,a,'escort',friend))
    sevenHit(fight,foe,friend,100)
    assert.equal(a.hp-a.currentHP,30)
    assert.equal(friend.hp-friend.currentHP,70)
  }
})

test('낙뢰는 사거리 밖의 인접 적까지 같은 횟수로 타격한다',()=>{
  assert.equal(sevenArtKind(subArts.lightning),'책략')
  for(const name of ['조조','관우','조운','하후연']){
    const a=unit(name,'ally',1), b=unit('등무','enemy',3), c=unit('유비','enemy',4)
    const fight=arena(a,b,c)
    a.seven.loadout.arts=['lightning',null]
    assert.ok(validSevenLoadout(name,a.seven.loadout))
    beginSevenTurn(fight,a)
    assert.deepEqual(sevenArtTargets(fight,a,'lightning'),[{x:3,y:3}])
    const damage=sevenDamage(fight,a,b,{school:'strategy',power:60,artId:'lightning'})
    const other=sevenDamage(fight,a,c,{school:'strategy',power:60,artId:'lightning'})
    const rolls=[59,60]
    assert.ok(useSevenArt(fight,a,'lightning',b,()=>rolls.shift()))
    assert.equal(b.hp-b.currentHP,damage*2)
    assert.equal(c.hp-c.currentHP,other*2)
    assert.equal(a.stats.strategy,(damage+other)*2)
    assert.equal(a.seven.cooldowns.lightning,2)
    finishSevenTurn(fight,a)
    fight.round++
    beginSevenTurn(fight,a)
    assert.equal(a.seven.cooldowns.lightning,1)
    finishSevenTurn(fight,a)
    fight.round++
    beginSevenTurn(fight,a)
    assert.equal(a.seven.cooldowns.lightning,0)
  }
})

test('낙석은 단일 대상에게 책략 120% 피해와 혼란 판정을 적용한다',()=>{
  const caster=unit('제갈량','ally',1), center=unit('조조','enemy',3)
  caster.seven.loadout.arts[0]='rock'
  const ring=['유비','관우','장비','조운','곽가','장료'].map((name,i)=>{
    const p=hexStep(center,i)
    return unit(name,'enemy',p.x,p.y)
  })
  const fight=arena(caster,center,...ring)
  const preview=sevenArtPreview(fight,caster,'rock',center)
  assert.equal(preview.length,1)
  assert.equal(preview[0].damage,sevenDamage(fight,caster,center,{power:120,school:'strategy',artId:'rock'}))
  for(const {target,chance} of preview) {
    assert.equal(chance,30+(battleAttributes(caster)[1]-battleAttributes(target)[1])*0.5)
  }
  let rolls=0
  assert.ok(useSevenArt(fight,caster,'rock',center,()=>rolls++===0?0:99))
  assert.equal(rolls,1)
  assert.ok(sevenEffect(center,'confusion'))
  assert.equal(fight.events[0].impact.target, center.id)
  assert.deepEqual(fight.events.slice(1), [{ confusion: [center.id] }])
  assert.ok(ring.every(t=>t.currentHP===t.hp && !sevenEffect(t,'confusion')))
})

test('격류는 평지에서도 부채꼴 세 칸을 수상으로 만들고 이탈하면 공격력이 복구된다',()=>{
  const caster=unit('곽가','ally',2), target=unit('조조','enemy',3)
  caster.seven.loadout.arts[0]='water'
  const fight=arena(caster,target)
  const attack=physicalStats(caster,fight).attack
  assert.ok(useSevenArt(fight,caster,'water',target))
  assert.equal(target.x,3)
  assert.equal(fight.flooded.length,3)
  assert.deepEqual(fight.flooded.map(({x,y})=>({x,y})),sevenArtOverlay(fight,caster,'water',target).area)
  caster.x=target.x; caster.y=target.y
  assert.equal(physicalStats(caster,fight).attack,Math.floor(attack*0.85))
  caster.x=1; caster.y=3
  assert.equal(physicalStats(caster,fight).attack,attack)
})

test('열화의 미리보기와 피해는 조준점부터 직선 세 칸에 일치한다',()=>{
  const caster=unit('곽가','ally',1), center=unit('조조','enemy',3)
  const second=unit('유비','enemy',4), third=unit('관우','enemy',5)
  const offLine=unit('장비','enemy',4,4)
  caster.seven.loadout.arts[0]='fire'
  const fight=arena(caster,center,second,third,offLine)
  assert.deepEqual(sevenArtOverlay(fight,caster,'fire',center).area,[3,4,5].map(x=>({x,y:3})))
  assert.deepEqual(sevenArtPreview(fight,caster,'fire',center).map(row=>row.target),[center,second,third])
  assert.ok(useSevenArt(fight,caster,'fire',center))
  assert.deepEqual(fight.events[0].flameCells, [center,second,third].map(({ x, y, id }) => ({
    point: { x, y }, target: id,
  })))
  assert.ok([center,second,third].every(u=>u.currentHP<u.hp))
  assert.equal(offLine.currentHP,offLine.hp)
})

test('열화 점화는 대각선과 축 사이 조준에서 빈 칸도 포함하고 판 밖 칸만 제외한다', () => {
  const cases = [
    { caster: { x: 3, y: 3 }, cells: [{ x: 4, y: 4 }, { x: 4, y: 5 }, { x: 5, y: 6 }] },
    { caster: { x: 3, y: 3 }, cells: [{ x: 5, y: 4 }, { x: 6, y: 4 }, { x: 7, y: 4 }] },
    { caster: { x: 8, y: 3 }, cells: [{ x: 10, y: 3 }, { x: 11, y: 3 }] },
  ]
  for (const { caster: origin, cells } of cases) {
    const caster = unit('곽가', 'ally', origin.x, origin.y)
    const [aim] = cells
    const target = unit('조조', 'enemy', aim.x, aim.y)
    const fight = arena(caster, target)
    caster.seven.loadout.arts[0] = 'fire'
    assert.deepEqual(sevenArtOverlay(fight, caster, 'fire', aim).area, cells)
    assert.ok(useSevenArt(fight, caster, 'fire', aim))
    assert.deepEqual(fight.events[0].flameCells, cells.map((point, index) => ({
      point, target: index === 0 ? target.id : undefined,
    })))
    assert.equal(fight.burning?.length ?? 0, 0)
  }
})

test('화시는 물리와 책략 피해를 모두 기록하고 40% 미만에서 발화한다',()=>{
  for(const roll of [39.99,40]){
    const caster=unit('황충','ally',1), target=unit('조조','enemy',3)
    caster.seven.loadout.arts[0]='fireArrow'
    const fight=arena(caster,target)
    const physical=sevenDamage(fight,caster,target,{power:50,school:'physical',artId:'fireArrow'})
    assert.ok(useSevenArt(fight,caster,'fireArrow',target,()=>roll))
    assert.ok(caster.stats.strategy>0)
    assert.equal(target.hp-target.currentHP,physical+caster.stats.strategy)
    assert.equal(!!fight.burning?.length,roll<40)
  }
})

test('counter eligibility rejects confusion, suppression and defeated defenders', () => {
  const a=unit('관우','ally',1), b=unit('조인','enemy',2), fight=arena(a,b)
  b.done=true
  assert.equal(canCounter(b,a,fight.grid),true)
  for(const kind of ['confusion','noCounter']) {
    addSevenEffect(fight,a,b,kind,1)
    assert.equal(canCounter(b,a,fight.grid),false)
    b.seven.effects=[]
  }
  b.currentHP=0
  assert.equal(canCounter(b,a,fight.grid),false)
})
test('troop advantage uses the same four directed matchups for AI and damage', () => {
  const types=['shield','crossbow','spear','cavalry']
  const units=types.map((troop,i)=>unit(Object.keys(sevenOfficers).find(name=>sevenOfficers[name].troop===troop),'ally',i))
  for(let i=0;i<units.length;i++) for(let j=0;j<units.length;j++) {
    assert.equal(hasTroopAdvantage(units[i],units[j]),j===(i+1)%units.length)
  }
})

test('새 기본 편성은 전 장수에게 유효한 공용 특기와 전법을 지정하고 신규 능력까지 모두 사용한다', () => {
  const names=Object.keys(sevenOfficers)
  assert.equal(names.length,137)
  const traits=new Set(), arts=new Set()
  for(const name of names) {
    const base=baseSkills(name)
    assert.ok(base.traitId && subTraits[base.traitId],name)
    assert.ok(base.artId && subArts[base.artId],name)
    assert.ok(!base.art.troop || base.art.troop===sevenOfficers[name].troop,name)
    traits.add(base.traitId); arts.add(base.artId)
  }
  assert.equal(traits.size,30)
  assert.equal(arts.size,36)
})

test('혼란·저지·봉책은 중복 연장되지 않고 해제 후 한 차례 재부여 면역을 얻는다',()=>{
  for(const kind of ['confusion','pin','silence']){
    const a=unit('곽가','ally',1), b=unit('등무','enemy',2), fight=arena(a,b)
    addSevenEffect(fight,a,b,kind,1)
    const until=b.seven.effects.find(e=>e.kind===kind).until
    beginSevenTurn(fight,b); finishSevenTurn(fight,b)
    addSevenEffect(fight,a,b,kind,1)
    assert.equal(b.seven.effects.find(e=>e.kind===kind).until,until)
    fight.round++; beginSevenTurn(fight,b); finishSevenTurn(fight,b)
    assert.equal(sevenEffect(b,kind),0)
    addSevenEffect(fight,a,b,kind,1)
    assert.equal(sevenEffect(b,kind),0)
    fight.round++; beginSevenTurn(fight,b); finishSevenTurn(fight,b)
    addSevenEffect(fight,a,b,kind,1)
    assert.equal(sevenEffect(b,kind),1)
  }
})

test('봉책은 책략 전법만 제한하고 명경은 확률형 상태 부여를 낮춘다',()=>{
  const a=unit('곽가','ally',2), b=unit('등무','enemy',3), fight=arena(a,b)
  a.seven.loadout.arts=['sealStrategy',null]
  b.seven.loadout.arts=['fire','strike']
  const normal=sevenArtPreview(fight,a,'sealStrategy',b)[0].chance
  b.seven.loadout.traits=['clearMind',null]
  const protectedChance=sevenArtPreview(fight,a,'sealStrategy',b)[0].chance
  assert.equal(protectedChance,Math.max(20,normal-10))
  assert.ok(useSevenArt(fight,a,'sealStrategy',b,()=>0))
  assert.equal(sevenEffect(b,'silence'),1)
  assert.deepEqual(fight.events,[{silence:[b.id]}])
  assert.deepEqual(sevenArtTargets(fight,b,'fire'),[])
  assert.ok(sevenArtTargets(fight,b,'strike').length)
  assert.equal(canCounter(b,a,fight.grid),true)

  for (const blocked of ['failure','immune','active']) {
    const source=unit('곽가','ally',2), target=unit('등무','enemy',3), battle=arena(source,target)
    source.seven.loadout.arts=['sealStrategy',null]
    if (blocked==='immune') target.seven.statusImmuneUntil={silence:target.seven.turn}
    if (blocked==='active') addSevenEffect(battle,source,target,'silence',1)
    assert.ok(useSevenArt(battle,source,'sealStrategy',target,()=>blocked==='failure' ? 99 : 0))
    assert.deepEqual(battle.events,[])
    assert.equal(sevenEffect(target,'silence'),blocked==='active' ? 1 : 0)
  }
})

test('전법 24종과 책략 12종을 구별하고 봉책은 지원 책략도 차단하되 화시는 허용한다',()=>{
  const strategyIds=['lightning','fire','rock','water','disrupt','sealStrategy','intimidate','heal','calm','inspire','extinguish','advise']
  assert.deepEqual(Object.keys(subArts).filter(id=>sevenArtCategory(subArts[id])==='책략').sort(),strategyIds.sort())
  assert.equal(Object.keys(subArts).filter(id=>sevenArtCategory(subArts[id])==='전법').length,24)
  assert.equal(sevenArtCategory(subArts.fireArrow),'전법')
  for(const id of strategyIds){
    const actor=unit('하후연','ally',2), friend=unit('유비','ally',1), foe=unit('등무','enemy',3)
    const battle=arena(actor,friend,foe)
    battle.burning=[{x:friend.x,y:friend.y,round:1}]
    friend.currentHP-=1000
    addSevenEffect(battle,foe,friend,'defense',-10)
    actor.seven.loadout.arts=[id,'fireArrow']
    const [aim]=sevenArtTargets(battle,actor,id)
    assert.ok(aim,id)
    addSevenEffect(battle,foe,actor,'silence',1)
    assert.deepEqual(sevenArtTargets(battle,actor,id),[],id)
    assert.equal(useSevenArt(battle,actor,id,aim),false,id)
    assert.equal(actor.seven.cooldowns[id],undefined,id)
    assert.ok(sevenArtTargets(battle,actor,'fireArrow').length,id)
    assert.notEqual(sevenAIPlan(battle,actor)?.id,id)
    assert.ok(useSevenArt(battle,actor,'fireArrow',foe,()=>99),id)
  }
})

test('열화는 2턴 화상을 부여하며 이동 후에도 피해와 화세 효과가 적용된다',()=>{
  const caster=unit('주유','ally',1), attacker=unit('육손','ally',2), target=unit('등무','enemy',3)
  caster.seven.loadout.arts=['fire',null]
  attacker.seven.loadout.traits=['fireFollowup',null]
  const battle=arena(caster,attacker,target)
  const damage=()=>sevenDamage(battle,attacker,target,{school:'physical',power:100})
  assert.ok(useSevenArt(battle,caster,'fire',target))
  assert.equal(battle.burning?.length ?? 0,0)
  assert.equal(sevenEffect(target,'burn'),5)
  target.x+=1
  const empowered=damage()
  const before=target.currentHP
  beginSevenTurn(battle,target)
  beginSevenTurn(battle,target)
  assert.equal(target.currentHP,before-target.hp/20)
  finishSevenTurn(battle,target)
  battle.round++
  beginSevenTurn(battle,target)
  assert.equal(target.currentHP,before-target.hp/10)
  finishSevenTurn(battle,target)
  assert.equal(sevenEffect(target,'burn'),0)
  battle.burning=[{x:target.x,y:target.y,round:battle.round}]
  assert.ok(empowered>damage())
})

test('원소 책략 강화 특기는 해당 책략의 직접 피해에만 적용된다',()=>{
  const source=unit('주유','ally',2), target=unit('등무','enemy',3)
  const battle=arena(source,target)
  const ids=['fire','water','rock','fireArrow']
  const damage=id=>sevenDamage(battle,source,target,{school:'strategy',power:70,artId:id})
  const baseline=ids.map(damage)
  for(const [index,trait] of ['fireMastery','waterMastery','rockMastery'].entries()){
    source.seven.loadout.traits=[trait,null]
    for(const [artIndex,id] of ids.entries()){
      if(artIndex===index) assert.ok(damage(id)>baseline[artIndex],id)
      else assert.equal(damage(id),baseline[artIndex],id)
    }
  }
})

test('조언은 받는 피해나 물리 피해가 아니라 아군 책략 피해를 15% 강화한다',()=>{
  const a=unit('곽가','ally',2), b=unit('유비','ally',3), c=unit('등무','enemy',4)
  const fight=arena(a,b,c)
  const damage=(source,target,school)=>sevenDamage(fight,source,target,{school})
  const physical=damage(b,c,'physical'), strategy=damage(b,c,'strategy'), incoming=damage(c,b,'strategy')
  a.seven.loadout.arts=['advise',null]
  assert.ok(useSevenArt(fight,a,'advise',b))
  assert.equal(sevenEffect(b,'strategyDamage'),15)
  assert.equal(damage(b,c,'physical'),physical)
  assert.equal(damage(c,b,'strategy'),incoming)
  assert.ok(Math.abs(damage(b,c,'strategy')-strategy*1.15)<2)
})

test('표식은 부여자에게 적용되지 않고 다른 아군에게 가장 큰 피해 보너스를 지속 적용한다',()=>{
  const a=unit('황충','ally',2), b=unit('관우','ally',3), c=unit('등무','enemy',4)
  const fight=arena(a,b,c), own=sevenDamage(fight,a,c), allied=sevenDamage(fight,b,c)
  addSevenEffect(fight,a,c,'mark',10)
  assert.equal(sevenDamage(fight,a,c),own)
  assert.ok(Math.abs(sevenDamage(fight,b,c)-allied*1.1)<2)
  b.seven.loadout.arts=['strike',null]
  assert.ok(useSevenArt(fight,b,'strike',c))
  assert.equal(sevenEffect(c,'mark'),10)
})

test('쇄도는 1칸 이동 후 강해지고 공심은 행동당 3%와 전투 회복 한도를 지킨다',()=>{
  const a=unit('조운','ally',1), b=unit('등무','enemy',2), fight=arena(a,b)
  a.seven.loadout.arts=['cavalryRush',null]
  a.seven.loadout.traits=['heartCapture',null]
  a.currentHP=2000
  const still=sevenArtPreview(fight,a,'cavalryRush',b)[0].damage
  a.seven.moved=1
  const moved=sevenArtPreview(fight,a,'cavalryRush',b)[0].damage
  assert.ok(moved>still)
  assert.ok(useSevenArt(fight,a,'cavalryRush',b))
  assert.ok(a.seven.healed>0 && a.seven.healed<=Math.floor(a.hp*.03))
})

test('관사는 직선 첫 대상과 그 바로 뒤 적을 순서대로 공격하고 미리보기와 일치한다',()=>{
  const a=unit('황충','ally',1), b=unit('등무','enemy',2), c=unit('정원지','enemy',3)
  const fight=arena(a,b,c)
  a.seven.loadout.arts=['piercingShot',null]
  const preview=sevenArtPreview(fight,a,'piercingShot',b)
  assert.deepEqual(preview.map(r=>r.target.id),[b.id,c.id])
  assert.ok(useSevenArt(fight,a,'piercingShot',b))
  assert.deepEqual(preview.map(r=>r.damage),[b.hp-b.currentHP,c.hp-c.currentHP])
})

test('쇄진·견제·관창·봉격은 피격 부대에 각각 정해진 상태이상을 부여한다',()=>{
  const cases=[['조인','shieldPin','pin',1],['관우','spearSlow','move',-1],['관우','spearBreak','defense',-15],['조인','sealStrike','noCounter',1]]
  for(const [name,id,kind,value] of cases) {
    const a=unit(name,'ally',2), b=unit('등무','enemy',3), fight=arena(a,b)
    a.seven.loadout.arts=[id,null]
    assert.ok(useSevenArt(fight,a,id,b),id)
    assert.equal(sevenEffect(b,kind),value,id)
  }
})

test('위압은 확률형 고정 공격 약화이며 진정은 부대 상태 전체를 정화한다',()=>{
  const a=unit('곽가','ally',1), b=unit('등무','enemy',2), c=unit('고승','enemy',3)
  const fight=arena(a,b,c)
  a.seven.loadout.arts=['intimidate',null]
  c.seven.loadout.arts=['calm',null]
  assert.ok(useSevenArt(fight,a,'intimidate',b,()=>0))
  assert.equal(sevenEffect(b,'attack'),-15)
  for(const [kind,value] of [['defense',-15],['move',-1],['pin',1],['confusion',1],['silence',1],['noCounter',1],['mark',10]]) {
    addSevenEffect(fight,a,b,kind,value)
  }
  addSevenEffect(fight,c,b,'guard',10)
  assert.ok(useSevenArt(fight,c,'calm',b))
  assert.deepEqual(b.seven.effects.map(e=>e.kind),['guard'])
  assert.equal(sevenEffect(b,'guard'),10)
  addSevenEffect(fight,a,b,'confusion',1)
  assert.equal(sevenEffect(b,'confusion'),0)
})

test('구원은 아군 인접 가능한 칸으로 이동해 두 부대를 보호하고 이탈은 안전한 빈칸으로 끝난다',()=>{
  const a=unit('조인','ally',1), b=unit('유비','ally',3), c=unit('등무','enemy',4)
  const fight=arena(a,b,c)
  a.seven.loadout.arts=['shieldRescue',null]
  assert.ok(sevenArtTargets(fight,a,'shieldRescue').some(p=>p.x===b.x&&p.y===b.y))
  assert.ok(useSevenArt(fight,a,'shieldRescue',b))
  assert.ok(sevenEffect(a,'guard')>0 && sevenEffect(b,'guard')>0)
  assert.equal(a.done,true)
  const rider=unit('조운','ally',2), enemy=unit('등무','enemy',3), retreat=arena(rider,enemy)
  rider.seven.loadout.arts=['cavalryRetreat',null]
  const aim=sevenArtTargets(retreat,rider,'cavalryRetreat')[0]
  assert.ok(aim)
  assert.ok(useSevenArt(retreat,rider,'cavalryRetreat',aim))
  assert.deepEqual([rider.x,rider.y],[aim.x,aim.y])
  assert.ok(rider.seven.moved>=1 && rider.seven.moved<=2)
  assert.equal(rider.done,true)
})

test('추가 공격 특기는 이동·거리·반격·약화·복수 대상 조건에 따라 피해 유형별로 발동한다',()=>{
  const a=unit('관우','ally',1), b=unit('등무','enemy',3), fight=arena(a,b)
  const cases=[
    ['advance',{school:'physical'},()=>{a.seven.moved=2},1.15],
    ['marksman',{school:'physical'},()=>{},1.15],
    ['counterStrike',{counter:true},()=>{},1.20],
    ['tactician',{school:'strategy'},()=>addSevenEffect(fight,a,b,'attack',-15),1.15],
    ['chainStrategy',{school:'strategy',targets:2},()=>{},1.10],
    ['loneWolf',{school:'strategy'},()=>{},1.15],
  ]
  for(const [id,ctx,prepare,ratio] of cases) {
    a.seven.loadout.traits=[null,null]; prepare()
    const base=sevenDamage(fight,a,b,ctx)
    a.seven.loadout.traits=[id,null]
    assert.ok(Math.abs(sevenDamage(fight,a,b,ctx)-base*ratio)<2,id)
  }
  a.seven.loadout.traits=['advance',null]
  const boosted=sevenDamage(fight,a,b,{school:'strategy'})
  a.seven.loadout.traits=[null,null]
  assert.equal(sevenDamage(fight,a,b,{school:'strategy'}),boosted)
})


function rankedUnit(name, side, x, morale=100) {
  const u=unit(name,side,x)
  u.seven.ranked=true
  u.morale=morale
  return u
}

test('사기가 부족하면 시전할 수 없고, 충분하면 같은 전법을 다음 차례에 다시 쓸 수 있다',()=>{
  const a=rankedUnit('조인','ally',1,30), b=rankedUnit('등무','enemy',2)
  const fight=arena(a,b), target={x:b.x,y:b.y}
  const before=structuredClone(fight)
  assert.equal(useSevenArt(fight,a,'strike',{x:9,y:3}),false)
  assert.deepEqual(fight,before)
  for(const expected of [15,0]){
    beginSevenTurn(fight,a)
    const snapshot=structuredClone(fight)
    assert.ok(sevenArtPreview(fight,a,'strike',target).length)
    assert.deepEqual(fight,snapshot)
    assert.ok(useSevenArt(fight,a,'strike',target))
    assert.equal(a.morale,expected)
    assert.equal(a.seven.cooldowns.strike,undefined)
    finishSevenTurn(fight,a)
    fight.round++
    a.done=false
    beginSevenTurn(fight,a)
  }
  assert.deepEqual(sevenArtTargets(fight,a,'strike'),[])
  assert.equal(useSevenArt(fight,a,'strike',target),false)
})

test('새 사기 수치는 피해와 피격·대기에 영향을 주지 않는다',()=>{
  const a=rankedUnit('조인','ally',1), b=rankedUnit('등무','enemy',2)
  const fight=arena(a,b)
  for(const school of ['physical','strategy']){
    a.morale=100; b.morale=0
    const initial=sevenDamage(fight,a,b,{school})
    a.morale=0; b.morale=100
    assert.equal(sevenDamage(fight,a,b,{school}),initial)
  }
  a.morale=30; b.morale=45
  beginSevenTurn(fight,a)
  sevenHit(fight,b,a,3000)
  finishSevenTurn(fight,a,true)
  assert.deepEqual([a.morale,b.morale],[30,45])
})

test('광역 책략 격파 보상은 한 행동당 한 번이며 고양으로 5를 추가 회복한다',()=>{
  for(const elated of [false,true]){
    const a=rankedUnit('조인','ally',1,50)
    a.seven.loadout.traits[1]='learnLightning'
    const b=rankedUnit('등무','enemy',3,30), c=rankedUnit('정원지','enemy',4,35)
    const friend=rankedUnit('관우','ally',0,40), survivor=rankedUnit('조운','enemy',9,60)
    const fight=arena(a,b,c,friend,survivor)
    b.currentHP=c.currentHP=1
    a.currentHP=3000
    if(elated) a.seven.loadout.traits[0]='elated'
    assert.ok(useSevenArt(fight,a,'lightning',b,()=>99))
    assert.deepEqual([b.currentHP,c.currentHP],[0,0])
    assert.equal(a.morale,50-25+(elated?10:5))
    assert.deepEqual([friend.morale,survivor.morale],[40,60])
    assert.ok(!elated || a.currentHP>3000,'고양 병력 회복은 유지된다')
  }
})

test('기술 비용을 먼저 지불하고 사기 100 한도 내에서 일반 공격과 반격의 격파 보상을 받는다',()=>{
  const a=rankedUnit('조인','ally',1,99), b=rankedUnit('등무','enemy',2,40)
  b.currentHP=1
  const victory=step(arena(a,b),{type:'attack',unit:a.id,target:b.id})
  assert.equal(victory.units[0].morale,100)
  assert.equal(victory.units[1].morale,40)
  const c=rankedUnit('조인','ally',1,40), d=rankedUnit('등무','enemy',2,50)
  c.currentHP=1
  const counter=step(arena(c,d),{type:'attack',unit:c.id,target:d.id})
  assert.equal(counter.units[0].currentHP,0)
  assert.deepEqual(counter.units.map(u=>u.morale),[40,55])
})

test('쇄진과 견제는 지력 차이로 상태 효과를 판정하고 실패해도 피해와 비용은 적용한다',()=>{
  for(const [name,id,kind,base] of [['조인','shieldPin','pin',70],['관우','spearSlow','move',80]]){
    const a=rankedUnit(name,'ally',1), b=rankedUnit('등무','enemy',2)
    const fight=arena(a,b)
    const chance=Math.min(100,Math.max(0,base+(battleAttributes(a)[1]-battleAttributes(b)[1])*.5))
    const [forecast]=sevenArtPreview(fight,a,id,b)
    assert.equal(forecast.chance,chance)
    for(const success of [true,false]){
      const sim=structuredClone(fight), [source,target]=sim.units
      assert.ok(useSevenArt(sim,source,id,target,()=>success?chance-.01:chance))
      assert.equal(target.hp-target.currentHP,forecast.damage)
      assert.equal(!!sevenEffect(target,kind),success)
      assert.equal(source.morale,80)
      assert.deepEqual(sim.events.slice(1), kind === 'pin' && success ? [{ pin: [target.id] }] : [])
    }
    if (kind !== 'pin') continue
    for (const immune of [true, false]) {
      const sim = structuredClone(fight), [source, target] = sim.units
      if (immune) target.seven.statusImmuneUntil = { pin: target.seven.turn }
      else addSevenEffect(sim, source, target, 'pin', 1)
      assert.ok(useSevenArt(sim, source, id, target, () => 0))
      assert.deepEqual(sim.events.slice(1), [])
    }
  }
})

test('광역 책략 표시는 조준 거리 밖의 효과 칸과 빈칸을 구분한다',()=>{
  const caster=unit('곽가','ally',1), center=unit('조조','enemy',3)
  caster.seven.loadout.arts[0]='lightning'
  const battle=arena(caster,center)
  const overlay=sevenArtOverlay(battle,caster,'lightning',center)
  assert.ok(!overlay.range.some(p=>p.x===4 && p.y===3))
  assert.ok(overlay.area.some(p=>p.x===4 && p.y===3))
  assert.equal(overlay.area.length,7)
  assert.deepEqual(sevenArtArea(battle,caster,'lightning',center),[center])
})
