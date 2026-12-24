import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { campaignReducer, createCampaign, draftCost, loadCampaign, saveCampaign } from '../src/campaign.ts'
import { officers, officerById } from '../src/data.ts'
import { expeditionCampaign } from '../src/expedition.ts'
import { assignedSkills, assignedSlots, baseSkills, emptySlots, hasTrait, sevenArtCategory, sevenArts, sevenOfficers, subArts, subTraits, validSevenLoadout } from '../src/seven-abilities.ts'
import { grades, gradeOf, openingIds, termsFor } from '../src/seven-ranks.ts'

const act = (s,a) => campaignReducer(s,a,expeditionCampaign)
const start = act(createCampaign(true),{type:'recommended'})
const camp = {...start,phase:'camp',gold:1000}
test('grade pricing and opening candidates are expedition-only',()=>{
  assert.equal(openingIds.length,12)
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
  for(const [name,grade,trait,art] of [
    ['장합','A','속공','돌파'],['장료','S','진격','돌파'],['조인','A','철벽','방패진'],

  ]){
    const b=baseSkills(name)
    assert.deepEqual([gradeOf(name),b.trait.name,b.art.name],[grade,trait,art])
  }
})
test('all 137 officers have three assigned traits and arts from the first stage in both factions',()=>{
  for(const name of Object.keys(sevenOfficers)){
    const b=baseSkills(name)
    assert.equal(b.trait.name,(b.traitId ? subTraits[b.traitId] : sevenOfficers[name].trait).name)
    assert.ok(Object.hasOwn(subArts,b.artId),name)
    assert.equal(b.art,subArts[b.artId])
    assert.equal(sevenArts(name,{ranked:true,loadout:emptySlots()})[0].id,b.artId)
    assert.ok(b.trait.name && b.art.name && (!b.art.troop || b.art.troop===sevenOfficers[name].troop),name)
    assert.deepEqual(assignedSlots(name,1),{traits:assignedSkills(name).traits.slice(1),arts:assignedSkills(name).arts.slice(1)},name)
  }
  for(let n=1;n<=50;n++){
    const battle=act(n===1?start:{...camp,stage:n-1},{type:'deploy'}).battle
    for(const u of battle.units){
      const arts=sevenArts(u.name,u.seven)
      assert.equal(new Set(arts.map(a=>a.id)).size,3)
      assert.equal(arts.length,3)
      const b=baseSkills(u.name)
      assert.equal(arts[0].art,b.art)
      assert.ok(validSevenLoadout(u.name,u.seven.loadout))
      assert.equal(u.seven.loadout.traits.filter(Boolean).length,2)
      for(const trait of assignedSkills(u.name).traits) assert.ok(hasTrait(u.name,u.seven,trait),u.name)
      assert.deepEqual(u.seven.loadout,assignedSlots(u.name,n))
      if(b.traitId){
        assert.ok(hasTrait(u.name,u.seven,b.traitId))
        assert.ok(!u.seven.loadout.traits.includes(b.traitId))
      }
    }
  }
})
test('137명 기본 능력 3종은 확정 배정표와 일치하고 병종 및 개별 중복 검사를 통과한다',()=>{
  const lines=readFileSync(new URL('../장수-능력-3슬롯-배정표.md',import.meta.url),'utf8').split(/\r?\n/)
  const names=new Set(), combinations=new Set()
  const strategyCounts=new Set()
  for(const line of lines){
    if(!/^\| [SABC] \|/.test(line)) continue
    const [grade,name,,stats,traitNames,artNames]=line.split('|').slice(1,-1).map(x=>x.trim())
    const skills=assignedSkills(name)
    strategyCounts.add(skills.arts.filter(id=>sevenArtCategory(subArts[id])==='책략').length)
    assert.equal(gradeOf(name),grade,name)
    assert.deepEqual(skills.traits.map(id=>subTraits[id].name),traitNames.split(' · '),name)
    assert.deepEqual(skills.arts.map(id=>subArts[id].name),artNames.split(' · '),name)
    assert.equal(skills.traits[0],baseSkills(name).traitId,name)
    assert.equal(skills.arts[0],baseSkills(name).artId,name)
    assert.equal(new Set(skills.traits).size,3,name)
    assert.equal(new Set(skills.arts).size,3,name)
    assert.ok(skills.arts.every(id=>!subArts[id].troop || subArts[id].troop===sevenOfficers[name].troop),name)
    assert.ok(!names.has(name),name);names.add(name)
    const combo=[...skills.traits].sort().join(',')+'|'+[...skills.arts].sort().join(',')
    assert.ok(!combinations.has(combo),name);combinations.add(combo)
  }
  assert.equal(names.size,137)
  assert.deepEqual([...strategyCounts].sort(),[0,1,2,3])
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
      assert.deepEqual(unit.seven.loadout,assignedSlots(unit.name,1))
      assert.ok(assignedSkills(unit.name).traits.every(trait=>hasTrait(unit.name,unit.seven,trait)))
    }
  }finally{delete globalThis.localStorage}
})

test('연격은 전 병종 공용이고 가사는 기병 전용이다',()=>{
  for(const id of ['shieldPush','hitRun','suppress','push']) assert.equal(subArts[id],undefined)
  const arts=Object.values(subArts)
  assert.equal(arts.filter(a=>!a.troop).length,19)
  for(const troop of ['shield','spear','cavalry','crossbow']){
    assert.equal(arts.filter(a=>a.troop===troop).length,troop==='shield'?3:troop==='spear'?4:5)
    assert.equal(validSevenLoadout(Object.keys(sevenOfficers).find(n=>sevenOfficers[n].troop===troop),
      {...emptySlots(),arts:['mountedShot',null]}),troop==='cavalry')
    const name=Object.keys(sevenOfficers).find(n=>sevenOfficers[n].troop===troop && baseSkills(n).artId!=='thrust')
    assert.ok(validSevenLoadout(name,{...emptySlots(),arts:['thrust',null]}))
  }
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
    const old={...fresh,stock:{traits:{assault:1},arts:{heal:1}},
      lastDraw:{kind:'arts',ids:['heal']},abilityLoadouts:{[unit.id]:unit.seven.loadout}}
    saveCampaign(old,'expedition')
    const loaded=loadCampaign('expedition')
    for(const key of ['stock','lastDraw','abilityLoadouts']) assert.equal(Object.hasOwn(loaded,key),false)
    assert.equal(loaded.gold,old.gold)
    assert.equal(loaded.stage,old.stage)
    const restored=loaded.battle.units.find(u=>u.id===unit.id)
    assert.deepEqual(restored.seven.loadout,assignedSlots(unit.name,loaded.stage))
    assert.equal(restored.currentHP,unit.currentHP)
    assert.equal(restored.seven.healed,25)
    assert.equal(restored.seven.cooldowns.heal,1)
    saveCampaign(loaded,'expedition')
    assert.equal(Object.hasOwn(loadCampaign('expedition'),'stock'),false)
  } finally { delete globalThis.localStorage }
})
