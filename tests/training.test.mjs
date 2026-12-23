import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { campaignReducer, createCampaign, draftCost, loadCampaign, saveCampaign } from '../src/campaign.ts'
import { officers, officerById } from '../src/data.ts'
import { expeditionCampaign } from '../src/expedition.ts'
import { assignedSkills, assignedSlots, baseSkills, emptySlots, hasTrait, sevenArts, sevenOfficers, subArts, subTraits, validSevenLoadout } from '../src/seven-abilities.ts'
import { grades, gradeOf, openingIds, termsFor } from '../src/seven-ranks.ts'
import { available, mergeAssaultTraits } from '../src/training.ts'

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
test('each officer has valid fixed skills for their class, both sides unlock at 11 and 31',()=>{
  for(const name of Object.keys(sevenOfficers)){
    const b=baseSkills(name)
    assert.equal(b.trait.name,(b.traitId ? subTraits[b.traitId] : sevenOfficers[name].trait).name)
    assert.ok(Object.hasOwn(subArts,b.artId),name)
    assert.equal(b.art,subArts[b.artId])
    assert.equal(sevenArts(name,{ranked:true,loadout:emptySlots()})[0].id,b.artId)
    assert.ok(b.trait.name && b.art.name && (!b.art.troop || b.art.troop===sevenOfficers[name].troop),name)
  }
  for(let n=1;n<=50;n++){
    const battle=act(n===1?start:{...camp,stage:n-1},{type:'deploy'}).battle
    for(const u of battle.units){
      const count=n>=31?3:n>=11?2:1
      const arts=sevenArts(u.name,u.seven)
      assert.equal(new Set(arts.map(a=>a.id)).size,count)
      assert.equal(arts.length,count)
      const b=baseSkills(u.name)
      assert.equal(arts[0].art,b.art)
      assert.ok(validSevenLoadout(u.name,u.seven.loadout))
      assert.equal(u.seven.loadout.traits.filter(Boolean).length,count-1)
      assert.deepEqual(u.seven.loadout,assignedSlots(u.name,n))
      if(b.traitId){
        assert.ok(hasTrait(u.name,u.seven,b.traitId))
        assert.ok(!u.seven.loadout.traits.includes(b.traitId))
      }
    }
  }
})
test('draw costs, ownership, equipped copies, release and locked base slots',()=>{
  const draw={type:'draw',kind:'traits',rolls:[0]}
  assert.equal(act(start,draw),start)
  const poor={...camp,gold:49}
  assert.equal(act(poor,draw),poor)
  assert.equal(act(camp,{...draw,rolls:[1]}),camp)
  const s=act(camp,draw)
  assert.equal(s.gold,950)
  const equip=(id,key)=>({type:'abilityLoadout',id,loadout:{...emptySlots(),traits:[key,null]}})
  assert.equal(act(s,equip('yeon','assault')),s)
  const open={...s,stage:10}
  const a=act(open,equip('yeon','assault'))
  assert.equal(available(a,'traits','assault'),0)
  assert.equal(act(a,equip('jin','assault')),a)
  const b=act(a,equip('yeon',null))
  assert.equal(available(b,'traits','assault'),1)
  assert.equal(available(act(b,equip('jin','assault')),'traits','assault'),0)
  const copies=act(a,{...draw,rolls:Array(10).fill(0)})
  assert.equal(copies.gold,500)
  assert.equal(available(copies,'traits','assault'),10)
  const roll=(pool,key)=>(Object.keys(pool).indexOf(key)+.5)/Object.keys(pool).length
  const c=act({...camp,stage:10},{...draw,kind:'arts',rolls:Array(10).fill(roll(subArts,'longShot'))})
  assert.equal(c.gold,280)
  assert.equal(act(c,{type:'abilityLoadout',id:'jin',loadout:{...emptySlots(),arts:['longShot',null]}}),c)
  const d=act({...camp,stage:10},{...draw,rolls:Array(5).fill(roll(subTraits,'iron'))})
  assert.equal(d.gold,750)
  const owner={...d,roster:[...d.roster,'baek']}
  assert.equal(act(owner,equip('baek','iron')),owner)
})
test('old explicitly equipped skills credited once including a duplicate of a new base',()=>{
  let raw
  globalThis.localStorage={getItem:()=>raw,setItem:(_,s)=>{raw=s}}
  try{
    saveCampaign({...camp,roster:['yeon','baek','jin','yul'],lineup:['yeon','baek','jin','yul'],stock:undefined,abilityLoadouts:{baek:{traits:['iron','aide'],arts:['shieldWall',null]}}},'expedition')
    const s=loadCampaign('expedition')
    assert.equal(available(s,'traits','iron'),1)
    assert.equal(available(s,'traits','aide'),0)
    assert.equal(available(s,'arts','shieldWall'),1)
    saveCampaign(s,'expedition')
    assert.deepEqual(loadCampaign('expedition').stock,s.stock)
  }finally{delete globalThis.localStorage}
})

test('제외 전법은 뽑기에서 빠지고 저장한 보유분만 한 번 보상한다',()=>{
  assert.equal(subArts.ambush,undefined)
  assert.equal(subArts.deceive,undefined)
  assert.equal(baseSkills('가후').artId,'rock')
  assert.equal(baseSkills('법정').artId,'disrupt')
  let raw
  globalThis.localStorage={getItem:()=>raw,setItem:(_,s)=>{raw=s}}
  try {
    for(const stock of [undefined,{traits:{},arts:{ambush:2,deceive:1,heal:1}}]){
      const s=act(start,{type:'deploy'})
      const u=s.battle.units.find(u=>u.side==='ally')
      u.seven.loadout.arts=['ambush','heal']
      u.seven.cooldowns.ambush=1
      const id=u.id
      saveCampaign({...s,stock,lastDraw:{kind:'arts',ids:['deceive','heal']},
        abilityLoadouts:{[id]:{traits:[null,null],arts:['ambush','heal']}}},'expedition')
      const loaded=loadCampaign('expedition')
      assert.equal(loaded.gold,s.gold+(stock?240:80))
      assert.deepEqual(loaded.stock.arts,{heal:1})
      assert.deepEqual(loaded.abilityLoadouts[id].arts,[null,'heal'])
      assert.deepEqual(loaded.lastDraw.ids,['heal'])
      const state=loaded.battle.units.find(v=>v.id===id).seven
      assert.deepEqual(state.loadout.arts,[null,null])
      assert.equal(state.cooldowns.ambush,undefined)
      saveCampaign(loaded,'expedition')
      assert.equal(loadCampaign('expedition').gold,loaded.gold)
    }
  }finally{delete globalThis.localStorage}
})

test('137명 기본 능력 3종은 확정 배정표와 일치하고 병종 및 개별 중복 검사를 통과한다',()=>{
  const lines=readFileSync(new URL('../장수-능력-3슬롯-배정표.md',import.meta.url),'utf8').split(/\r?\n/)
  const names=new Set(), combinations=new Set()
  for(const line of lines){
    if(!/^\| [SABC] \|/.test(line)) continue
    const [grade,name,,stats,traitNames,artNames]=line.split('|').slice(1,-1).map(x=>x.trim())
    const skills=assignedSkills(name)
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
})

test('10·30전 승리 후 준비 화면에서 무료 슬롯이 열리고 보유 사본 교체 시 원래 기본 능력을 복구한다',()=>{
  const id='yeon',name=officerById[id].name
  const stock={traits:{assault:1,strategist:1,aide:1},arts:{heal:1,fire:1}}
  const custom={traits:['assault',null],arts:['heal',null]}
  const equip=(s,loadout)=>act(s,{type:'abilityLoadout',id,loadout})
  const locked={...camp,stage:9,stock}
  assert.equal(equip(locked,custom),locked)
  const open={...locked,stage:10}
  assert.equal(equip(open,{traits:[null,'assault'],arts:[null,'fire']}),open)
  assert.equal(equip(open,{traits:['aide',null],arts:[null,null]}),open)
  const equipped=equip(open,custom)
  assert.notEqual(equipped,open)
  assert.equal(available(equipped,'traits','assault'),0)
  assert.deepEqual(act(equipped,{type:'deploy'}).battle.units.find(u=>u.id===id).seven.loadout,custom)
  const returned=equip(equipped,emptySlots())
  assert.equal(available(returned,'traits','assault'),1)
  assert.equal(available(returned,'traits','strategist'),1)
  assert.deepEqual(act(returned,{type:'deploy'}).battle.units.find(u=>u.id===id).seven.loadout,assignedSlots(name,11))
  const thirty={...returned,stage:30}
  assert.deepEqual(act(thirty,{type:'deploy'}).battle.units.find(u=>u.id===id).seven.loadout,assignedSlots(name,31))
  assert.notEqual(equip(thirty,{traits:[null,'assault'],arts:[null,'fire']}),thirty)
})

test('기존 잠긴 대체 사본을 보존하되 전투에서는 해금 전까지 사용하지 않으며 반환도 가능하다',()=>{
  const id='yeon',name=officerById[id].name
  let raw
  globalThis.localStorage={getItem:()=>raw,setItem:(_,s)=>{raw=s}}
  try {
    const state={...camp,stage:9,stock:{traits:{assault:1,strategist:1},arts:{heal:1}},
      abilityLoadouts:{[id]:{traits:['strategist','assault'],arts:[null,'heal']}}}
    saveCampaign(state,'expedition')
    const restored=loadCampaign('expedition')
    // The newly free default strategist returns its formerly equipped stock copy.
    assert.equal(available(restored,'traits','strategist'),1)
    assert.equal(available(restored,'traits','assault'),0)
    assert.deepEqual(restored.abilityLoadouts[id],{traits:[null,'assault'],arts:[null,'heal']})
    assert.deepEqual(act(restored,{type:'deploy'}).battle.units.find(u=>u.id===id).seven.loadout,emptySlots())
    const stage31=act({...restored,stage:30},{type:'deploy'})
    const unit=stage31.battle.units.find(u=>u.id===id)
    assert.deepEqual(unit.seven.loadout,{traits:[assignedSkills(name).traits[1],'assault'],arts:[assignedSkills(name).arts[1],'heal']})
    unit.seven.cooldowns[unit.seven.loadout.arts[1]]=1
    saveCampaign(stage31,'expedition')
    const resumed=loadCampaign('expedition').battle.units.find(u=>u.id===id)
    assert.deepEqual(resumed.seven.loadout,unit.seven.loadout)
    assert.equal(resumed.seven.cooldowns.heal,1)
    const released=act(restored,{type:'abilityLoadout',id,loadout:emptySlots()})
    assert.equal(available(released,'traits','assault'),1)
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

test('무예를 맹공으로 통합해도 보유 수량이 보존되고 중복 장착되지 않는다',()=>{
  const save={
    stock:{traits:{martial:2,assault:1},arts:{}},
    abilityLoadouts:{baek:{traits:['martial','assault'],arts:[null,null]}},
    battle:{units:[{seven:{loadout:{traits:[null,'martial'],arts:[null,null]}}}]},
    lastDraw:{kind:'traits',ids:['martial','iron']}
  }
  mergeAssaultTraits(save)
  mergeAssaultTraits(save)
  assert.deepEqual(save.stock.traits,{assault:3})
  assert.deepEqual(save.abilityLoadouts.baek.traits,['assault',null])
  assert.deepEqual(save.battle.units[0].seven.loadout.traits,[null,'assault'])
  assert.deepEqual(save.lastDraw.ids,['assault','iron'])
})
