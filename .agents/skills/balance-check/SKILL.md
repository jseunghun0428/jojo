---
name: balance-check
description: 전법·병종·전투·연구·경제 밸런스를 측정하고 전후 수치를 비교할 때 사용한다.
---

# 칠령전기 balance-check

밸런스-검증결과.md와 후반-일반전-검증.md를 읽고 현재 코드의 수치와 시뮬레이터가 일치하는지 확인한다. 도구 tools/check-seven-balance.mjs의 옵션과 가정을 먼저 점검한다. 같은 편성·연구·전장·난수 조건으로 변경 전후를 각각 실행하고 결과를 별도 .json.local에 저장한다. 명령 예시: `node --experimental-strip-types tools/check-seven-balance.mjs after.json.local`. 두 결과 형식이 호환되면 `node --experimental-strip-types tools/compare-seven-pace.mjs before.json.local after.json.local`을 사용한다. 일반전/보스전, 승률, 라운드, 병력 손실을 비교하고 일반전 8~12라운드는 적용 가능한 목표로 확인한다. 역사적 --baseline 옵션을 최신 이전 버전으로 오인하지 않는다.

담당 에이전트: systems_designer, economy_designer, qa_tester. 사용자가 협업이나 에이전트 사용을 요청했거나 이 스킬의 작업을 분담할 필요가 명확하면 사용 가능한 역할에 업무를 위임한다. 에이전트 호출이 불가능하면 현재 에이전트가 같은 절차를 수행한다.

칠령전기 프로젝트 전용. 사용자 AGENTS.md 지침과 Ponytail Full을 따른다. 확인·검수·질문에는 파일을 변경하지 않는다. 코드 수정은 위임된 범위에서만 수행하고 타 담당자의 변경을 보존한다. Java·SQL·설정 변경은 사전 확인을 거친다. 민감 정보는 읽거나 출력하지 않는다. 커밋·푸시·병합은 명시 요청 시에만 한다. 한국어로 확인한 사실, 추측, 실행한 테스트와 미검증 범위를 구분해 보고한다.
