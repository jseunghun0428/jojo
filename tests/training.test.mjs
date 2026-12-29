import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { campaignReducer, createCampaign, draftCost, loadCampaign, saveCampaign } from '../src/campaign.ts'
import { officers, officerById } from '../src/data.ts'
import { expeditionCampaign } from '../src/expedition.ts'
import { assignedSkills, assignedSlots, baseSkills, emptySlots, hasTrait, sevenArtCategory, sevenArts, sevenOfficers, subTraits } from '../src/seven-abilities.ts'
import { grades, gradeOf, openingIds, termsFor } from '../src/seven-ranks.ts'

const act = (s,a) => campaignReducer(s,a,expeditionCampaign)
const start = act(createCampaign(true),{type:'recommended'})
const camp = {...start,phase:'camp',gold:1000}
test('grade pricing and opening candidates are expedition-only',()=>{
  assert.deepEqual(openingIds,officers.map(({id})=>id))
  assert.equal(sevenOfficers.조조.troop,'cavalry')
  for(const id of openingIds) assert.deepEqual(act(createCampaign(true),{type:'draft',id}).roster,[id])
  assert.equal(draftCost(start.roster,true),10)
  assert.deepEqual(start.roster.map(id=>officerById[id].name),['조조','우금','하후연','이전'])
  assert.equal(act(start,{type:'draft',id:'ha'}),start)
  assert.deepEqual(['S','A','B','C'].map(g=>officers.filter(o=>gradeOf(o.name)===g).length),[12,21,14,5])
  for(const {id,name} of officers){
    if(start.roster.includes(id)) continue
    const price=termsFor(name).price
    const offer={...camp,gold:price-1,offers:{officers:[id],treasures:[]}}
    const buy={type:'buy',kind:'officers',id}
    assert.equal(act(offer,buy),offer)
    assert.equal(act({...offer,gold:price},buy).gold,0)
  }
})
test('등급 명단은 전체 장수를 한 번씩 포함하며 모든 장수에게 기본 능력이 배정된다',()=>{
  const names=Object.values(grades).flatMap(g=>g.names.split(' '))
  assert.deepEqual(names.sort(),Object.keys(sevenOfficers).sort())
  assert.equal(names.filter(name=>!baseSkills(name).traitId).length,0)
  for(const [name,grade,trait] of [
    ['장합','A','속공'],['장료','S','진격'],['조인','A','철벽'],

  ]){
    const b=baseSkills(name)
    assert.deepEqual([gradeOf(name),b.trait.name],[grade,trait])
  }
})
const tactics={
  shield:['방패진','쇄진','구원','호위','강격'],
  spear:['횡격','창벽','관창','견제','연격'],
  cavalry:['돌격','돌파','가사','쇄도','이탈'],
  crossbow:['원사','화시','난사','관사','표사']
}
const strategies=['열화','낙석','격류','교란','봉책','보급','진정']
function assertFixedArts(unit) {
  const list=sevenArts(unit.name,unit.seven)
  const expectedStrategies=['제갈량','장각'].includes(unit.name)?[...strategies,'낙뢰']:strategies
  assert.equal(new Set(list.map(a=>a.id)).size,5+expectedStrategies.length,unit.name)
  for(const [category,expected] of [['전법',tactics[sevenOfficers[unit.name].troop]],['책략',expectedStrategies]]) {
    const actual=list.filter(({art})=>sevenArtCategory(art)===category).map(({art})=>art.name)
    assert.deepEqual(actual.sort(),[...expected].sort(),unit.name)
  }
}

test('양 진영은 첫 전장부터 특기 3종과 병종 전법 5개·공통 책략 7개 및 특기로 습득하는 낙뢰를 사용한다',()=>{
  for(const name of Object.keys(sevenOfficers)) {
    assertFixedArts({name,seven:{ranked:true,loadout:assignedSlots(name,1)}})
    const ids=assignedSkills(name).traits
    assert.equal(new Set(ids).size,3,name)
    assert.equal(ids[0],baseSkills(name).traitId,name)
  }
  for(let n=1;n<=expeditionCampaign.stages.length;n++){
    const battle=act(n===1?start:{...camp,stage:n-1},{type:'deploy'}).battle
    for(const unit of battle.units){
      assertFixedArts(unit)
      assert.equal(unit.morale,100,unit.name)
      assert.deepEqual(unit.seven.loadout.traits,assignedSlots(unit.name,n).traits)
      for(const trait of assignedSkills(unit.name).traits) assert.ok(hasTrait(unit.name,unit.seven,trait),unit.name)
    }
  }
})

test('137명 기본 특기 3종은 확정 배정표와 일치한다',()=>{
  const lines=readFileSync(new URL('../장수-능력-3슬롯-배정표.md',import.meta.url),'utf8').split(/\r?\n/)
  const names=new Set()
  for(const line of lines){
    if(!/^\| [SABC] \|/.test(line)) continue
    const [grade,name,,,traitNames]=line.split('|').slice(1,-1).map(x=>x.trim())
    const skills=assignedSkills(name)
    assert.equal(gradeOf(name),grade,name)
    assert.deepEqual(skills.traits.map(id=>subTraits[id].name),traitNames.split(' · '),name)
    assert.ok(!names.has(name),name); names.add(name)
  }
  assert.equal(names.size,137)
})

test('첫 전장의 이전 전투 저장을 불러오면 양 진영의 미해금 특기가 기본 배정으로 복구된다',()=>{
  let raw
  globalThis.localStorage={getItem:()=>raw,setItem:(_,s)=>{raw=s}}
  try {
    const state=act(start,{type:'deploy'})
    for(const unit of state.battle.units) unit.seven.loadout.traits=[null,null]
    saveCampaign(state,'expedition')
    const restored=loadCampaign('expedition')
    assert.equal(restored.stage,1)
    for(const unit of restored.battle.units) {
      assert.deepEqual(unit.seven.loadout.traits,assignedSlots(unit.name,1).traits)
      assertFixedArts(unit)
      assert.ok(assignedSkills(unit.name).traits.every(trait=>hasTrait(unit.name,unit.seven,trait)))
    }
  }finally{delete globalThis.localStorage}
})

test('이전 저장의 보관함과 장착 정보는 제거하고 진행 중 전투의 기본 능력을 복구한다',()=>{
  let raw
  globalThis.localStorage={getItem:()=>raw,setItem:(_,value)=>{raw=value}}
  try {
    const fresh=act(start,{type:'deploy'})
    const unit=fresh.battle.units.find(u=>u.side==='ally')
    unit.seven.loadout={traits:[null,null],arts:['heal',null]}
    unit.seven.healed=25
    unit.seven.cooldowns.heal=1
    delete fresh.battle.sevenMoraleBudget
    unit.morale=35
    const old={...fresh,stock:{traits:{assault:1},arts:{heal:1}},
      lastDraw:{kind:'arts',ids:['heal']},abilityLoadouts:{[unit.id]:unit.seven.loadout}}
    saveCampaign(old,'expedition')
    const loaded=loadCampaign('expedition')
    for(const key of ['stock','lastDraw','abilityLoadouts']) assert.equal(Object.hasOwn(loaded,key),false)
    assert.equal(loaded.gold,old.gold)
    assert.equal(loaded.stage,old.stage)
    const restored=loaded.battle.units.find(u=>u.id===unit.id)
    assert.deepEqual(restored.seven.loadout.traits,assignedSlots(unit.name,loaded.stage).traits)
    assertFixedArts(restored)
    assert.equal(restored.currentHP,unit.currentHP)
    assert.equal(restored.seven.healed,25)
    assert.equal(restored.seven.cooldowns.heal,undefined)
    assert.equal(restored.morale,100)
    restored.morale=45
    saveCampaign(loaded,'expedition')
    assert.equal(loadCampaign('expedition').battle.units.find(u=>u.id===unit.id).morale,45)
    assert.equal(Object.hasOwn(loadCampaign('expedition'),'stock'),false)
  } finally { delete globalThis.localStorage }
})
