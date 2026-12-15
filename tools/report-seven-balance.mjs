import {sevenOfficers} from '../src/seven-abilities.ts'
import {readFileSync,writeFileSync} from 'node:fs'
const read=file=>JSON.parse(readFileSync(file,'utf8'))
const before=read(process.argv[2]), after=read(process.argv[3])
const sum=(rows,f)=>rows.reduce((s,r)=>s+f(r),0)
const mean=(rows,k)=>(sum(rows,r=>r[k])/rows.length).toFixed(2)
const pct=n=>(100*n).toFixed(1)+'%'
const wins=g=>g.filter(r=>r.result==='win').length
const max=g=>Math.max(...g.map(r=>r.rounds))
const group=(rows,fn)=>Object.entries(Object.groupBy(rows,fn))
const unique=rows=>[...new Map(rows.map(r=>[r.sample,r])).values()]
const independent=data=>data.rows.filter(r=>r.mode==='independent')
const base=data=>independent(data).filter(r=>r.team==='추천' && !r.preset)
const standard=data=>base(data).filter(r=>r.plan==='균형')
const runs=data=>group(data.rows.filter(r=>r.mode==='campaign'),r=>[r.team,r.plan,r.preset,r.seed].filter(Boolean).join('/'))
const lines=['# 밸런스 검증 결과 · 2026-12-15', '',
  '이 문서는 방패병 조정 시점의 기록이다. 이후 변경은 [후반 일반전 검증](후반-일반전-검증.md)을 참고한다. 자동 전투의 정책 비교다. 실제 플레이어의 승률로 해석할 수 없다. [조정 이유와 남은 문제](밸런스-변경이력.md)를 함께 참고한다.',
  '', '## 재현 방법', '', '작업 루트에서 Node 24로 실행한다. 원본 JSON은 Git에서 제외되는 .local 파일이다. 마지막 명령은 이 보고서의 표를 다시 생성한다.', '',
  '```powershell',
  'node --experimental-strip-types tools/check-seven-balance.mjs before.json.local --baseline',
  'node --experimental-strip-types tools/check-seven-balance.mjs after.json.local --pre-late',
  'node --experimental-strip-types tools/report-seven-balance.mjs before.json.local after.json.local 밸런스-검증결과.md',
  '```', '',
  '조정 전은 방패병 기본 공격 13·방어 12, 조정 후는 15·14다. 다른 조건은 같다. 두 진영 모두 실제 전투 엔진과 동일한 AI를 쓴다. 600행동 또는 60라운드 초과 시 한도 중단으로 분리한다. 위치 중복·행동 거절·부대별 병력과 회복 장부 불일치·쿨타임 범위 오류는 실행을 실패시킨다.',
  '', '## 실험 설계', '',
  '- 독립 전장은 이전 전장을 모두 클리어했을 때의 누적 군자금으로 매번 새로 구매한다. 과거 손실·영입 없이 4명이며 상한 증가분을 실제 비용으로 모집한다. 1전은 공통 시작이다. 승패를 연속 원정에 이식하지 않는다.',
  '- 연속 원정은 캠페인 리듀서로 영입 후보 추첨, 승리 정산, 병력 이월, 연구와 충원을 진행한다. 시드 7과 42의 선형 합동 난수로 후보를 뽑고 100 G를 남길 수 있는 첫 후보 1명을 사서 5인으로 편성한다. 영입 시 병력 0을 확인한다. 실제 손실을 우선 충원하고 남은 돈으로 연구한다. 첫 패배에서 중단하고 재도전의 군자금 불변과 통계 초기화를 검사한다. 마지막 승리 보상도 잔여액에 포함한다.',
  '- 연구는 아래 순서에서 현재 단계 ÷ 등장 횟수가 가장 낮은 항목을 우선한다. 동률이면 왼쪽 우선이다. 절반은 야영지 가용액의 절반을 연구비 한도로 둔다. 지정한 항목을 모두 마치면 잔액을 보유한다. 군제 개혁 때 추가 병력을 위한 모집비도 확보한다.',
  '- 첫 장수가 총대장이다. 실험군은 실제 등록 아군 4명을 최초 선택 제한만 풀어 배치하며 연속 원정에서 제외한다. 기본 슬롯 외 공격은 무예·책사와 강타·열화, 생존은 간파·의술과 치료·견수를 함께 사용한다.',
  '- 동일 전투는 sample 번호로 공유한다. 조건표는 각 경로의 결과이며 무장·병종·빈도는 독립 전투를 중복 제거했다. 손실률은 전장별 순손실률의 산술 평균이다. 출전 천 명당 피해는 합계 기준이다. 총대장이 패배하면 다른 장수가 살아 있어도 시뮬레이션은 끝난다.',
  '', ...Object.entries(after.plans).map(([k,v])=>'- '+k+' 연구 선호 순서 '+(v.join(' → ')||'구매 없음'))]
function table(title,headers,rows){
  lines.push('','## '+title,'','|'+headers.join('|')+'|','|'+headers.map(()=>'---').join('|')+'|',...rows.map(row=>'|'+row.join('|')+'|'))
}
const plans=Object.keys(after.plans)
table('추천 편성 독립 전장 연구별 비교',['연구','이전 승','이후 승','이후 패','평균 라운드 전→후','최대','아군 손실','적군 손실','50전 진입 잔액'],plans.map(k=>{
  const [a,b]=[before,after].map(d=>base(d).filter(r=>r.plan===k))
  return [k,wins(a),wins(b),b.filter(r=>r.result==='loss').length,mean(a,'rounds')+'→'+mean(b,'rounds'),max(b),pct(sum(b,r=>r.allyLoss)/50),pct(sum(b,r=>r.enemyLoss)/50),b.at(-1).gold]
}))
table('균형 연구 편성별 독립 비교',['편성','출전 장수','구분','승/50','평균','아군 손실'],group(independent(after).filter(r=>r.plan==='균형'),r=>r.team+(r.preset??'')).map(([k,g])=>[k,after.teams[g[0].team],g[0].experimental?'실험':'가능',wins(g),mean(g,'rounds'),pct(sum(g,r=>r.allyLoss)/g.length)]))
table('전장별 독립 결과',['전장',...plans,'균형 라운드 전→후','균형 아군 손실','균형 적군 손실'],standard(after).map((r,i)=>[r.stage+(r.boss?' 보스':''),...plans.map(p=>({win:'승',loss:'패',limit:'한도'})[base(after).find(x=>x.stage===r.stage&&x.plan===p).result]),standard(before)[i].rounds+'→'+r.rounds,pct(r.allyLoss),pct(r.enemyLoss)]))
const segments=[['1~10',r=>r.stage<=10&&!r.boss],['11~30',r=>r.stage>10&&r.stage<=30&&!r.boss],['31~50',r=>r.stage>30&&!r.boss],['보스',r=>r.boss]]
table('균형 연구 추천 편성 구간별 길이',['구간','평균 전','평균 후','최대 후','승리 후'],segments.map(([name,f])=>{
  const [a,b]=[before,after].map(d=>standard(d).filter(f))
  return [name,mean(a,'rounds'),mean(b,'rounds'),max(b),wins(b)+'/'+b.length]
}))
const first=g=>g.find(r=>r.result!=='win')?.stage??'완주'
table('연속 원정 결산',['편성/연구/선택 슬롯/시드','첫 중단 전→후','승','평균','최대','아군 손실','적군 손실','수입','모집','영입','연구','잔여'],runs(after).map(([name,g],i)=>{
  const income=sum(g,r=>r.income),costs=['troops','hire','research'].map(k=>sum(g,r=>r.costs[k]))
  return [name,first(runs(before)[i][1])+'→'+first(g),wins(g),mean(g,'rounds'),max(g),pct(sum(g,r=>r.allyLoss)/g.length),pct(sum(g,r=>r.enemyLoss)/g.length),income,...costs,income-sum(costs,x=>x)]
}))
const samples=unique(independent(after))
const units=samples.flatMap(r=>r.units)
const ally=units.filter(u=>u.side==='ally')
const labels={shield:'방패병',spear:'창병',cavalry:'기병',crossbow:'노병'}
function unitSummary(k,g){
  return [k,g.length,pct(g.filter(u=>u.end>0).length/g.length),mean(g,'dealt'),mean(g,'healed'),mean(g,'shared'),(1000*sum(g,u=>u.dealt)/sum(g,u=>u.start)).toFixed(1)]
}
const headers=['대상','출전','생존율','평균 피해','평균 회복','평균 분담','출전 천 명당 피해']
table('아군 병종별 성과',headers,group(ally,u=>u.troop).map(([k,g])=>unitSummary(labels[k],g)))
table('아군 무장별 성과',headers,group(ally,u=>u.name).map(([k,g])=>unitSummary(k,g)))
function counts(rows){
  const c={}
  for(const row of rows) for(const [k,n] of Object.entries(row)) c[k]=(c[k]??0)+n
  return Object.entries(c).sort((a,b)=>b[1]-a[1])
}
lines.push('','## 행동·발동 빈도','')
for(const side of ['ally','enemy']){
  const bands=counts(samples.map(r=>r.morale[side]))
  const n=sum(bands,p=>p[1])
  lines.push((side==='ally'?'아군':'적군')+' 차례 시작 시 사기 분포 '+bands.map(([k,v])=>k+' '+pct(v/n)).join(', '),'')
  for(const k of ['arts','traits']){
    const c=counts(units.filter(u=>u.side===side).map(u=>u[k]))
    lines.push((k==='arts'?'전법 사용':'특기 발동')+' 상위 10개 '+c.slice(0,10).map(([k,v])=>k+' '+v+'회').join(', '),'')
  }
}
const traits=new Set(counts(units.map(u=>u.traits)).map(([name])=>name))
const seen=new Set(units.map(u=>u.name))
const missing=Object.entries(sevenOfficers).filter(([name,o])=>seen.has(name) && !traits.has(o.trait.name))
lines.push('독립 전투에 출전했으나 전용 특기명이 집계되지 않은 무장 (상시 보정 포함) '+missing.map(([name,o])=>name+'·'+o.trait.name).join(', '),'')
lines.push('독립 조건의 서로 다른 전투 '+samples.length+'개를 무장·병종·빈도 집계에 사용했다. 전체 고유 전투 수는 조정 전 '+before.unique+'개, 후 '+after.unique+'개다. 행동 한도 도달은 전 '+unique(before.rows).filter(r=>r.result==='limit').length+'건, 후 '+unique(after.rows).filter(r=>r.result==='limit').length+'건이다.')
const example=runs(after).map(([,g])=>g).sort((a,b)=>wins(b)-wins(a))[0]
table('최다 승리 경로의 전장별 군자금 ('+[example[0].team,example[0].plan,example[0].seed].join('/')+')',
  ['전장','진입 전 모집','영입','연구','입장 잔액','승리 수입','정산 직후','예비 병력','군제 단계'],
  example.map(r=>[r.stage,r.costs.troops,r.costs.hire,r.costs.research,r.gold,r.income,r.gold+r.income,r.reserve,r.research.capacity??0]))
writeFileSync(process.argv[4],lines.join('\n')+'\n')
