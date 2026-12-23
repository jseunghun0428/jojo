import { SevenResults } from './SevenResults.tsx'
import { navalLessons, navalTraining, resolveDeployment, ships, siegeEquipment } from './deployments.ts'
import type { Loadout } from './deployments.ts'
import { TACTIC_ENERGY_COST, warArtEnergyCost, warArts } from './war-arts.ts'
import type { WarArtId } from './war-arts.ts'
import { createContext, useContext, useEffect, useReducer, useRef, useState } from 'react'
import type { Dispatch } from 'react'
import BattleMap from './BattleMap.tsx'
import { LocalGraphicsContext, useLocalGraphics } from './local-graphics.ts'
import { officerStatLabels } from './officer-attributes.ts'
import { fieldLimitFor, joTerrainId, webCampaign } from './jo-game.ts'
import type { CampaignData, JoProfile } from './jo-game.ts'
import { createWebHexCampaign } from './hex-stages.ts'
import { expeditionTroopClasses, expeditionTroopFor, roles, troopClasses, troopClassFor, troopSpecialtyNames } from './unit-classes.ts'
import type { Role, TroopClass } from './unit-classes.ts'
import { campaignReducer, createCampaign, draftCost, expeditionReward, initialProgression, loadCampaign, requiredShipIds, saveCampaign, settleClear } from './campaign.ts'
import type { Action, Campaign } from './campaign.ts'
import { attackCells, attributesOf, battleAttributes, canAttack, controlStatus, deploymentPreviews, extinguishCells, extinguishChance, forecastExchange, initiativeQueue, isBurning, key, movementCost, movementLimit, movementPath, movesFor, physicalStats, playBattle, strategyPreviews, terrainAt, troopArtPreviews, unitAt, warArtArea, warArtCells, warArtEffect, warArtsFor } from './combat.ts'
import type { Battle, BattleAction, Unit } from './combat.ts'
import { startTrial, trialSetup } from './trial-battle.ts'
import type { TrialSetup } from './trial-battle.ts'
import type { Stage } from './data.ts'
import { DRAFT_LIMIT, FIELD_LIMIT, STAGE_COUNT, TROOP_SCALE, items, officerById, stageImage, starterIds, statLabels, terrains, treasureById } from './data.ts'
import { campaignWithStages, loadStageCatalog, loadStageSources } from './stage-library.ts'
import type { StageEntry } from './stage-library.ts'
import type { ItemId, Point } from './data.ts'
import { ExpeditionTitle } from './ExpeditionTitle.tsx'
import { EXPEDITION_FIELD_LIMIT, TROOP_STEP, assignedTroops, assignmentLimit, expeditionCampaign, isLateRegularStage, enemyResearchFor, TROOP_LIMIT, troopBudget, troopCapacity } from './expedition.ts'
import { studies, studyIds, tiers, unlockedTier, studyCost, recruitCounts, recruitCost } from './research.ts'
import { openingIds, termsFor, gradeOf } from './seven-ranks.ts'
import { abilityStage, available, drawPrice, pools } from './training.ts'
import { moraleBand, assignedSkills, baseSkills, emptySlots, resolveSevenSlots, unlockedExtraSlots, sevenArtDescription, sevenArtKind, sevenArtKinds, sevenArts, sevenClasses, sevenOfficers, subArts, subTraits } from './seven-abilities.ts'
import type { SevenClass, SevenLoadout } from './seven-abilities.ts'
import { lateBattleFactors, lateBattleMultiplier, lateBattleStart, sevenArtArea, sevenArtPreview, sevenArtTargets, sevenEffect } from './seven-combat.ts'

type ScreenProps = { state: Campaign; dispatch: Dispatch<Action>; data: CampaignData }
type TroopFilterValue = TroopClass | "shield" | ""
const TroopLabels = createContext<Readonly<Record<string, string>>>(troopClasses)
const sevenFilterFor = (name: string) => ({ shield: 'shield', spear: 'infantry', cavalry: 'cavalry', crossbow: 'ranged' } as const)[sevenOfficers[name].troop]
function ClassLabel({ role, jo, troopClass, name }: { role: Role; jo?: JoProfile; troopClass?: TroopClass; name?: string }) {
  const kind = troopClass ?? troopClassFor(role, jo?.classId)
  const labels = useContext(TroopLabels)
  if (labels === expeditionTroopClasses && name && sevenOfficers[name]) return <>{sevenClasses[sevenOfficers[name].troop].name}</>
  return <>{labels === expeditionTroopClasses ? labels[expeditionTroopFor(role)] : kind ? labels[kind] : '분류 보류'}</>
}
const itemIds = Object.keys(items) as ItemId[]
const stageNumber = (stage: number) => String(stage).padStart(2, '0')

function RoleIcon({ role, name }: { role: Role; name: string }) {
  const portrait = useContext(LocalGraphicsContext)?.portraits[name]
  const [failed, setFailed] = useState<string>()
  if (portrait && portrait !== failed) {
    return <img className="role-icon officer-portrait" src={portrait} alt="" onError={() => setFailed(portrait)} />
  }
  return <span aria-hidden="true" className={`role-icon ${roles[role].sprite}`}>{roles[role].symbol}</span>
}

function OfficerAttributes({ attributes }: { attributes: readonly number[] }) {
  return <small className="officer-attributes">
    {attributes.map((value, index) => <span key={officerStatLabels[index]}>{officerStatLabels[index]} {value}</span>)}
  </small>
}

function TroopFilter({ value, onChange, landOnly }: { value: TroopFilterValue; onChange: (value: TroopFilterValue) => void; landOnly?: boolean }) {
  const labels = useContext(TroopLabels)
  return <select aria-label="병종 필터" value={value} onChange={(event) => onChange(event.target.value as TroopFilterValue)}>
    <option value="">전체 병종</option>
    {Object.entries(labels).filter(([id]) => id !== 'siege' || (!landOnly && labels !== expeditionTroopClasses)).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
  </select>
}

function Draft({ state, dispatch, data }: ScreenProps) {
  const [troopFilter, setTroopFilter] = useState<TroopFilterValue>('')
  const cost = draftCost(state.roster, data.expedition)
  return <section className="panel draft-panel">
      <div className="panel-heading">
        <div><h1>최초 장수 편성</h1><p>장수를 고르고 총대장을 지정하세요.{data.expedition && " S 4 · A 3 · B 2 · C 1점 (최초 편성만 적용)"}</p></div>
        <strong className="counter">코스트 <b>{cost}</b> / {DRAFT_LIMIT}</strong>
      </div>
      <TroopFilter value={troopFilter} onChange={setTroopFilter} landOnly={data.source === 'jo'} />
      <div className="draft-grid">
        {(data.expedition ? openingIds : starterIds).filter((id) => !troopFilter || (data.expedition ? sevenFilterFor(officerById[id].name) : data.source === 'jo' ? resolveDeployment(officerById[id].role, data.officers[id]?.classId, state.troopClasses?.[id]).troopClass
          : troopClassFor(officerById[id].role, data.officers[id]?.classId)) === troopFilter).map((id) => {
          const officer = officerById[id]
          const points = data.expedition ? termsFor(officer.name).cost : officer.cost
          const active = state.roster.includes(id)
          const captain = state.captain === id
          return <article className={`officer-card ${active ? 'chosen' : ''}`} key={id}>
            <button className="officer-select" aria-pressed={active} disabled={!active && cost + points > DRAFT_LIMIT}
              onClick={() => dispatch({ type: 'draft', id })}>
              <RoleIcon role={officer.role} name={officer.name} />
              <span><strong>{data.expedition && <Rank name={officer.name} />}{officer.name}</strong><small><ClassLabel role={officer.role} name={officer.name} jo={data.officers[id]} /></small><OfficerAttributes attributes={attributesOf({ name: officer.name, player: true })} />{data.expedition && <small>{baseSkills(officer.name).trait.name} · {baseSkills(officer.name).art.name}</small>}</span>
              <span className="officer-cost" aria-label={`코스트 ${points}`}>{points}</span>
            </button>
            {active && <button className="captain-choice" disabled={captain} onClick={() => dispatch({ type: 'captain', id })}>
              {captain ? '◆ 총대장' : '총대장 지정'}
            </button>}
          </article>
        })}
      </div>
      <div className="draft-footer">
        <button className="secondary" onClick={() => dispatch({ type: 'recommended' })}>추천 편성</button>
        <button className="primary" disabled={!state.captain || cost > DRAFT_LIMIT} onClick={() => dispatch({ type: 'confirmDraft' })}>편성 완료</button>
      </div>
  </section>
}

function SevenAbilityEditor({ id, state, dispatch }: Pick<ScreenProps, 'state' | 'dispatch'> & { id: string }) {
  const name = officerById[id].name, officer = sevenOfficers[name]
  const base = baseSkills(name)
  const assigned = assignedSkills(name)
  const loadout = state.abilityLoadouts?.[id] ?? emptySlots()
  const stage = abilityStage(state)
  const unlocked = unlockedExtraSlots(stage)
  const effective = resolveSevenSlots(name, stage, loadout)
  const change = (kind: keyof SevenLoadout, slot: number, value: string) => {
    const next: SevenLoadout = { traits: [...loadout.traits], arts: [...loadout.arts] }
    next[kind][slot] = value || null
    dispatch({ type: 'abilityLoadout', id, loadout: next })
  }
  return <details className="ability-editor">
    <summary>특기·전법 편성 · {base.trait.name} / {base.art.name}</summary>
    <p><strong>특기 1 · {base.traitId ? "공용 고정" : "미배정"} · {base.trait.name}</strong><small>{base.trait.description}</small></p>
    <p><strong>전법 1 · 공용 고정 · {base.art.name}</strong><small>{sevenArtDescription(base.art)}</small></p>
    <small>2번은 11전, 3번은 31전에 기본 능력을 무료로 해금합니다. 해금된 칸은 수련소에서 얻은 능력으로 교체하거나 기본 능력으로 복구할 수 있습니다.</small>
    {(['traits', 'arts'] as const).map(kind => {
      const label = kind === 'traits' ? '특기' : '전법'
      const items = kind === 'traits' ? subTraits : subArts
      const description = (key: string) => kind === 'traits' ? subTraits[key].description : sevenArtDescription(subArts[key])
      return <fieldset key={kind}><legend>추가 {label} · {unlocked}/2 해금</legend>
        {loadout[kind].map((selected, slot) => {
          const defaultId = assigned[kind][slot + 1]
          const active = effective[kind][slot]
          const locked = slot >= unlocked
          return <label key={slot}>{label} {slot + 2}{locked && ` · ${slot === 0 ? 11 : 31}전 해금 예정`}
            {locked ? <>
              <strong>기본 예정 · {items[defaultId].name}</strong>
              <small>{description(defaultId)}</small>
              {selected && <>
                <small>보관 중인 교체 능력 · {items[selected].name} (해금 후 적용)</small>
                <button type="button" className="secondary" onClick={() => change(kind, slot, '')}>교체 능력 반환</button>
              </>}
            </> : <>
              <select aria-label={`${name} 추가 ${label} ${slot + 2}`} value={selected ?? ''}
                onChange={event => change(kind, slot, event.target.value)}>
                <option value="">기본 · {items[defaultId].name}</option>
                {Object.entries(items).filter(([key, item]) =>
                  !assigned[kind].includes(key) &&
                  (key === selected || available(state,kind,key) > 0) &&
                  (!('troop' in item) || !item.troop || item.troop === officer.troop))
                  .map(([key, item]) => <option key={key} value={key} disabled={loadout[kind].some((value, index) => index !== slot && value === key)}>
                    {kind==='arts' && `[${sevenArtKind(subArts[key])}] `}{item.name}{'cooldown' in item ? ` · ${item.cooldown - 1}턴` : ''}{'troop' in item && item.troop ? ` · ${sevenClasses[item.troop as SevenClass].name}` : ''}
                  </option>)}
              </select>
              <small>{active && description(active)}</small>
            </>}
          </label>
        })}
      </fieldset>
    })}
  </details>
}

function TroopClassSelect({ id, state, dispatch, data }: ScreenProps & { id: string }) {
  const officer = officerById[id]
  if (data.expedition) return <><small>고정 병종 · {sevenClasses[sevenOfficers[officer.name].troop].name}</small><SevenAbilityEditor {...{ id, state, dispatch }} /></>
  const deployment = resolveDeployment(officer.role, data.officers[id]?.classId, state.troopClasses?.[id], state.loadouts?.[id])
  const selected = data.source === 'jo' ? deployment.troopClass : state.troopClasses?.[id] ?? troopClassFor(officer.role, data.officers[id]?.classId)
  const loadout = deployment.loadout ?? {}
  const setLoadout = (value: Loadout) => dispatch({ type: 'loadout', id, loadout: value })
  return <><select aria-label={`${officer.name} 병종 변경`} value={selected} onChange={(event) =>
    dispatch({ type: 'changeTroopClass', id, troopClass: event.target.value as TroopClass })}>
    {selected === 'siege' && <option value="siege" disabled>{troopClasses.siege}</option>}
    {Object.entries(troopClasses).filter(([value]) => value !== 'siege')
      .map(([value, name]) => <option key={value} value={value}>{name}</option>)}
  </select>
    {officer.specialties ? <div>
      {Object.entries(officer.specialties).map(([troop, level]) => (
        <div key={troop}>{troopSpecialtyNames[troop as TroopClass]} Lv.{level} · 적용 예정</div>
      ))}
    </div> : <div>병과 특기 없음</div>}
    {data.source === 'jo' && <div>
      <select aria-label={`${officer.name} 병기 편제`} value={loadout.siege ?? ''}
        onChange={(event) => setLoadout({ ...loadout, siege: (event.target.value || undefined) as Loadout['siege'] })}>
        <option value="">병기 없음</option>
        {Object.entries(siegeEquipment).map(([key, item]) => <option key={key} value={key}>{item.name}</option>)}
      </select>
      <select aria-label={`${officer.name} 함선 편제`} value={loadout.ship ?? ''}
        onChange={(event) => setLoadout({ ...loadout, ship: (event.target.value || undefined) as Loadout['ship'] })}>
        <option value="">함선 없음</option>
        {Object.entries(ships).map(([key, item]) => <option key={key} value={key}>{item.name}</option>)}
      </select>
      {loadout.siege && <div>병기 전법 · {siegeEquipment[loadout.siege].name}</div>}
      {loadout.ship && <div>함선 지원 · {ships[loadout.ship].arts.map((art) => warArts[art].name).join('·')}</div>}
      {navalTraining[officer.name] && <div>수련 Lv.{navalTraining[officer.name]} · 적용 예정</div>}
      {navalLessons[officer.name] && <div>습득 함선 전법 · {navalLessons[officer.name]?.map(({ id, level }) => warArts[id].name + ' Lv.' + level).join('·')}</div>}
    </div>}
  </>
}

function TroopAssignment({ id, state, dispatch }: Pick<ScreenProps, 'state' | 'dispatch'> & { id: string }) {
  const limit = assignmentLimit(state, id)
  const current = assignedTroops(state, id)
  const choices = new Set(Array.from({ length: Math.floor(limit / TROOP_STEP) }, (_, index) => (index + 1) * TROOP_STEP))
  choices.add(current)
  return <label className="troop-assignment">배치 병력
    <small>최대 {troopCapacity(state).toLocaleString('ko-KR')}명</small>
    <select aria-label={officerById[id].name + ' 배치 병력'} value={assignedTroops(state, id)}
      onChange={event => dispatch({ type: 'assignTroops', id, count: Number(event.target.value) })}>
      {[...choices].sort((a, b) => a - b).map(count =>
        <option key={count} value={count} disabled={count === 0}>{count.toLocaleString('ko-KR')}명</option>)}
    </select>
  </label>
}

function FirstBattleLobby({ state, dispatch, data }: ScreenProps) {
  const stage = data.stages[0]
  return <div className="split draft-layout">
    <section className="shop-group">
      <h3>확정된 최초 편성</h3>
      {state.lineup.map((id) => {
        const officer = officerById[id]
        return <div className="shop-row" key={id}>
          <RoleIcon role={officer.role} name={officer.name} />
          <div><strong>{data.expedition && <Rank name={officer.name} />}{officer.name}</strong><br /><TroopClassSelect {...{ id, state, dispatch, data }} />
            {data.expedition && <TroopAssignment {...{ id, state, dispatch }} />}</div>
          {id === state.captain && <span className="tag">총대장</span>}
        </div>
      })}
    </section>
    <section className="panel preview-panel">
      <div className="panel-heading"><div><span className="eyebrow">전장 {stageNumber(1)}</span><h2>{stage.name}</h2></div><span className="tag">전장 미리보기</span></div>
        <BattleMap expedition={data.expedition} map={stage.map} grid={stage.grid} image={stageImage(stage)} layout={stage.board} />
      {stage.jo && <p>이 전장의 출전 인원은 총대장을 포함해 최대 {fieldLimitFor(stage)}명입니다.</p>}
      <div className="preview-notes">
        <p><strong>승리</strong> {stage.jo?.objectives ? `${stage.jo.objectives.join('·')}을 격파하세요.` : '적군을 모두 격파하세요.'}</p>
        <p><strong>패배</strong> 총대장이 쓰러지면 같은 전장에 재도전합니다.</p>
      </div>
    </section>
  </div>
}

function attackRangeLabel(unit: Unit, grid?: Battle['grid']) {
  if (unit.seven) return `${unit.range}hex`
  const kind = unit.troopClass ?? troopClassFor(unit.role, unit.jo?.classId)
  if (kind === 'ranged') return grid === 'hex' ? '주변 2칸' : '주변 2칸 (바깥 모서리 제외)'
  if (kind === 'infantry' || kind === 'cavalry') return grid === 'hex' ? '인접 6방향' : '인접 8방향'
  return unit.jo?.pattern === 'all' ? '전장 전체' : unit.range
}

function researchSummary(research: NonNullable<Battle['enemyResearch']>) {
  return studyIds.filter(id => research[id]).map(id => studies[id].name + ' Lv.' + research[id]).join(' · ') || '없음'
}

function UnitDetails({ battle, unit, map, terrainNames, grid, enemyResearch, stageNumber }: { battle: Battle; enemyResearch?: Battle['enemyResearch']; unit: Unit; map: readonly string[]; terrainNames?: string[]; grid?: Battle['grid']; stageNumber: number }) {
  const status = controlStatus(unit)
  const { attack, defense } = physicalStats(unit,battle)
  const terrain = terrainAt(map, unit)
  const terrainId = joTerrainId(map, unit)
  const terrainName = terrainId === undefined ? terrain && terrains[terrain].name : terrainNames?.[terrainId]
  return <div className="unit-details">
    <div className="unit-header"><RoleIcon role={unit.role} name={unit.name} /><div><strong>{unit.name}</strong><small>{unit.captain ? '총대장 · ' : unit.guest ? '우군 · ' : ''}<ClassLabel role={unit.role} name={unit.name} jo={unit.jo} troopClass={unit.troopClass} />{unit.afloat && unit.loadout?.ship && ' · 수상 ' + ships[unit.loadout.ship].name}{terrainName && ` · ${terrainName}`}</small></div></div>
    <div className="meter"><span>병력</span><meter min={0} max={unit.hp} value={unit.currentHP} /><b>{unit.currentHP}/{unit.hp}</b></div>
    {unit.mp > 0 && <div className="meter mp"><span>기력</span><meter min={0} max={unit.mp} value={unit.currentMP} /><b>{unit.currentMP}/{unit.mp}</b></div>}
    <OfficerAttributes attributes={battleAttributes(unit)} />
    {unit.morale !== undefined && <div className="meter"><span>사기</span><meter min={0} max={100} value={unit.morale} /><b>{unit.seven && moraleBand(unit.morale).name} {unit.morale}/100</b></div>}
    {status && <p className="unit-stats">상태 · {status}</p>}
    <p className="unit-stats">레벨 {unit.level ?? 1} · 공격 {attack} · 방어 {defense}</p>
    <p className="unit-stats">이동 {movementLimit(unit)} · 사거리 {attackRangeLabel(unit, grid)}</p>
    {unit.seven && unit.seven.effects.length > 0 && <p className="unit-stats seven-effects">
      {unit.seven.effects.map((effect, index) => {
        const label = ({ attack: effect.value < 0 ? '동요 (물리 공격)' : '공격', defense: effect.value < 0 ? '방어약화 (물리 방어)' : '방어', guard: '피해 감소', move: effect.value < 0 ? '둔화 (이동력)' : '이동', pin: '저지', immune: '저지 면역', counter: '반격 강화', confusion: '혼란 (행동·반격 불가, 방어력 -10%)', noCounter: '봉쇄 (반격 불가)', mark: '표식 (다른 아군의 피해)', link: '연결', protect: '호위', strategyDamage: '책략 피해', silence: '봉책 (책략 전법 불가)' }[effect.kind])
        const amount = ['pin','immune','confusion','noCounter','silence'].includes(effect.kind) ? ''
          : ` ${effect.value > 0 ? '+' : ''}${effect.value}${effect.kind === 'move' ? '칸' : '%'}`
        return <span key={index}>{label}{amount} · {effect.until - unit.seven!.turn >= 2 ? '다음 2턴 동안' : effect.until > unit.seven!.turn ? '다음 행동까지' : '이번 행동까지'}</span>
      })}
    </p>}
    {unit.seven && Object.values(unit.seven.statusImmuneUntil ?? {}).some(until => until >= unit.seven!.turn) && <p className="unit-stats seven-effects">
      {Object.entries(unit.seven.statusImmuneUntil ?? {}).filter(([, until]) => until >= unit.seven!.turn).map(([kind]) =>
        <span key={kind}>{kind === 'confusion' ? '혼란' : kind === 'pin' ? '저지' : '봉책'} 면역 · 다음 차례 종료까지</span>)}
    </p>}
    {unit.seven && <details className="ability-status" onToggle={event => {
      const details = event.currentTarget
      const panel = details.closest('.battle-status')
      if (panel && details.open) panel.scrollTop += details.getBoundingClientRect().top - panel.getBoundingClientRect().top
    }}>
      <summary>특기·전법 상세 · {sevenArts(unit.name, unit.seven).map(({ id, art }) => `${art.name} ${unit.seven!.cooldowns[id] || '준비'}`).join(' / ')}</summary>
      {unit.seven.ranked ? <p><Rank name={unit.name} />특기 1 · {baseSkills(unit.name).trait.name}<small>{baseSkills(unit.name).trait.description}</small></p>
        : <p>특기 1 · 없음</p>}
      {unit.seven.loadout.traits.map((id, slot) => <p key={slot}>특기 {slot + 2} · {id ? subTraits[id].name : unit.seven!.ranked && slot >= unlockedExtraSlots(stageNumber) ? `${slot === 0 ? 11 : 31}전 해금 예정` : '없음'}{id && <small>{subTraits[id].description}</small>}</p>)}
      {sevenArts(unit.name, unit.seven).map(({ id, art }, index) => <p key={id}>{unit.seven!.ranked && `전법 ${index + 1} · `}{art.name} · {(unit.seven!.cooldowns[id] ?? 0) > 0 ? `남은 ${unit.seven!.cooldowns[id]}턴` : '사용 가능'}<small>{sevenArtDescription(art)}</small></p>)}
      {unit.seven.ranked && unit.seven.loadout.arts.map((id, slot) => !id && slot >= unlockedExtraSlots(stageNumber) && <p key={slot}>전법 {slot + 2} · {slot === 0 ? 11 : 31}전 해금 예정</p>)}
      {unit.side === 'enemy' && enemyResearch && <p>적군 연구 · {researchSummary(enemyResearch)}</p>}
      <p>전투 중 회복 {unit.seven.healed}/{Math.floor(unit.hp * .2)}명</p>

    </details>}
  </div>
}

type CommandMode = 'attack' | 'tactics' | 'extinguish' | 'items' | 'warArts' | null

function BattleScreen({ state, dispatch, data, trialStage }: ScreenProps & { trialStage?: Stage }) {
  const resolved = state.battle!
  const clear = trialStage ? undefined : settleClear(state, data).clearResult
  const [beforeAction, setBeforeAction] = useState<Battle | null>(null)
  const [enemyPlayback, setEnemyPlayback] = useState(0)
  const [speed, setSpeed] = useState(1)
  const [paused, setPaused] = useState(false)
  const [cameraPoint, setCameraPoint] = useState<Point>()
  const [detailsOpen, setDetailsOpen] = useState(false)
  const [commandFeedback, setCommandFeedback] = useState('')
  const [previewArt, setPreviewArt] = useState<string | null>(null)
  const [autoBattle, setAutoBattle] = useState(false)
  const [turnTransition, setTurnTransition] = useState<'enemy-banner' | 'enemy' | 'ally-banner' | null>(null)
  const events = beforeAction && resolved !== beforeAction ? resolved.events : undefined
  const playing = !!events?.length
  const animating = playing || turnTransition !== null
  const battle = playing && beforeAction ? beforeAction : resolved
  useEffect(() => {
    if (turnTransition === 'enemy' && beforeAction && resolved !== beforeAction && !playing) {
      setBeforeAction(null)
      setTurnTransition(resolved.result ? null : 'ally-banner')
      return
    }
    if (paused) return
    if (turnTransition !== 'enemy-banner' && turnTransition !== 'ally-banner') return
    const timer = window.setTimeout(() => {
      if (turnTransition === 'ally-banner') {
        setTurnTransition(null)
      } else {
        setBeforeAction(resolved)
        setTurnTransition('enemy')
        dispatch({ type: 'battle', action: { type: 'end' }, seed: Math.floor(Math.random() * 2 ** 32) })
      }
    }, 900 / speed)
    return () => window.clearTimeout(timer)
  }, [speed, paused, turnTransition, beforeAction, resolved, playing, dispatch])
  const queue = battle.result ? [] : initiativeQueue(battle)
  const acting = queue[0]
  const automated = battle.initiative
    ? acting && (autoBattle || acting.side === 'enemy' || acting.guest) ? acting : undefined
    : autoBattle && !battle.result ? battle.units.find(unit =>
      unit.side === 'ally' && !unit.guest && !unit.done && unit.currentHP > 0 &&
      (!battle.pendingMove || battle.pendingMove.unit === unit.id)) : undefined
  useEffect(() => {
    if (animating || paused) return
    if (resolved.result) {
      setAutoBattle(false)
      return
    }
    if (!automated && (!autoBattle || resolved.initiative || resolved.pendingMove)) return
    const timer = window.setTimeout(() => {
      if (!automated) {
        setEnemyPlayback(0)
        setTurnTransition('enemy-banner')
        return
      }
      setBeforeAction(resolved)
      const type = automated.side === 'ally' && !automated.guest ? 'ally-ai' : 'initiative-ai'
      dispatch({ type: 'battle', action: { type, unit: automated.id, day: resolved.round }, seed: Math.floor(Math.random() * 2 ** 32) })
    }, 250 / speed)
    return () => window.clearTimeout(timer)
  }, [speed, paused, autoBattle, automated, animating, dispatch, resolved])
  const stage = trialStage ?? data.stages[state.stage - 1]
  const stageName = battle.stageName ?? (data.source === 'web' && battle.grid !== 'hex' && stage.grid === 'hex'
    ? webCampaign.stages[state.stage - 1].name : stage.name)
  const original = data.originals?.[state.stage - 1] ?? stage
  const background = battle.board ? battle.board.image : stageImage(trialStage ?? original)
  const [selectedId, select] = useState('')
  const [selectedArt, setSelectedArt] = useState<WarArtId | null>(null)
  const [selectedSeven, setSelectedSeven] = useState<string | null>(null)
  const [mode, setMode] = useState<CommandMode>(null)
  const [inspected, inspect] = useState<Point | null>(null)
  const [hovered, setHovered] = useState<Point | null>(null)
  const [showLog, setShowLog] = useState(false)
  const pendingMove = battle.pendingMove
  const focusedId = battle.initiative ? acting?.id ?? '' : pendingMove?.unit ?? selectedId
  const allies = battle.units.filter((unit) => unit.side === 'ally' && unit.currentHP > 0)
  const enemies = battle.units.filter((unit) => unit.side === 'enemy' && unit.currentHP > 0)
  const selected = battle.units.find((unit) => unit.id === focusedId && unit.currentHP > 0)
  const active = selected?.side === 'ally' && !selected.guest && !selected.done && !battle.result && !animating && !paused && !autoBattle ? selected : null
  const moveCells = active && !active.moved ? movesFor(battle, active, true) : []
  const moves = new Set(moveCells.filter(({ occupied }) => !occupied).map(key))
  const path = hovered && moves.has(key(hovered)) ? movementPath(moveCells, hovered) : []
  const attacks = active?.moved ? enemies.filter((unit) => canAttack(active, unit, false, battle.grid)) : []
  const burningTargets = active?.moved ? extinguishCells(battle, active) : []
  const learnedArts = active?.moved ? warArtsFor(active).map((art) => {
    const available = warArtCells(battle, active, art.id).some((point) => {
      if ('platform' in warArts[art.id]) return deploymentPreviews(battle, active, art.id, point).length > 0
      const target = unitAt(battle, point)
      return target && warArtEffect(active, target, art.id)
    })
    return { ...art, available }
  }) : []
  const tactics = learnedArts.filter(({ id }) => 'tactic' in warArts[id])
  const combatArts = learnedArts.filter(({ id }) => !('tactic' in warArts[id]))
  const platformArt = selectedArt && 'platform' in warArts[selectedArt]
  const highlightedArt = selectedSeven ?? (!mode ? previewArt : null)
  const sevenRange = active && highlightedArt ? new Set(sevenArtTargets(battle, active, highlightedArt).map(key)) : null
  const artRange = sevenRange ?? (active && selectedArt ? new Set(warArtCells(battle, active, selectedArt)
    .filter((point) => !platformArt || deploymentPreviews(battle, active, selectedArt, point).length > 0).map(key)) : null
  )
  const range = artRange ?? new Set((mode === 'extinguish' ? burningTargets : active?.moved ? attackCells(active, false, battle.map, battle.grid) : []).map(key))
  const targets = new Set((sevenRange ? battle.units.filter(unit => sevenRange.has(key(unit))) : artRange && active && selectedArt ? battle.units.filter((unit) => !platformArt && artRange.has(key(unit)) && warArtEffect(active, unit, selectedArt)) : mode === 'extinguish' ? [] : attacks).map(({ id }) => id))
  const ownedItems = itemIds.filter((id) => state.inventory[id] > 0)
  const tile = hovered ?? inspected ?? selected
  const terrainCode = tile && terrainAt(battle.map, tile)
  const terrainId = tile && joTerrainId(battle.map, tile)
  const terrainName = typeof terrainId === 'number' ? stage.jo?.terrainNames[terrainId] : terrainCode && terrains[terrainCode].name
  const moveCost = tile && movementCost(battle.map, tile, selected)
  const tileBurning = tile && isBurning(battle, tile)
  const ready = allies.filter(({ done, guest }) => !done && !guest).length
  const turnPrompt = useRef<HTMLDialogElement>(null)
  const promptedRound = useRef<number | null>(null)
  const guestPhase = enemyPlayback === 0 && battle.units.some((unit) => unit.guest && unit.currentHP > 0)
  const canEndTurn = !battle.initiative && !battle.result && !animating && !pendingMove && !autoBattle && !paused

  useEffect(() => {
    if (!canEndTurn || ready !== 0 || promptedRound.current === battle.round) return
    const dialog = turnPrompt.current
    if (!dialog) return
    promptedRound.current = battle.round
    dialog.showModal()
  }, [battle.round, canEndTurn, ready])
  const objective = battle.objectives ? `${battle.objectives.join('·')} 격파` : '적군 전멸'
  const targeting = !!selectedSeven || !!selectedArt || mode === 'attack' || mode === 'extinguish'
  const target = targeting && tile ? unitAt(battle, tile) : undefined
  const deploymentForecast = active && selectedArt && platformArt && tile ? deploymentPreviews(battle, active, selectedArt, tile) : []
  const affected = active && selectedSeven && tile ? new Set(sevenArtArea(battle, active, selectedSeven, tile).map(key)) : active && selectedArt && tile && (deploymentForecast.length || (target && targets.has(target.id)))
    ? new Set(warArtArea(battle, active, selectedArt, tile).map(key)) : undefined
  const support = active && selectedArt && target && targets.has(target.id) ? warArtEffect(active, target, selectedArt) : null
  const strategy = active && selectedArt && target ? strategyPreviews(battle, active, selectedArt, target) : []
  const troopArt = active && selectedArt && target ? troopArtPreviews(battle, active, selectedArt, target) : []
  const sevenPreview = active && selectedSeven && tile ? sevenArtPreview(battle, active, selectedSeven, tile) : []
  const previewSevenArt = active?.seven && selectedSeven ? sevenArts(active.name, active.seven).find(row => row.id === selectedSeven)?.art : undefined
  const statusChanceName = previewSevenArt?.effects?.silence ? '봉책' : (previewSevenArt?.effects?.attack ?? 0) < 0 ? '동요' : '혼란'
  const forecast = !selectedSeven && !selectedArt && active && target && targets.has(target.id)
    ? forecastExchange(battle, active, target) : null

  function choose(id: string) {
    setCommandFeedback('')
    setPreviewArt(null)
    setSelectedSeven(null)
    setSelectedArt(null)
    select(id)
    inspect(null)
    setMode(null)
  }

  function cancelMove(nextId = focusedId) {
    if (!pendingMove || animating) return
    dispatch({ type: 'battle', action: { type: 'cancel-move', unit: pendingMove.unit } })
    choose(nextId)
  }

  function cancel() {
    setCommandFeedback('')
    setPreviewArt(null)
    if (selectedSeven) setSelectedSeven(null)
    else if (selectedArt) setSelectedArt(null)
    else if (mode === 'extinguish') setMode('tactics')
    else if (mode) setMode(null)
    else if (pendingMove) cancelMove()
    else choose('')
  }

  function playAction(action: BattleAction) {
    if (animating) return
    setCommandFeedback('')
    setPreviewArt(null)
    if (action.type === 'end') {
      if (canEndTurn) {
        setEnemyPlayback(0)
        setTurnTransition('enemy-banner')
      }
      return
    }
    setBeforeAction(resolved)
    dispatch({ type: 'battle', action, seed: Math.floor(Math.random() * 2 ** 32) })
  }

  function onCell(point: Point) {
    setCommandFeedback('')
    if (active && selectedSeven && sevenRange?.has(key(point))) {
      playAction({ type: 'sevenArt', unit: active.id, art: selectedSeven, target: point })
      setSelectedSeven(null); setPreviewArt(null); setMode(null)
      return
    }
    if (selectedSeven) { setCommandFeedback('전법을 사용할 수 있는 칸을 선택하세요.'); return }
    if (mode === 'extinguish') {
      if (active && range.has(key(point))) {
        playAction({ type: 'extinguish', unit: active.id, target: point })
        setMode(null)
      } else setCommandFeedback('불붙은 칸을 선택하세요.')
      return
    }
    const unit = unitAt(battle, point)
    if (active && selectedArt && platformArt && artRange?.has(key(point))) {
      playAction({ type: 'warArt', art: selectedArt, unit: active.id, target: point })
      setSelectedArt(null)
      setMode(null)
      return
    }
    if (targeting) {
      if (platformArt || !active || !unit || !targets.has(unit.id)) { setCommandFeedback('유효한 대상이 아닙니다. 표시된 범위 안의 대상을 선택하세요.'); return }
      playAction(selectedArt ? { type: 'warArt', art: selectedArt, unit: active.id, target: unit.id }
        : { type: 'attack', unit: active.id, target: unit.id })
      setSelectedArt(null)
      setMode(null)
      return
    }
    if (pendingMove) { inspect(point); return }
    if (active && !active.moved && (unit?.id === active.id || moves.has(key(point)))) {
      playAction({ type: 'move', unit: active.id, to: point })
      inspect(null)
    } else if (unit && !battle.initiative) {
      choose(unit.id)
    } else {
      inspect(point)
    }
  }

  const commandHint = animating || automated ? '전투 진행 중…'
    : selectedSeven && active?.seven ? `${sevenArts(active.name, active.seven).find(row => row.id === selectedSeven)?.art.name} 대상을 선택하세요.`
    : selectedArt ? `${warArts[selectedArt].name} 대상을 선택하세요.`
    : mode === 'attack' ? '공격 범위 안의 적을 선택하세요.'
    : mode === 'extinguish' && active ? `불붙은 칸을 선택하세요. 소화 성공률 ${extinguishChance(active)}%.`
    : mode === 'tactics' ? '사용할 책략을 고르세요.'
    : mode === 'items' ? '사용할 도구를 고르세요.'
    : pendingMove ? '명령을 선택하세요. 다른 부대는 클릭해 관찰할 수 있습니다.'
    : active?.moved ? '장수의 명령을 선택하세요.'
    : active?.seven ? '파란 칸으로 이동하거나 제자리에서 행동하세요. 적과 인접한 칸에 들어가면 이동이 끝납니다.'
    : active ? '파란 칸으로 이동하세요. 제자리에서 행동하려면 장수가 있는 칸을 누르세요.'
    : selected?.done ? '이 장수는 이번 턴의 행동을 마쳤습니다.'
    : '지도에서 장수를 선택하세요.'

  const actor = selected || automated
  const detailUnit = (inspected && unitAt(battle, inspected)) || actor
  const observing = !!detailUnit && !!actor && detailUnit.id !== actor.id
  const detailStatuses = detailUnit ? [
    controlStatus(detailUnit),
    detailUnit.seven && sevenEffect(detailUnit, 'confusion') && '혼란',
    detailUnit.seven && sevenEffect(detailUnit, 'pin') && '저지',
    detailUnit.seven && sevenEffect(detailUnit, 'silence') && '봉책',
    detailUnit.seven && sevenEffect(detailUnit, 'noCounter') && '봉쇄',
    detailUnit.seven && sevenEffect(detailUnit, 'attack') !== 0 && (sevenEffect(detailUnit, 'attack') > 0 ? '공격↑' : '공격↓'),
    detailUnit.seven && sevenEffect(detailUnit, 'defense') !== 0 && (sevenEffect(detailUnit, 'defense') > 0 ? '방어↑' : '방어↓'),
    detailUnit.seven && sevenEffect(detailUnit, 'move') < 0 && '둔화',
    detailUnit.done && '행동 완료',
  ].filter((status): status is string => typeof status === 'string') : []
  const artRows = actor?.seven ? sevenArts(actor.name, actor.seven) : []
  const artSlots = actor?.seven?.ranked ? [artRows[0], ...actor.seven.loadout.arts.map(id => artRows.find(row => row.id === id))] : artRows
  const artDescription = artRows.find(row => row.id === (selectedSeven ?? previewArt))?.art
  const hasForecast = !!forecast || sevenPreview.length > 0 || !!support || deploymentForecast.length > 0 || troopArt.length > 0 || strategy.length > 0
  const selectedCellValid = !!(selectedSeven && tile && sevenRange?.has(key(tile)))
  const sourceRecovery = sevenPreview.find(row => row.recovery !== undefined)?.recovery
  const danger = allies.some(u => u.captain && u.currentHP <= u.hp * .3)
  const predictions = sevenPreview.map(({ target, damage, perHit, chance }) => ({
    point: target, text: damage ? `${perHit ? '1타 ' : ''}−${damage}` : chance !== undefined ? statusChanceName : '지원·약화',
  }))
  if (forecast && target) predictions.push({ point: target,
    text: `−${forecast.damage}` })

  return <section className="battle-window" data-seven={data.expedition || undefined} aria-label="전투" onContextMenuCapture={(event) => {
    event.preventDefault()
    if (battle.result || paused || animating || autoBattle || turnPrompt.current?.open) return
    cancel()
  }} onKeyDown={(event) => {
    if (event.key === 'Escape' && !battle.result && !animating && !paused && !autoBattle) {
      event.preventDefault()
      cancel()
    }
  }}>
    <header className="battle-titlebar">
      <span className="battle-window-icon" aria-hidden="true">{data.expedition ? '七' : '鐵'}</span>
      <h1>{stageName}</h1>
      <span className="battle-stage">{trialStage ? `시험 전투 · ${battle.grid === 'hex' ? '육각판' : '사각판'}` : `전장 ${stageNumber(state.stage)} / ${STAGE_COUNT}`}</span>
      {danger && <b className="danger">총대장 위기</b>}
      <div className="battle-tools">
        <button className="classic-button" title="전투 연출 속도" onClick={() => setSpeed(speed % 3 + 1)}>×{speed}</button>
        <button className="classic-button" disabled={!!battle.result} aria-pressed={paused}
          onClick={() => setPaused(!paused)}>{paused ? '▶ 재개' : 'Ⅱ 정지'}</button>
        <button className="classic-button auto-battle" aria-pressed={autoBattle} disabled={!!resolved.result}
          onClick={() => {
            choose('')
            setAutoBattle(!autoBattle)
          }}>{autoBattle ? '자동전투 중지' : '아군 자동전투'}</button>
        {!battle.initiative && <button className="classic-button" disabled={!canEndTurn} onClick={() => {
          choose('')
          playAction({ type: 'end' })
        }}>아군 턴 종료</button>}
        <button className="classic-button" aria-pressed={showLog} onClick={() => setShowLog(!showLog)}>전투 기록</button>
      </div>
      <div className="battle-counts">
        {data.expedition && <span>{objective}</span>}
        {battle.lateBattle && <strong title="일반 공격·반격·전법에 양측 동일 적용. 지형 화재와 회복은 그대로 유지됩니다.">
          {battle.round < lateBattleStart ? `${lateBattleStart}일째부터 양측 피해 증가` : `양측 공격 피해 ×${lateBattleMultiplier(battle).toFixed(1)}`}
        </strong>}
        <span>{battle.initiative ? `${battle.round}일째` : `${battle.round}턴`} · {battle.result ? '전투 종료'
          : acting ? `${acting.name} 행동` : turnTransition?.startsWith('enemy') ? (guestPhase ? '우군 차례' : '상대 차례') : '아군 차례'}</span>
        <span>아군 {allies.length} / 적군 {enemies.length}</span>
      </div>
    </header>
    <div className="battle-board">
          <BattleMap expedition={data.expedition} map={battle.map} grid={battle.grid} image={background} layout={battle.board} units={battle.units} selected={focusedId} moves={moves} range={range} path={path} targets={targets} affected={affected} flooded={battle.flooded} burning={battle.burning}
        extinguishedTerrain={battle.extinguishedTerrain}
        events={events} speed={speed} paused={paused} cameraPoint={cameraPoint} predictions={predictions}
        followAction={turnTransition === 'enemy' || !!automated}
        onTurnBoundary={turnTransition === 'enemy' ? (banner, enemy) => setEnemyPlayback(banner ? 1 : enemy ? 2 : 0) : undefined}
        onPlaybackEnd={() => {
          setBeforeAction(null)
          if (turnTransition === 'enemy') setTurnTransition(resolved.result ? null : 'ally-banner')
        }}
        onCell={battle.result || paused || animating || automated || autoBattle ? undefined : onCell}
        onHover={(point) => setHovered((last) => last?.x === point?.x && last?.y === point?.y ? last : point)}
        focusOnTarget={targeting} />
      {(turnTransition === 'enemy-banner' || turnTransition === 'ally-banner' || (turnTransition === 'enemy' && enemyPlayback === 1)) &&
        <div className="turn-banner" role="status">{turnTransition === 'ally-banner' ? '아군 턴' : guestPhase ? '우군 턴' : '상대 턴'}</div>}
      {battle.result && <div className="result-overlay">
        <div className={data.expedition ? "result-card seven-report" : "result-card"} role="status">
          <span>{stageName}</span>
          <h2>{battle.result === 'win' ? '승리' : '패배'}</h2>
          <p>{battle.result === 'win' ? (trialStage || data.expedition ? objective : `${objective} · 보상 ${stage.reward} G`) : '총대장이 쓰러졌습니다.'}</p>
          {data.expedition && <SevenResults battle={battle} reward={trialStage ? stage.reward : expeditionReward(battle, stage.reward)} />}
          {battle.result === 'win' && clear && <ul className="experience-results" aria-label="클리어 점수">
            <li>클리어 기본 {clear.basePoints}점</li>
            <li>일반 병사 격파 {clear.soldierPoints}점</li>
            <li>장수 격파 {clear.officerPoints}점</li>
            <li>남은 턴 보너스 {clear.turnPoints}점</li>
            <li>총 획득 {clear.xp} XP</li>
            <li>통합 Lv.{clear.fromLevel} → Lv.{clear.toLevel}</li>
          </ul>}
          {trialStage
            ? <button className="classic-button" onClick={() => { choose(''); dispatch({ type: 'retry' }) }}>시험 전투 다시 시작</button>
            : battle.result === 'win'
            ? <button className="classic-button" onClick={() => dispatch({ type: 'collect', rolls: Array.from({ length: 10 }, () => Math.random()) })}>{data.expedition ? state.stage === STAGE_COUNT ? '원정 완료' : '군자금 받고 야영지로' : '보상 받고 상점으로'}</button>
            : <button className="classic-button" onClick={() => { choose(''); dispatch({ type: 'retry' }) }}>같은 전장 재도전</button>}
        </div>
      </div>}
      {paused && <strong className="pause-label">일시정지</strong>}
      {!battle.result && !showLog && <div className="recent-log">{battle.log.slice(-3).map((line,i) => <div key={i}>{line}</div>)}</div>}
    </div>
    {acting && <ol className="initiative-queue" aria-label="부대 행동 순서">
      {queue.map((unit, index) => <li key={unit.id} data-side={unit.guest ? 'guest' : unit.side}
        aria-current={index === 0 ? 'step' : undefined}>
        <button disabled={animating && !paused} aria-label={`${index === 0 ? '현재 행동 ' : ''}${unit.name} ${unit.guest ? '우군' : unit.side === 'enemy' ? '적군' : '아군'}`}
          title={`${unit.name} · 병력 ${unit.currentHP}/${unit.hp} · 사기 ${unit.morale ?? '—'}`}
          onClick={() => { const point = { x: unit.x, y: unit.y }; inspect(point); setCameraPoint(point) }}>
          <RoleIcon role={unit.role} name={unit.name} /><span>{unit.name}</span><small>{index === 0 ? '현재' : unit.guest ? '우군' : unit.side === 'enemy' ? '적군' : '아군'}</small></button></li>)}
    </ol>}
    {!battle.result && <div className="battle-hud">
      <aside className="hud-unit" aria-label="장수 정보">
        {detailUnit ? <>
          <div className="hud-unit-header">
            <RoleIcon role={detailUnit.role} name={detailUnit.name} />
            <div><strong>{detailUnit.name} {detailUnit.seven?.ranked && <Rank name={detailUnit.name} />} {observing && <small>관찰 중</small>}</strong><small>{detailUnit.captain ? '총대장 · ' : ''}<ClassLabel role={detailUnit.role} name={detailUnit.name} jo={detailUnit.jo} troopClass={detailUnit.troopClass} /></small></div>
            <button className="classic-button" aria-expanded={detailsOpen} onClick={() => setDetailsOpen(!detailsOpen)}>{detailsOpen ? '닫기' : '상세'}</button>
          </div>
          <div className="hud-meter"><span>병력</span><meter min={0} max={detailUnit.hp} value={detailUnit.currentHP}/><b>{detailUnit.currentHP}/{detailUnit.hp}</b></div>
          {detailUnit.mp > 0 && <div className="hud-meter"><span>기력</span><meter min={0} max={detailUnit.mp} value={detailUnit.currentMP}/><b>{detailUnit.currentMP}/{detailUnit.mp}</b></div>}
          {detailUnit.morale !== undefined && <div className="hud-meter"><span>사기</span><meter min={0} max={100} value={detailUnit.morale}/><b>{detailUnit.morale}/100</b></div>}
          <div className="hud-status">{[...new Set(detailStatuses)].map(status => <span key={status}>{status}</span>)}{observing && <button className="classic-button" onClick={() => { inspect(null); if (actor) setCameraPoint({x: actor.x, y: actor.y}) }}>행동 장수 보기</button>}</div>
          {detailsOpen && <div className="hud-unit-details battle-status"><UnitDetails battle={battle} enemyResearch={battle.enemyResearch} unit={detailUnit} map={battle.map} terrainNames={stage.jo?.terrainNames} grid={battle.grid} stageNumber={stage.number} />{data.expedition && <details className="hud-badge-legend"><summary>전장 상태 기호</summary><p>장 총대장 · 혼 혼란 · 봉 봉책 · 저 저지 · 공↑ 공격 강화 · 방↑ 방어 강화 · 약 약화 · ✓ 행동 완료</p></details>}</div>}
        </> : <p>지도에서 장수를 선택하세요.</p>}
      </aside>
      <section className="hud-commands" aria-label="전투 명령">
        <div className="command-strip" role="group" aria-label={actor ? actor.name + ' 명령' : '전투 명령'}>
          <div className="command-heading"><strong>{actor?.name ?? '아군 명령'}</strong><span>{animating || automated || autoBattle ? '전투 진행 중' : paused ? '일시정지' : active?.moved ? targeting ? '대상 선택' : '명령 선택' : active ? '이동 선택' : '대기 중'}</span></div>
          <div className="command-actions">
            {active && (mode === 'warArts' || mode === 'tactics' || mode === 'extinguish') ? <>
              <span className="field-menu-note">기력 {active.currentMP}</span>
              {(mode === 'tactics' || mode === 'extinguish' ? tactics : combatArts).map(({ id, level, available }) => <button key={id} disabled={!available} aria-pressed={selectedArt === id}
                title={id === 'intercept' ? '숲이나 산지에서 인접한 적에게 사용할 수 있습니다.' : undefined}
                onClick={() => { setMode(mode === 'extinguish' ? 'tactics' : mode); setSelectedArt(id) }}>{warArts[id].name}{id !== 'calm' && ` Lv.${level}`} · 기력 {warArtEnergyCost(id)}</button>)}
              {(mode === 'tactics' || mode === 'extinguish') && <button disabled={!burningTargets.length} aria-pressed={mode === 'extinguish'} onClick={() => { setSelectedArt(null); setMode('extinguish') }}>소화 · 기력 {TACTIC_ENERGY_COST} · 성공률 {extinguishChance(active)}%</button>}
              <button onClick={cancel}>{targeting ? '명령 취소' : '돌아가기'}</button>
            </> : active && mode === 'items' ? <>
              {ownedItems.length === 0 && <span className="field-menu-note">보유 도구 없음</span>}
              {ownedItems.map((id) => <button key={id} title={items[id].detail}
                disabled={id === 'salve' ? active.currentHP === active.hp : active.currentMP === active.mp}
                onClick={() => { dispatch({ type: 'battle', action: { type: 'item', unit: active.id, item: id } }); setMode(null) }}>{items[id].name} ×{state.inventory[id]}</button>)}
              <button onClick={cancel}>돌아가기</button>
            </> : <>
              <button disabled={!active || active.moved} onClick={() => { if (active) playAction({type:'move', unit:active.id, to:{x:active.x,y:active.y}}) }}>제자리 행동</button>
              <button disabled={!active?.moved || !attacks.length} aria-pressed={mode === 'attack'} onClick={() => { setSelectedSeven(null); setPreviewArt(null); setCommandFeedback(''); setMode('attack') }}>⚔ 공격 <small className="command-state">{!active?.moved ? '이동 후' : !attacks.length ? '대상 없음' : '가능'}</small></button>
              {actor?.seven ? artSlots.map((row, index) => {
                if (!row) return <button key={`slot-${index}`} disabled>전법 {index + 1}<small className="command-state">{index > unlockedExtraSlots(stage.number) ? `${index === 1 ? 11 : 31}전 해금` : '미장착'}</small></button>
                const {id, art} = row
                const remaining = actor.seven!.cooldowns[id] ?? 0
                const reason = remaining > 0 ? `${remaining}턴 대기` : !active ? '대기 중' : !active.moved ? '이동 후' : active.confusedUntil !== undefined || sevenEffect(active,'confusion') ? '혼란' : sevenEffect(active,'silence') && sevenArtKind(art) === '책략' ? '봉책' : !sevenArtTargets(battle, active, id).length ? '대상 없음' : null
                return <button key={id} className={index === 0 ? 'signature' : ''} title={sevenArtDescription(art)} aria-disabled={!!reason} aria-pressed={selectedSeven === id}
                  onMouseEnter={() => setPreviewArt(id)} onMouseLeave={() => setPreviewArt(null)} onFocus={() => setPreviewArt(id)} onBlur={() => setPreviewArt(null)}
                  onClick={() => { if (reason) { setCommandFeedback(reason); setPreviewArt(id); return }; setCommandFeedback(''); setPreviewArt(null); setMode(null); setSelectedSeven(id) }}>
                  {index === 0 ? '✦' : '◆'} {art.name}<small className="command-state">{reason ?? '사용 가능'}</small>
                </button>
              }) : <button disabled={!active?.moved || !combatArts.length || active.confusedUntil !== undefined} onClick={() => { setSelectedArt(null); setSelectedSeven(null); setPreviewArt(null); setMode('warArts') }}>전법</button>}
              {!actor?.seven && <button disabled={!active?.moved || active.confusedUntil !== undefined} onClick={() => { setSelectedArt(null); setSelectedSeven(null); setPreviewArt(null); setMode('tactics') }}>책략</button>}
              {!data.expedition && <button disabled={!active?.moved} onClick={() => { setSelectedArt(null); setSelectedSeven(null); setPreviewArt(null); setMode('items') }}>도구</button>}
              <button disabled={!active?.moved} onClick={() => { if (active) { dispatch({type:'battle', action:{type:'wait',unit:active.id}}); choose('') } }}>{actor?.seven ? '대기 (사기 +5)' : '대기'}</button>
              <button disabled={!active || (!pendingMove && !targeting)} onClick={() => targeting ? cancel() : cancelMove()}>{targeting ? '명령 취소' : '이동 취소'}</button>
            </>}
          </div>
          <div className="command-description">{commandFeedback || (artDescription ? sevenArtDescription(artDescription) : ' ')}</div>
        </div>
      </section>
      <aside className="hud-forecast" aria-label="전투 예측">
        <strong>전투 예측</strong>
        {!data.expedition && <span>목표 · {objective}</span>}
        <div className="hud-prediction-list" aria-live="polite">
          {forecast && target && <><span>{active?.name} → {target.name}</span><span>예상 피해 {forecast.damage} · 명중 {forecast.hit}%</span><span>대상 병력 {target.currentHP} → {forecast.targetRemaining}</span>{forecast.counter ? <span>예상 반격 {forecast.counterDamage ?? '가능'}{forecast.attackerRemaining !== undefined && ` · 아군 병력 ${active?.currentHP} → ${forecast.attackerRemaining}`}</span> : <span>반격 없음</span>}</>}
          {sevenPreview.map(({target, damage, perHit, chance}) => <span key={target.id}>{target.name}{damage > 0 ? ` · ${perHit ? '첫 타격' : '예상'} 피해 ${damage}` : chance === undefined ? ' · 지원/약화 대상' : ''}{chance !== undefined && ` · ${statusChanceName} 성공률 ${chance}%`}</span>)}
          {sourceRecovery !== undefined && <span>시전자 예상 회복 {sourceRecovery}</span>}
          {support && target && 'energy' in support && <span>{target.name} · 기력 {support.energy! > 0 ? '+' : ''}{support.energy}</span>}
          {support && target && 'hp' in support && <span>{target.name} · 병력 +{support.hp}</span>}
          {support && target && 'cleanse' in support && <span>{target.name} · {support.cleanse} 해제</span>}
          {deploymentForecast.map(({ foe, damage, pin }) => <span key={foe.id}>{foe.name} · 피해 {damage}{pin !== undefined && ' · 저지 ' + pin + '%'}</span>)}
          {troopArt.map(({ foe, damage, hits }) => <span key={foe.id}>{foe.name} · 피해 {damage}{hits > 1 && ` × ${hits}타`}</span>)}
          {strategy.map(({ foe, damage, confusion }) => <span key={foe.id}>{foe.name} · 피해 {damage}{confusion !== undefined && ` · 혼란 ${confusion}%`}</span>)}
          {!hasForecast && <span>{selectedCellValid ? `${artDescription?.name} 사용 가능` : targeting ? '범위 안의 대상을 선택하세요.' : '공격·전법 선택 후 예측 표시'}</span>}
        </div>
        <div className="terrain-status"><span>지형 {terrainName ?? '—'}{tileBurning && ' · 화계'}{tile && battle.flooded?.some(p=>key(p)===key(tile)) && ' · 수상 (공격력 -15%)'}</span>{terrainName && <span>{moveCost === null ? '통과 불가' : `이동 비용 ${moveCost}`}</span>}</div>
      </aside>
    </div>}
    <footer className="battle-footer">
      <span role="status">{battle.result ? battle.log.at(-1) : paused ? "일시정지 중" : commandFeedback || commandHint}</span>
      <span className="battle-ready">{battle.initiative ? `오늘 남은 부대 ${queue.length}` : `행동 가능 ${ready}명`}</span>
    </footer>
    <dialog ref={turnPrompt} className="result-card turn-prompt" aria-labelledby="turn-prompt-title"
      onKeyDown={(event) => event.stopPropagation()}>
      <h2 id="turn-prompt-title">아군 턴을 종료할까요?</h2>
      <form method="dialog" className="turn-prompt-actions">
        <button type="submit" className="classic-button" onClick={() => {
          choose('')
          playAction({ type: 'end' })
        }}>예</button>
        <button type="submit" className="classic-button" autoFocus>아니오</button>
      </form>
    </dialog>
    {showLog && <section className="battle-history" aria-label="전투 기록">
      <ol>{[...battle.log].reverse().map((line, index) => <li key={index}>{data.expedition ? line : line.replace(/ (의지|사기) /g, ' 기력 ')}</li>)}</ol>
    </section>}
  </section>
}

function MilitaryResearch({ state, dispatch }: Pick<ScreenProps, 'state' | 'dispatch'>) {
  const current = unlockedTier(state.research)
  return <section className="military-research">
    <p>각 티어의 모든 연구를 1단계 이상 완료하면 다음 티어가 열립니다.</p>
    {tiers.map(({name, ids}, index) => {
      const locked = index > current
      const count = ids.filter(id => state.research?.[id]).length
      return <section key={name} className="study-tier" data-locked={locked}>
        <h3>{index + 1}티어 · {name}
          <small>{locked ? '잠김 · ' + index + '티어 각 1단계 필요' : '1단계 달성 ' + count + '/' + ids.length}</small>
        </h3>
        <div className="study-list">{ids.map(id => {
          const study = studies[id]
          const level = state.research?.[id] ?? 0
          const cost = studyCost(id, level)
          const complete = level >= study.max || ((id === 'capacity' || id === 'capacityII') && level > 0 && troopCapacity(state) >= 10000)
          return <section key={id}>
            <strong>{study.max === 10 && study.group + ' · '}{study.name} · Lv.{level}/{study.max}</strong>
            <p>단계당 {study.effect}</p>
            {(id === 'capacity' || id === 'capacityII') && <small>현재 상한 {troopCapacity(state).toLocaleString('ko-KR')}명 · 병력은 따로 배치하세요.</small>}
            {!locked && !complete && <small>{state.gold < cost ? `군자금 ${cost - state.gold} G 부족` : `연구 후 잔액 ${state.gold - cost} G`}</small>}
            <button className="secondary" disabled={locked || complete || state.gold < cost}
              aria-label={study.name + (locked ? ' 잠김' : complete ? ' 연구 완료' : ' 연구 ' + cost + ' G')}
              onClick={() => dispatch({ type: 'research', id })}>{locked ? '잠김' : complete ? '연구 완료' : '연구 · ' + cost + ' G'}</button>
          </section>
        })}</div>
      </section>
    })}
  </section>
}

function Rank({name}: {name:string}) {
  const rank = gradeOf(name)
  return <b className={'rank rank-' + rank}>{rank}</b>
}

function Training({state,dispatch}: Pick<ScreenProps,'state'|'dispatch'>) {
  const [kind,setKind] = useState<'traits'|'arts'>('traits')
  const [category,setCategory] = useState<string>('전체')
  const last = state.lastDraw
  const entries = Object.entries(pools[kind])
  return <section className="military-research training">
    <h3>수련소 · 군자금 {state.gold} G</h3>
    <div className="camp-tabs">{(['traits','arts'] as const).map(k =>
      <button key={k} aria-pressed={kind===k} onClick={()=>setKind(k)}>{k==='traits'?'특기':'전법'} 뽑기</button>)}</div>
    <p>공용 {entries.length}종 균등 확률 · 중복 획득 가능 · 10회는 10% 할인</p>
    <div className="camp-tabs">{[1,5,10].map(n=>{
      const price = drawPrice(kind,n)
      return <button className="secondary" key={n} disabled={state.gold<price}
        onClick={()=>dispatch({type:'draw',kind,rolls:Array.from({length:n},()=>Math.random())})}>{n}회 · {price} G</button>
    })}</div>
    <p role="status">{last && <>최근 획득 · {last.ids.map(id=>pools[last.kind][id].name).join(' / ')}</>}</p>
    <h3>보관함 · 사용 가능 / 총 보유</h3>
    <p>능력은 해금 전에 획득할 수 있습니다. 출전 편성에서 11전·31전에 해금된 칸에 장착하고, 기본 능력으로 복구하면 교체 능력을 보관함에 돌려줍니다. 이름을 누르면 효과를 볼 수 있습니다.</p>
    {kind==='arts' && <div className="camp-tabs" role="group" aria-label="보관함 전법 종류">
      {['전체',...sevenArtKinds].map(label=><button key={label} aria-pressed={category===label}
        onClick={()=>setCategory(label)}>{label}</button>)}
    </div>}
    <div className="training-stock">{entries.filter(([id])=>kind!=='arts' || category==='전체' || sevenArtKind(subArts[id])===category).map(([id,item])=>{
      const total = state.stock?.[kind][id] ?? 0
      const troop = kind==='arts' && subArts[id].troop
      const worn = state.roster.filter(key=>state.abilityLoadouts?.[key]?.[kind].includes(id))
      return <details key={id}><summary><b>{available(state,kind,id)} / {total}</b>{kind==='arts' && `[${sevenArtKind(subArts[id])}] `}{item.name}{troop && ' · '+sevenClasses[troop].name}</summary>
        <p>{kind==='traits'?subTraits[id].description:sevenArtDescription(subArts[id])}</p>
        {!!worn.length && <small>교체 등록 · {worn.map(key=>officerById[key].name).join(', ')}</small>}</details>
    })}</div>
  </section>
}

function Camp({ state, dispatch, data }: ScreenProps) {
  const [troopFilter, setTroopFilter] = useState<TroopFilterValue>('')
  const fieldLimit = data.expedition ? EXPEDITION_FIELD_LIMIT : FIELD_LIMIT
  const matchesTroop = (id: string) => !troopFilter || (data.expedition
    ? sevenFilterFor(officerById[id].name) : troopClassFor(officerById[id].role, data.officers[id]?.classId)) === troopFilter
  const [tab, setTab] = useState<'shop' | 'lineup' | 'research' | 'troops' | 'training'>(data.expedition ? 'lineup' : 'shop')
  const firstBattle = state.phase === 'draft'
  const atEnd = !firstBattle && state.stage === STAGE_COUNT
  const nextStage = data.stages[firstBattle ? 0 : state.stage]
  const { level, xp } = state.progression ?? initialProgression
  const needsShips = nextStage ? requiredShipIds(state, nextStage, data) : []
  const troops = data.expedition ? troopBudget(state) : null
  return <div className="panel camp-panel">
    <div className="panel-heading camp-heading">
      <div>{!firstBattle && <span className="eyebrow">전장 {stageNumber(state.stage)} 승리{data.expedition && ` · 군자금 +${state.lastClearReward ?? data.stages[state.stage - 1].reward} G`}</span>}<h2>야영지</h2>
        <p>{atEnd ? '원정을 마쳤습니다.' : `${firstBattle ? '첫 전장' : '다음 전장'} · ${stageNumber(nextStage.number)} ${nextStage.name}`}</p>
        {data.source === 'jo' && <p>통합 Lv.{level} · {xp} / {level * 100} XP</p>}
        {needsShips.length > 0 && <p role="status">수상 출전 위치에 함선 필요 · {needsShips.map((id) => officerById[id].name).join('·')}</p>}
        {nextStage?.jo && <p>다음 전장 출전 한도 {fieldLimitFor(nextStage)}명 · 총대장 우선, 편성 순서대로 출전</p>}
      </div>
      <button className="primary" disabled={needsShips.length > 0} onClick={() => dispatch({ type: 'deploy' })}>{firstBattle ? '첫 전투 출전' : atEnd ? '원정 마치기' : '다음 전장 출전'} →</button>
    </div>
    {troops && <section className="troop-budget" aria-label="병력 배치 현황">
      <strong>총병력 {troops.total.toLocaleString('ko-KR')}명</strong>
      <span aria-live="polite">출전 {troops.assigned.toLocaleString('ko-KR')}명 · 예비 {troops.reserve.toLocaleString('ko-KR')}명</span>
      {nextStage && isLateRegularStage(nextStage) && <small>후반 일반전 · {lateBattleStart}일째부터 양측의 일반 공격·반격·전법 피해가 {lateBattleFactors.join('배 → ')}배로 증가한 뒤 유지됩니다.</small>}
      {nextStage?.expedition && <small>다음 전장 적군 연구 · {researchSummary(enemyResearchFor(nextStage))}</small>}
      <small>모든 장수의 배치 상한 {troopCapacity(state).toLocaleString('ko-KR')}명 · 100명 단위 배치. 군제 개혁은 상한만 늘리며, 실제 병력은 예비에서 채웁니다. 장수 영입 시 병력은 추가되지 않습니다.</small>
    </section>}
    {firstBattle ? <FirstBattleLobby {...{ state, dispatch, data }} /> : <>
    <div className="camp-tabs" role="group" aria-label="야영지 메뉴">
      <button aria-pressed={tab === 'shop'} onClick={() => setTab('shop')}>{data.expedition ? '장수 영입' : '대기 상점'}</button>
      <button aria-pressed={tab === 'lineup'} onClick={() => setTab('lineup')}>출전 편성 · {state.lineup.length}/{fieldLimit}</button>
      {troops && <>
        <button aria-pressed={tab === 'training'} onClick={() => setTab('training')}>수련소</button>
        <button aria-pressed={tab === 'troops'} onClick={() => setTab('troops')}>병력 모집</button>
        <button aria-pressed={tab === 'research'} onClick={() => setTab('research')}>군사 연구소</button>
        <strong className="camp-gold" aria-live="polite">군자금 {state.gold.toLocaleString('ko-KR')} G</strong>
      </>}
    </div>
    {(tab === 'shop' || tab === 'lineup') && <TroopFilter value={troopFilter} onChange={setTroopFilter} landOnly={data.source === 'jo'} />}
    {tab === 'training' ? <Training state={state} dispatch={dispatch} />
    : tab === 'research' ? <MilitaryResearch state={state} dispatch={dispatch} />
    : tab === 'troops' && troops ? <section className="military-research">
      <p>모집한 병력은 예비 병력에 추가됩니다. 출전 편성에서 배치하세요.</p>
      <p>징병 제도 할인 {(state.research?.levy ?? 0) * 6}% · 총병력 한도 {TROOP_LIMIT.toLocaleString('ko-KR')}명</p>
      <div className="camp-tabs">{recruitCounts.map(count => {
        const cost = recruitCost(count, state.research?.levy)
        return <button key={count} disabled={state.gold < cost || troops.total + count > TROOP_LIMIT}
          onClick={() => dispatch({ type: 'recruitTroops', count })}>{count.toLocaleString('ko-KR')}명 모집 · {cost} G</button>
      })}</div>
    </section>
    : tab === 'shop' ? <div className={data.expedition ? 'recruit-shop' : 'shop-grid'}>
      <section className="shop-group">
        <h3>장수 영입 <span>{state.offers.officers.length}명</span></h3>
        {state.offers.officers.length === 0 && <p className="muted">이번 상점의 영입을 모두 마쳤습니다.</p>}
        {state.offers.officers.filter(matchesTroop).map((id) => {
          const officer = officerById[id]
          const price = data.expedition ? termsFor(officer.name).price : officer.price
          return <div className="shop-row" key={id}><RoleIcon role={officer.role} name={officer.name} />
            <div><strong>{data.expedition && <Rank name={officer.name} />}{officer.name}</strong><small><ClassLabel role={officer.role} name={officer.name} jo={data.officers[id]} /></small><OfficerAttributes attributes={attributesOf({ name: officer.name, player: true })} />{data.expedition && <small>{baseSkills(officer.name).trait.name} · {baseSkills(officer.name).art.name}</small>}</div>
            <button className="secondary" aria-label={`${officer.name} 영입 ${price} G`} disabled={state.gold < price} onClick={() => dispatch({ type: 'buy', kind: 'officers', id })}>{price} G</button>
          </div>
        })}
      </section>
      {!data.expedition && <><section className="shop-group">
        <h3>보물 <span>{state.offers.treasures.length}개</span></h3>
        {state.offers.treasures.length === 0 && <p className="muted">이번 상점의 보물을 모두 구매했습니다.</p>}
        {state.offers.treasures.map((id) => {
          const treasure = treasureById[id]
          return <div className="shop-row" key={id}><span className="role-icon relic" aria-hidden="true">✦</span>
            <div><strong>{treasure.name}</strong><small>{statLabels[treasure.stat]} +{treasure.amount * (treasure.stat === 'hp' ? TROOP_SCALE : 1)}</small></div>
            <button className="secondary" aria-label={`${treasure.name} 구매 ${treasure.price} G`} disabled={state.gold < treasure.price} onClick={() => dispatch({ type: 'buy', kind: 'treasures', id })}>{treasure.price} G</button>
          </div>
        })}
      </section>
      <section className="shop-group">
        <h3>회복 아이템</h3>
        {itemIds.map((id) => <div className="shop-row" key={id}>
          <span className="role-icon medicine" aria-hidden="true">✚</span>
          <div><strong>{items[id].name}</strong><small>{items[id].detail} · 보유 {state.inventory[id]}</small></div>
          <button className="secondary" aria-label={`${items[id].name} 구매 ${items[id].price} G`} disabled={state.gold < items[id].price}
            onClick={() => dispatch({ type: 'buy', kind: 'items', id })}>{items[id].price} G</button>
        </div>)}
        <p className="muted">회복 아이템은 전투 중 장수의 행동으로 사용합니다.</p>
      </section></>}
    </div> : <section className="lineup-panel">
      <p className="muted">보유 {state.roster.length}명 · 최대 {fieldLimit}명 출전 · 총대장 필수 출전</p>
      {state.roster.filter(matchesTroop).map((id) => {
        const officer = officerById[id]
        const captain = state.captain === id
        const deployed = state.lineup.includes(id)
        const cannotJoin = !deployed && (state.lineup.length >= fieldLimit || (troops !== null && troops.reserve < TROOP_STEP))
        const available = state.treasures.filter((treasure) => state.equipment[id] === treasure || !Object.values(state.equipment).includes(treasure))
        return <div className="lineup-row" key={id}>
          <div className="unit-header"><RoleIcon role={officer.role} name={officer.name} /><div><strong>{data.expedition && <Rank name={officer.name} />}{officer.name}</strong><small><ClassLabel role={officer.role} name={officer.name} jo={data.officers[id]} troopClass={data.source === 'jo' ? resolveDeployment(officer.role, data.officers[id]?.classId, state.troopClasses?.[id]).troopClass : state.troopClasses?.[id]} /></small><OfficerAttributes attributes={attributesOf({ name: officer.name, player: true })} /></div></div>
          <label><input type="checkbox" checked={deployed} disabled={captain || cannotJoin} onChange={() => dispatch({ type: 'lineup', id })} /> 출전</label>
          <button className="secondary" disabled={captain || cannotJoin} onClick={() => dispatch({ type: 'captain', id })}>{captain ? '◆ 총대장' : '총대장 지정'}</button>
          <TroopClassSelect {...{ id, state, dispatch, data }} />
          {data.expedition ? deployed ? <TroopAssignment {...{ id, state, dispatch }} /> : <small>대기 · 0명</small>
          : <select aria-label={`${officer.name} 보물 장착`} value={state.equipment[id] ?? ''} onChange={(event) => dispatch({ type: 'equip', officer: id, treasure: event.target.value })}>
            <option value="">보물 장착 안 함</option>
            {available.map((treasure) => <option value={treasure} key={treasure}>{treasureById[treasure].name}</option>)}
          </select>}
        </div>
      })}
    </section>}
    </>}
  </div>
}

export function TrialBattle({ setup, onExit, exitLabel = '스테이지 선택으로' }: { setup: TrialSetup; onExit: () => void; exitLabel?: string }) {
  const [run, setRun] = useState(0)
  const [state, dispatch] = useReducer((state: Campaign, action: Action): Campaign => {
    if (action.type === 'retry') return startTrial(setup)
    if (action.type !== 'battle' || !state.battle) return state
    return { ...state, ...playBattle(state.battle, state.inventory, action.action, action.seed) }
  }, setup, startTrial)
  function restart() {
    dispatch({ type: 'retry' })
    setRun((current) => current + 1)
  }
  return <main className="battle-main trial-main">
    <div className="trial-toolbar">
      <button className="secondary" onClick={onExit}>{exitLabel}</button>
      <button className="secondary" onClick={restart}>다시 시작</button>
    </div>
    <BattleScreen key={run} state={state} dispatch={(action) => action.type === 'retry' ? restart() : dispatch(action)}
      data={setup.data} trialStage={setup.stage} />
  </main>
}

function TrialScreen({ initial, web, jo, entries, onExit }: { initial: CampaignData; web: CampaignData; jo?: CampaignData; entries: StageEntry[]; onExit: () => void }) {
  const [source, setSource] = useState(initial.source)
  const [stageId, setStageId] = useState<number | string>(initial.stages[0].number)
  const [playing, setPlaying] = useState<TrialSetup>()
  const data = source === 'jo' && jo ? jo : web
  if (playing) return <TrialBattle setup={playing} onExit={() => setPlaying(undefined)} />
  const saved = entries.find(({ id }) => id === stageId)
  const savedSetup = saved && { stage: saved.stage, data: saved.source === 'jo' && jo ? jo : web,
    sandbox: saved.id === 'sandbox' ? true as const : undefined }
  const alternate = typeof stageId === 'number' && data.source === 'jo' && stageId === 1
    ? entries.find(({ id }) => id === 'jo-hex:1') : undefined
  const square = savedSetup ? (savedSetup.stage.grid !== 'hex' ? savedSetup : undefined)
    : typeof stageId === 'number' ? trialSetup(data, stageId, 'square') : undefined
  const hex = savedSetup ? (savedSetup.stage.grid === 'hex' ? savedSetup : undefined)
    : alternate ? { stage: alternate.stage, data } : typeof stageId === 'number' || stageId === 'sandbox' ? trialSetup(data, stageId, 'hex') : undefined
  return <main className="title-screen">
    <section className="panel trial-panel" aria-labelledby="trial-title">
      <h1 id="trial-title">시험 전투</h1>
      <label>원정
        <select value={data.source} onChange={(event) => {
          const next = event.currentTarget.value === 'jo' && jo ? jo : web
          setSource(next.source)
          setStageId(next.stages[0].number)
        }}>
          {jo && <option value="jo">신조조전 원정</option>}
          <option value="web">기존 웹 원정</option>
        </select>
      </label>
      <label>스테이지
        <select value={stageId} size={8} onChange={(event) => {
          const value = event.currentTarget.value
          setStageId(/^\d+$/.test(value) ? Number(value) : value)
        }}>
          {data.stages.map(({ number, name }) => <option key={number} value={number}>{stageNumber(number)} · {name}</option>)}
          <option value="sandbox">{entries.find(({ id }) => id === 'sandbox')?.stage.name ?? '육각 전장 시험 (9×7)'}</option>
          {entries.filter((entry) => (entry.source === data.source || !jo) && entry.id.startsWith('custom:'))
            .map(({ id, stage }) => <option key={id} value={id}>{stage.name}</option>)}
        </select>
      </label>
      <div className="trial-actions" aria-label="전장 버전">
        <button className="primary" disabled={!square} onClick={() => setPlaying(square)}>사각판 시작</button>
        <button className="primary" disabled={!hex} onClick={() => setPlaying(hex)}>육각판 시작</button>
        <button className="secondary" onClick={onExit}>타이틀로</button>
      </div>
    </section>
  </main>
}

function CampaignScreen({ data, web, jo, entries, switchCampaign, toggleExpedition }: { data: CampaignData; web: CampaignData; jo?: CampaignData; entries: StageEntry[]; switchCampaign?: () => void; toggleExpedition: () => void }) {
  const saveSlot = data.expedition ? 'expedition' : data.source
  const [initial] = useState(() => {
    try { return { state: loadCampaign(saveSlot, true), failed: false } }
    catch { return { state: createCampaign(saveSlot === 'expedition'), failed: true } }
  })
  const [loadFailed, setLoadFailed] = useState(initial.failed)
  const [saveFailed, setSaveFailed] = useState(false)
  const [state, dispatch] = useReducer((state: Campaign, action: Action) => campaignReducer(state, action, data), initial.state)
  const [view, setView] = useState<'title' | 'settings' | 'campaign' | 'trial'>('title')
  const hasProgress = state.phase !== 'draft' || state.roster.length > 0
  useEffect(() => {
    if (view === 'campaign' && !loadFailed) setSaveFailed(!saveCampaign(state, saveSlot))
  }, [state, saveSlot, view, loadFailed])

  if (loadFailed) return <main className="title-screen">
    <section className="panel title-panel">
      <h1>원정 기록을 불러올 수 없습니다</h1>
      <p role="alert">저장 기록은 보존됩니다. 브라우저 저장 공간을 확인한 뒤 다시 시도하세요.</p>
      <button className="primary" onClick={() => location.reload()}>다시 불러오기</button>
      <button className="secondary" onClick={() => {
        if (!window.confirm('기존 저장 기록을 덮어쓰고 새 원정을 시작할까요?')) return
        dispatch({ type: 'reset' }); setLoadFailed(false); setView('campaign')
      }}>새 원정 시작</button>
    </section>
  </main>

  if (import.meta.env.DEV && view === 'trial') return <TrialScreen initial={data.expedition ? web : data} web={web} jo={jo} entries={entries} onExit={() => setView('title')} />
  if (data.expedition && view === 'title') return <ExpeditionTitle state={state} onStart={() => {
    dispatch({ type: 'reset' }); setView('campaign')
  }} onResume={() => setView('campaign')} onLegacy={toggleExpedition} onTrial={import.meta.env.DEV ? () => setView('trial') : undefined} />
  if (view !== 'campaign') return <main className="title-screen">
    <section className="panel title-panel" aria-labelledby="title-heading">
      <span className="seal" aria-hidden="true">鐵</span>
      <h1 id="title-heading">{view === 'title' ? '철령전기' : '설정'}</h1>
      {view === 'title' ? <div className="title-actions">
        <button className="primary" onClick={() => {
          if (hasProgress && !window.confirm('이 원정의 저장된 진행을 지우고 새 게임을 시작할까요?')) return
          dispatch({ type: 'reset' })
          setView('campaign')
        }}>새 게임</button>
        <button className="secondary" disabled={!hasProgress} onClick={() => setView('campaign')}>불러오기</button>
        <button className="secondary" onClick={() => setView('settings')}>설정</button>
        <button className="secondary" onClick={toggleExpedition}>칠령전기 원정으로</button>
        {import.meta.env.DEV && <button className="secondary" onClick={() => setView('trial')}>시험 전투</button>}
      </div> : <div className="title-actions">
        <p>현재 원정 · {data.source === 'jo' ? '신조조전 원정' : '기존 웹 원정'}</p>
        {switchCampaign && <button className="secondary" onClick={switchCampaign}>
          {data.source === 'jo' ? '기존 웹 원정으로 전환' : '신조조전 원정으로 전환'}
        </button>}
        <button className="secondary" onClick={() => setView('title')}>돌아가기</button>
      </div>}
    </section>
  </main>

  const screen = { state, dispatch, data }
  const heading = state.phase === 'camp' ? '다음 전투를 준비하세요' : '원정 완료'
  return <>
    <header className="topbar">
      <div className="topbar-inner">
        <div className="brand"><span className="seal" aria-hidden="true">{data.expedition ? '七' : '鐵'}</span><strong>{data.expedition ? '칠령전기' : '철령전기'}</strong></div>
        <div className="header-meta"><span className="gold"><span aria-hidden="true">◈</span> {state.gold} G</span>
          <button className="text-button" onClick={() => { if (!saveFailed || window.confirm('자동 저장에 실패했습니다. 대기 화면으로 이동할까요?')) setView('title') }}>대기 화면</button></div>
      </div>
    </header>
    {saveFailed && <div role="alert" className="panel">자동 저장에 실패했습니다. 저장 공간을 확인하세요. <button onClick={() => setSaveFailed(!saveCampaign(state, saveSlot))}>저장 재시도</button></div>}
    <main className={state.phase === 'battle' ? 'battle-main' : undefined}>
      {(state.phase === 'camp' || state.phase === 'complete') && <div className="page-heading"><h1>{heading}</h1></div>}
      {state.phase === 'draft' && (state.draftConfirmed && state.captain
        ? <Camp {...screen} />
        : <Draft {...screen} />)}
      {state.phase === 'battle' && <BattleScreen key={state.stage} {...screen} />}
      {state.phase === 'camp' && <Camp {...screen} />}
      {state.phase === 'complete' && <section className="panel complete">
        <span className="seal" aria-hidden="true">勝</span>
        <h2>{data.expedition ? '오장원 돌파 · 칠령전기 원정 완료' : data.source === 'jo' ? '신조조전 원정 완료' : '철령 관문 돌파'}</h2>
        <p>{STAGE_COUNT}개 전장을 모두 클리어했습니다.</p>
        <p>보유 장수 {state.roster.length}명 · {!data.expedition && `보물 ${state.treasures.length}개 · `}{state.gold} G</p>
      </section>}
    </main>
  </>
}

export default function App() {
  const localGraphics = useLocalGraphics()
  const [web, setWeb] = useState(() => createWebHexCampaign())
  const [jo, setJo] = useState<CampaignData>()
  const [entries, setEntries] = useState<StageEntry[]>([])
  const [loaded, setLoaded] = useState(!import.meta.env.DEV)
  const [showWeb, setShowWeb] = useState(false)
  const [expedition, setExpedition] = useState(true)
  const [error, setError] = useState('')
  useEffect(() => {
    if (!import.meta.env.DEV) return
    void Promise.allSettled([loadStageSources(), loadStageCatalog()]).then(([sources, catalog]) => {
      const saved = catalog.status === 'fulfilled' ? catalog.value.entries : []
      setEntries(saved)
      setWeb(campaignWithStages(sources.status === 'fulfilled' ? sources.value.web : createWebHexCampaign(), saved))
      if (sources.status === 'fulfilled' && sources.value.jo) setJo(campaignWithStages(sources.value.jo, saved))
      setError([sources.status === 'fulfilled' && sources.value.warning,
        catalog.status === 'rejected' && '편집한 스테이지를 불러오지 못했습니다. 기본 스테이지를 사용합니다.'].filter(Boolean).join(' '))
    }).finally(() => setLoaded(true))
  }, [])
  if (!loaded) return <main><p role="status">전장 불러오는 중…</p></main>
  const data = expedition ? expeditionCampaign : !showWeb && jo ? jo : web
  return <LocalGraphicsContext.Provider value={localGraphics}>
    {error && <p role="alert">{error}</p>}
    <TroopLabels.Provider value={expedition ? expeditionTroopClasses : troopClasses}>
      <CampaignScreen key={expedition ? 'expedition' : data.source} data={data} web={web} jo={jo} entries={entries} switchCampaign={jo && (() => setShowWeb(!showWeb))} toggleExpedition={() => setExpedition(!expedition)} />
    </TroopLabels.Provider>
  </LocalGraphicsContext.Provider>
}
