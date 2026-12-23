# 칠령전기 Codex 게임 개발 도구

[Claude Code Game Studios](https://github.com/Donchitos/Claude-Code-Game-Studios)에서 영감을 얻어 칠령전기의 React·Phaser·TypeScript·Vite 환경에 맞게 작성한 역할과 작업 절차다. 전체 템플릿은 설치하지 않았다.

## 에이전트

프로젝트의 `.codex/agents/`에 등록한다. 예시 요청은 “ai_programmer와 qa_tester 에이전트를 사용해 적 AI의 반격 판단을 확인해줘.”

| 이름 | 담당 |
|---|---|
| systems_designer | 병종·전법·특기·상태이상 설계 |
| economy_designer | 군자금·연구소·모집·성장 밸런스 |
| ai_programmer | 전투 AI·이동·공격 및 반격 선택 |
| gameplay_programmer | 전투·전법·상태이상·저장 포함 게임 규칙 구현 |
| level_designer | 50개 전장·배치·지형·목표 설계 |
| qa_tester | 회귀 테스트·실제 플레이 검증·버그 재현 |
| performance_analyst | 전투 AI·렌더링·예상 피해 계산 성능 |
| producer | 개발 진행·작업 우선순위·역할 조정 |
| ux_designer | 게임 화면 구성·조작 흐름·HUD·접근성 설계 |
| ui_programmer | React·Phaser UI 구현 및 상태 연결 |
| art_director | 시각적 스타일·한글 가독성·자산 방향 |

## 스킬

프로젝트의 `.agents/skills/`에 등록한다. 새 Codex 세션에서 `$balance-check` 또는 자연어로 요청할 수 있다.

| 스킬 | 사용 예시 |
|---|---|
| balance-check | 50개 전장 밸런스 전후 비교 |
| design-system | 새로운 전법 시스템 설계 |
| team-combat | 전투 변경을 여러 역할로 나눠 개발 |
| content-audit | 장수·전법·병종 데이터 검수 |
| regression-suite | 변경 후 테스트 및 빌드 |
| playtest-report | 실제 플레이와 자동전투 결과 정리 |
| consistency-check | 도감·코드·UI 설명 비교 |
| perf-profile | AI와 전투 화면 성능 측정 |
| ux-design | 전투 화면이나 장수 편성 화면 구성 설계 |
| ux-review | 실제 화면의 가독성·조작·접근성 검토 |
| team-ui | UX·시각 설계·구현·QA 협업으로 화면 개편 |

## UI 개편 요청 예시

- `$ux-review` 전투 화면의 정보 배치와 전법 조작을 검토해줘.
- `$ux-design` 전투 HUD의 지도·장수 정보·행동 순서·3슬롯 전법 표시를 설계해줘. 우선 시안만 작성해줘.
- `$team-ui` 확정한 전투 화면 설계대로 구현하고 테스트해줘.

UI 작업에 특화된 에이전트 3개와 스킬 3개는 [원본 UX 설계](https://github.com/Donchitos/Claude-Code-Game-Studios/tree/main/.claude/skills/ux-design), [UX 검토](https://github.com/Donchitos/Claude-Code-Game-Studios/tree/main/.claude/skills/ux-review), [UI 협업](https://github.com/Donchitos/Claude-Code-Game-Studios/tree/main/.claude/skills/team-ui)을 참고하여 칠령전기용으로 작성했다. 현재 총 에이전트 11개와 스킬 11개를 제공한다.

기존 AGENTS.md 지침과 Ponytail Full이 우선한다. 일반 점검은 읽기 전용이며 플레이테스트·실측이 가능한 환경에서만 실행 결과로 보고한다. Git 작업은 명시적으로 요청했을 때 수행한다.

공식 형식 참고 — [Codex subagents](https://developers.openai.com/codex/subagents) · [Codex skills](https://developers.openai.com/codex/skills)
