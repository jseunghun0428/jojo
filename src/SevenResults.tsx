import type { Battle, Unit } from './combat.ts'
import { sevenClasses, sevenOfficers } from './seven-abilities.ts'
import { contribution, freshStats, medicReturn } from './seven-stats.ts'

const counts = (map: Record<string, number>) => Object.entries(map).map(([name,n])=>name+' ×'+n).join(' · ') || '없음'
const total = (map: Record<string, number>) => Object.values(map).reduce((a,b)=>a+b,0)

function OfficerResult({unit}: {unit: Unit}) {
  const s = unit.stats ?? freshStats()
  return <details>
    <summary>{unit.name} · {sevenClasses[sevenOfficers[unit.name].troop].name}　{unit.hp} → {unit.currentHP}명 · 피해 {s.dealt}</summary>
    <p>받은 피해 {s.received} (분담 {s.shared}) · 회복 {s.healed} · 격파 {s.kills} · 최종 사기 {unit.morale}</p>
    <p>일반 {s.normal} · 물리 전법 {s.physical} · 군략 전법 {s.strategy} · 반격 {s.counter} · 화재 {s.fire} · 함정 {s.trap}</p>
    <p>일반 공격 {s.attacks}회 · 전법 {total(s.arts)}회　{counts(s.arts)}</p>
    <p>조건부 특기 {total(s.traits)}회　{counts(s.traits)}</p>
  </details>
}

export function SevenResults({battle,reward}: {battle:Battle; reward:number}) {
  const allies = battle.units.filter(u=>u.side==='ally' && !u.guest)
  const score = (u:Unit)=>contribution(u.stats ?? freshStats())
  const best = allies.slice().sort((a,b)=>score(b)-score(a))[0]
  const won = battle.result==='win'
  const lost = allies.reduce((n,u)=>n+u.hp-u.currentHP,0)
  return <section className="seven-results">
    <strong>{battle.round}라운드 · 군자금 +{won ? reward : 0} G · 의무대 복귀 {won ? medicReturn(lost,battle.research?.medic) : 0}명</strong>
    {best && score(best)>0 && <p>MVP　{best.name} · 기여도 {Math.round(score(best))}점</p>}
    {(['ally','enemy'] as const).map(side=>{
      const units = battle.units.filter(u=>u.side===side)
      const start = units.reduce((n,u)=>n+u.hp,0)
      const end = units.reduce((n,u)=>n+u.currentHP,0)
      return <details key={side}>
        <summary>{side==='ally'?'아군':'적군'}　{start} → {end}명 · {side==='ally'?'손실':'격파'} {start-end}명 ({((start-end)*100/Math.max(1,start)).toFixed(1)}%)</summary>
        {units.map(u=><OfficerResult key={u.id} unit={u}/>)}
      </details>
    })}
  </section>
}
