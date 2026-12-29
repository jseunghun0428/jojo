import { useState } from 'react'
import type { Campaign } from './campaign.ts'
import { chapters, EXPEDITION_CHAPTER_LENGTH, expeditionCampaign } from './expedition.ts'
import './expedition.css'

const numerals = ['一', '二', '三', '四', '五']
type Props = { state: Campaign; onStart: () => void; onResume: () => void; onLegacy: () => void; onTrial?: () => void }

export function ExpeditionTitle({ state, onStart, onResume, onLegacy, onTrial }: Props) {
  const saved = state.phase !== 'draft' || state.roster.length > 0
  const total = expeditionCampaign.stages.length
  const cleared = state.phase === 'complete' ? total : Math.max(0, state.stage - (state.phase === 'camp' ? 0 : 1))
  const current = Math.min(total - 1, cleared)
  const chapterSize = EXPEDITION_CHAPTER_LENGTH
  const [section, setSection] = useState<'home' | 'route' | 'guide'>('home')
  const [chapter, setChapter] = useState(Math.floor(current / chapterSize))
  const openChapter = (index: number) => { setChapter(index); setSection('route') }
  const start = () => {
    if (!saved || window.confirm('현재 칠령전기 원정 기록을 지우고 처음부터 시작할까요?')) onStart()
  }
  return <div className="expedition-shell">
    <header className="expedition-nav">
      <button className="expedition-brand" onClick={() => setSection('home')}><i aria-hidden="true">七</i> 칠령전기</button>
      <nav aria-label="원정 메뉴">{([['home', '원정 본영'], ['route', '전장 일람'], ['guide', '게임 안내']] as const).map(([id, label]) =>
        <button key={id} aria-current={section === id ? 'page' : undefined} onClick={() => setSection(id)}>{label}</button>)}</nav>
      <button className="legacy-link" onClick={onLegacy}>기존 원정 ↗</button>
    </header>
    <main className="expedition-content">
      {section === 'home' ? <>
        <section className="expedition-hero">
          <div className="hero-copy"><span className="hero-kicker">삼국지 전술 로그라이크</span>
            <h1>칠령전기<span>七嶺戰記</span></h1>
            <p>황건의 난에서 오장원까지.<br />장수를 모아 {total}개 전장을 돌파하세요.</p>
            <div className="expedition-actions">
              <button className="march" onClick={saved ? onResume : start}>{saved ? '원정 이어하기' : '원정 시작'} <span aria-hidden="true">⟶</span></button>
              <button onClick={saved ? start : () => setSection('route')}>{saved ? '새 원정' : '전장 살펴보기'}</button>
            </div>
          </div>
        </section>
        <section className="chapter-section"><div className="chapter-heading"><h2>원정 노정</h2><span>전장 돌파 <b>{String(cleared).padStart(2, '0')}</b> / {total}</span></div>
          <div className="chapter-track">{chapters.map((item, i) => <button className="chapter-card" key={item.name}
            data-active={i === Math.floor(current / chapterSize)} onClick={() => openChapter(i)}>
            <span className="chapter-seal" aria-hidden="true">{item.seal}</span>
            <small>제 {numerals[i]} 장</small><strong>{item.name}</strong>
            <span className="chapter-range">{String(i * chapterSize + 1).padStart(2, '0')} — {(i + 1) * chapterSize} <span aria-hidden="true">↗</span></span>
          </button>)}</div>
        </section>
      </> : section === 'route' ? <section className="expedition-ledger">
        <h1>전장 일람</h1>
        <div className="ledger-tabs" role="group" aria-label="장 선택">{chapters.map((item, i) =>
          <button key={item.name} aria-pressed={i === chapter} onClick={() => setChapter(i)}>{item.name}</button>)}</div>
        <ol className="stage-index" start={chapter * chapterSize + 1}>{expeditionCampaign.stages.slice(chapter * chapterSize, (chapter + 1) * chapterSize).map(stage =>
          <li key={stage.number}><b>{String(stage.number).padStart(2, '0')}</b><strong>{stage.name}</strong>
            <span>{stage.expedition?.landscape} · {stage.expedition?.chief ? stage.expedition.chief + ' 격파' : '적군 전멸'}</span>
            <small>{stage.number <= cleared ? '돌파' : stage.number === current + 1 ? '현재 전장' : '미도달'}</small>
            {stage.expedition?.approach && <span className="stage-approach">{stage.expedition.approach}</span>}
            <span className="stage-officers">적장 {stage.enemies.length}명 · {stage.enemies.map(unit => unit.name).join(' · ')}</span></li>)}</ol>
      </section> : <section className="expedition-ledger expedition-guide"><h1>게임 안내</h1>
        <h2>출전과 조작</h2><p>최초 편성에서만 S 4점, A 3점, B 2점, C 1점으로 코스트 10 안에서 장수를 고르고 총대장을 지정하세요. 방패병·창병·기병·노병의 4병종이 출전합니다. 전장에서는 부대 순서에 맞춰 이동할 육각 칸을 고릅니다. 현재 칸을 누르면 제자리에서 공격·전법을 사용할 수 있습니다.</p>
        <h2>특기와 전법</h2><p>모든 장수는 장수별로 정해진 특기 3종과 전법 3종을 가집니다. 아군과 적군 모두 첫 전장부터 특기와 전법을 각각 3종씩 무료로 사용합니다. 이전 원정에서 보유한 능력이 있으면 출전 편성에서 해금된 2·3번 칸에 장착할 수 있습니다. 기본 능력으로 복구하면 교체한 능력을 보관함으로 반환합니다. 획득한 능력 한 개는 한 장수만 장착할 수 있습니다. 병종 한정 전법은 해당 병종만 장착할 수 있습니다. 전법에는 기력 소모가 없으며 각각 독립된 0~1턴 쿨타임을 사용합니다. 0턴 전법은 다음 자기 차례에, 1턴 전법은 한 차례를 건너뛴 뒤 다시 사용할 수 있습니다. 적장도 같은 규칙으로 전법을 사용합니다.</p>
        <h2>사기</h2><p>기본 50으로 시작합니다. 적 격파 +10, 대기 +5, 아군 전멸 -5입니다. 출전 병력의 50%와 25% 이하가 되면 각각 전투당 한 번씩 10이 감소합니다. 일반 공격이나 날짜 변경으로 오르지 않습니다.</p><p>붕괴(0~20)는 주는 피해 -10%와 받는 피해 +5%, 저하(21~40)는 주는 피해 -5%입니다. 평정(41~60)은 기본 상태입니다. 고양(61~80)은 주는 피해 +5%, 사기충천(81~100)은 주는 피해 +10%와 받는 피해 -5%입니다.</p>
        <h2>병력 배치</h2><p>새 원정은 최초 편성 장수당 병력 1,000명, 배치 상한 1,000명으로 시작합니다. 장수를 영입해도 총병력은 늘지 않으며 예비 병력을 배정해야 출전할 수 있습니다. 야영지에서 병력을 100명 단위로 재배치하세요. 군자금으로 예비 병력을 모집하세요. 군사 연구소의 군제 개혁은 모든 장수의 배치 상한만 100명씩 높입니다. 이후 영입하는 장수에게도 같은 상한이 적용되며 실제 병력은 자동 충원되지 않습니다. 전투 중 총 회복량은 부대별 출전 병력의 20%까지입니다.</p>
        <h2>승리와 재도전</h2><p>각 장의 중간 보스전과 결전은 지정된 장수 격파가 목표입니다. 승리하면 생존 병력을 100명 단위로 이월하고 손실을 총병력에서 차감합니다. 승전 보상은 군자금입니다. 야영지에서 장수 영입, 병력 모집, 군사 연구에 사용하세요. 연구는 이번 원정 동안 유지되며 전용·서브 전법에 동일한 기준으로 적용됩니다. 다음 전투는 모든 전법이 사용 가능한 상태로 시작합니다. 승패 화면에서 아군 또는 적군을 펼친 뒤 무장 이름을 누르면 피해·회복·전법 내역을 볼 수 있습니다. 총대장이 쓰러지면 같은 전장에 다시 도전할 수 있습니다.</p>
        {onTrial && <button onClick={onTrial}>개발용 시험 전투 열기</button>}
      </section>}
    </main>
  </div>
}
