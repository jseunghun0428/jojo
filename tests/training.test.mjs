import assert from 'node:assert/strict'
import test from 'node:test'
import { campaignReducer, createCampaign, draftCost, loadCampaign, saveCampaign } from '../src/campaign.ts'
import { officers, officerById } from '../src/data.ts'
import { expeditionCampaign } from '../src/expedition.ts'
import { baseSkills, emptySlots, hasTrait, sevenArts, sevenOfficers, subArts, subTraits, validSevenLoadout } from '../src/seven-abilities.ts'
import { gradeOf, openingIds, termsFor } from '../src/seven-ranks.ts'
import { available } from '../src/training.ts'

const act = (s,a) => campaignReducer(s,a,expeditionCampaign)
const start = act(createCampaign(true),{type:'recommended'})
const camp = {...start,phase:'camp',gold:1000}
test('grade pricing and opening candidates are expedition-only',()=>{
  assert.equal(openingIds.length,12)
  assert.equal(draftCost(start.roster,true),10)
  assert.deepEqual(start.roster.map(id=>officerById[id].name),['조조','조인','하후연','우금'])
  assert.equal(act(start,{type:'draft',id:'ha'}),start)
  assert.deepEqual(['S','A','B','C'].map(g=>officers.filter(o=>gradeOf(o.name)===g).length),[10,16,16,10])
  for(const {id,name} of officers){
    if(start.roster.includes(id)) continue
    const price=termsFor(name).price
    const offer={...camp,gold:price-1,offers:{officers:[id],treasures:[]}}
    const buy={type:'buy',kind:'officers',id}
    assert.equal(act(offer,buy),offer)
    assert.equal(act({...offer,gold:price},buy).gold,0)
  }
})
test('every base skill matches rank and class, enemy extras unlock at 11 and 31',()=>{
  for(const name of Object.keys(sevenOfficers)){
    const b=baseSkills(name)
    assert.equal(!!b.traitId,['B','C'].includes(b.grade))
    assert.equal(!!b.artId,b.grade!=='S')
    assert.ok(b.trait.name && b.art.name && (!b.art.troop || b.art.troop===sevenOfficers[name].troop),name)
  }
  for(let n=1;n<=50;n++){
    const battle=act(n===1?start:{...camp,stage:n-1},{type:'deploy'}).battle
    for(const u of battle.units){
      const count=u.side==='ally'?1:n>=31?3:n>=11?2:1
      const arts=sevenArts(u.name,u.seven)
      assert.equal(new Set(arts.map(a=>a.id)).size,count)
      assert.equal(arts.length,count)
      const b=baseSkills(u.name)
      assert.equal(arts[0].art,b.art)
      assert.ok(validSevenLoadout(u.name,u.seven.loadout))
      assert.equal(u.seven.loadout.traits.filter(Boolean).length,count-1)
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
  const a=act(s,equip('yeon','assault'))
  assert.equal(available(a,'traits','assault'),0)
  assert.equal(act(a,equip('jin','assault')),a)
  const b=act(a,equip('yeon',null))
  assert.equal(available(b,'traits','assault'),1)
  assert.equal(available(act(b,equip('jin','assault')),'traits','assault'),0)
  const copies=act(a,{...draw,rolls:Array(10).fill(0)})
  assert.equal(copies.gold,500)
  assert.equal(available(copies,'traits','assault'),10)
  const roll=(pool,key)=>(Object.keys(pool).indexOf(key)+.5)/Object.keys(pool).length
  const c=act(camp,{...draw,kind:'arts',rolls:Array(10).fill(roll(subArts,'longShot'))})
  assert.equal(c.gold,280)
  assert.equal(act(c,{type:'abilityLoadout',id:'jin',loadout:{...emptySlots(),arts:['longShot',null]}}),c)
  const d=act(camp,{...draw,rolls:Array(5).fill(roll(subTraits,'iron'))})
  assert.equal(d.gold,750)
  assert.equal(act(d,equip('baek','iron')),d)
})
test('old explicitly equipped skills credited once including a duplicate of a new base',()=>{
  let raw
  globalThis.localStorage={getItem:()=>raw,setItem:(_,s)=>{raw=s}}
  try{
    saveCampaign({...camp,stock:undefined,abilityLoadouts:{baek:{traits:['iron','aide'],arts:['shieldWall',null]}}},'expedition')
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
      assert.deepEqual(state.loadout.arts,[null,'heal'])
      assert.equal(state.cooldowns.ambush,undefined)
      saveCampaign(loaded,'expedition')
      assert.equal(loadCampaign('expedition').gold,loaded.gold)
    }
  }finally{delete globalThis.localStorage}
})
