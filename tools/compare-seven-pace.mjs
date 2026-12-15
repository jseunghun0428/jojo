import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'

const read=path=>JSON.parse(readFileSync(path,'utf8'))
const before=read(process.argv[2]??'late-before.json.local')
const after=read(process.argv[3]??'late-after.json.local')
assert.equal(before.originalPace,true)
assert.equal(after.originalPace,false)
for(const key of ['classes','teams','plans','presets']) assert.deepEqual(before[key],after[key])
const late=r=>r.stage>=31 && !r.boss
const standard=r=>r.team==='추천' && r.plan==='균형' && !r.preset
const id=r=>[r.mode,r.team,r.plan,r.preset,r.seed,r.stage].join('/')
const sum=(g,f)=>g.reduce((n,r)=>n+f(r),0)
const mean=(g,f)=>sum(g,f)/g.length
const pct=n=>(100*n).toFixed(1)+'%'
const count=(g,f)=>g.filter(f).length
const total=(r,side,key)=>sum(r.units.filter(u=>u.side===side),u=>u[key])
const inRange=r=>r.rounds>=8 && r.rounds<=12
const stats=g=>({
  '전투':g.length,'승':count(g,r=>r.result==='win'),'8~12':count(g,inRange),
  '평균':mean(g,r=>r.rounds).toFixed(2),'최소':Math.min(...g.map(r=>r.rounds)),
  '최대':Math.max(...g.map(r=>r.rounds)),'손실':pct(mean(g,r=>r.allyLoss)),
  '대기':pct(sum(g,r=>r.waits)/sum(g,r=>r.turns)),
  '첫 피해':mean(g,r=>r.firstHit).toFixed(2),
  '적 시작':Math.round(mean(g,r=>total(r,'enemy','start'))),
  '적 회복':Math.round(mean(g,r=>total(r,'enemy','healed'))),
  '아군 라운드당 피해':Math.round(sum(g,r=>total(r,'ally','dealt'))/sum(g,r=>r.rounds))
})
const independent=data=>data.rows.filter(r=>r.mode==='independent')
const original=new Map(independent(before).map(r=>[id(r),r]))
assert.equal(original.size,independent(after).length)
for(const r of independent(after)){
  const prev=original.get(id(r))
  assert.ok(prev,id(r))
  for(const key of ['costs','research','funds','gold','reserve']) assert.deepEqual(r[key],prev[key],id(r))
  if(!late(r)) assert.deepEqual(r,prev,id(r))
}
for(const data of [before,after]){
  assert.ok(data.rows.every(r=>r.result==='win' || r.result==='loss'))
  const rows=independent(data).filter(standard)
  const focus=rows.filter(late)
  assert.equal(focus.length,16)
  console.log(data.originalPace?'변경 전':'변경 후',data.unique)
  console.table(Object.fromEntries([21,31,41].map(n=>[n+'~'+(n+9),stats(rows.filter(r=>!r.boss && r.stage>=n && r.stage<n+10))])))
  console.table(Object.fromEntries(Object.keys(data.plans).map(plan=>[plan,stats(independent(data).filter(r=>late(r) && r.team==='추천' && !r.preset && r.plan===plan))])))
  for(const [name,run] of Object.entries(Object.groupBy(data.rows.filter(r=>r.mode==='campaign'),r=>[r.team,r.plan,r.preset,r.seed].join('/')))){
    const group=run.filter(late)
    if(group.length) console.log(name,run.at(-1).stage,run.at(-1).result,stats(group))
  }
}
console.table(independent(after).filter(r=>standard(r)&&late(r)).map(r=>{
  const prev=original.get(id(r))
  return {전장:r.stage,전:prev.rounds,후:r.rounds,승패:prev.result+' → '+r.result,이전손실:pct(prev.allyLoss),이후손실:pct(r.allyLoss)}
}))
