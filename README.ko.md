# pi-harnessmm

같은 결과, 더 적은 모델 왕복. [pi](https://pi.dev) 확장입니다.

[English](./README.md)

## 목적

에이전트 비용의 대부분은 모델이 도구를 호출할 때마다 "다음에 뭘 하지"를 다시 판단하느라
멈추는 데서 나옵니다. 이 확장은 모델이 *이미 완전히 계산해 둔* 후속 동작을 미리 적어두게
해서, 그 동작들이 추가 정지 없이 연달아 실행되게 합니다.

구체적인 예. "프로젝트를 빌드하고, 그다음 테스트를 돌려줘"라고 하면 보통 모델 왕복이 세
번입니다 — 빌드 호출, 결과 읽기, 테스트 호출. pi-harnessmm에서는 모델이 미리 이렇게 말할 수
있어요: *빌드가 성공하면, 테스트를 실행하라*. 빌드가 성공을 반환하면 테스트가 같은 단계에서
바로 실행됩니다. 건너뛰는 건 없습니다 — 왕복 하나가 사라질 뿐입니다. 빌드가 실패하면 조건이
성립하지 않아 제어가 곧바로 모델로 돌아갑니다.

이 확장은 모델이 이미 완전히 확정한 후속 동작만 실행합니다. 인자가 아직 보지 못한 결과에
의존하면 계획하지 않고 다음 턴으로 미룹니다.

아이디어는 **HarnessMM**([arXiv 2610.32813](https://arxiv.org/abs/2610.32813))에서 왔습니다.
에이전트의 토큰 사용을 줄이면서 과제 성공률은 지키는 연구 프로젝트예요. 이 패키지는 그
메커니즘을 pi로 가져오고, 계약은 그대로 유지합니다([테스트와 결과](#테스트와-결과) 참고).

## 설치

npm에 `@giljae/pi-harnessmm`로 배포됩니다:

```bash
pi install npm:@giljae/pi-harnessmm
```

설정에 추가하지 않고 체크아웃에서 바로 써보려면:

```bash
pi -e ./
```

**pi >= 1.4.0**, **Node >= 22.19**가 필요합니다. 이 확장은 셸 명령을 실행하고
`{ return_code, stdout, stderr }`를 돌려주는 `terminal` 도구를 등록합니다.

## 사용법

새로 배울 건 없습니다. 평소처럼 pi를 쓰면 됩니다. 의존 관계가 있는 여러 명령을 모델이 이미
확정할 수 있으면, 계획을 적고 `terminal` 호출을 한 번 합니다. 조건이 성립하는 후속 동작은
같은 단계에서 실행됩니다.

이번 세션에서 무슨 일이 있었는지 보고 싶으면:

```
/harnessmm
```

세션 원장을 출력합니다 — 모델이 계획을 몇 번 적었는지, 새 모델 호출 없이 몇 개의 후속 동작이
실행됐는지, 몇 개가 모델로 되돌아갔는지.

언제 계획할지는 당신이 지정하지 않습니다. 모델이 판단하고, 후속 동작을 완전히 알 수 없으면
아무것도 계획하지 않습니다.

## 예시

### 1. 모델이 적는 계획

셸 명령 전에, 모델은 메시지에 계획 하나를 넣을 수 있습니다:

```text
<CHISEL_PLAN>{"candidates":[
  {"candidate_id":"A","predecessor_id":"root","tool":"terminal",
   "arguments":{"command":"npm run build"},
   "guard":{"return_code":0},"required_receipt_fields":["return_code"],
   "expected_local_cost":{"selector_upper_tokens":8192},"dependency_ids":[]},
  {"candidate_id":"B","predecessor_id":"A","tool":"terminal",
   "arguments":{"command":"npm test"},
   "guard":{"return_code":0,"stdout_contains":"PASS"},"required_receipt_fields":["return_code","stdout"],
   "expected_local_cost":{"selector_upper_tokens":8192},"dependency_ids":[]}
]}</CHISEL_PLAN>
```

읽는 법: "루트 명령 뒤에, 종료 코드가 0이면 빌드를 실행하고, 그 빌드가 0으로 끝나고 **`PASS`를
출력했으면** 테스트를 실행하라."

### 2. 계획이 실행된 뒤 보이는 것

도구 결과 끝에 짧은 보고가 붙습니다:

```text
harnessmm: completed; 2 substitution(s) certified
root: exit=0
A: exit=0
B: exit=0
callbacks bypassed: 2
complete-task cost: authoring turn 1234 tokens, selector 0 tokens
```

자동 실행마다 인증서도 기록되어 절감을 감사할 수 있습니다:

```json
{
  "schema": "certified-native-substitution/v1",
  "candidate_id": "A",
  "bypassed_slow_callback_id": "call_abc:omitted:1",
  "exact_native_tool": "terminal",
  "exact_arguments": { "command": "npm run build" },
  "native_receipt": { "return_code": 0, "stdout": "built", "stderr": null },
  "guard": { "return_code": 0 },
  "slow_requests_at_boundary": 0,
  "valid_substitution": true
}
```

위 트랜스크립트는 출력 모양의 예시이며 벤치마크 결과가 아닙니다.

### 3. 설정 예시

이 셸에서 고정 정책을 줍니다(기본값):

```bash
export HARNESSMM_POLICY='{"version":6,"enabled":true,"maximum_candidates":16,"maximum_fast_steps":8,"maximum_public_bytes":65536}'
pi -e ./
```

## 장점

- **이미 확정된 작업에서 왕복이 줄어듭니다.** 따라서 토큰도 줄어듭니다.
- **절감을 감사할 수 있습니다.** 자동 실행마다 정확한 명령, 정확한 영수증, 대체한 모델 호출을
  적은 인증서가 남습니다. 원장이 보여주지 못하는 주장은 하지 않습니다.
- **기본이 안전합니다.** 가드는 평범한 데이터입니다 — 종료 코드, 출력의 리터럴 한 줄. 읽을 수
  없는 가드는 추측 대신 모델로 되돌립니다.
- **원본과 대조 검증됩니다.** 지시문 텍스트, 계획 계약, 가드, 어드미션 산술이 매 실행마다 참조
  구현과 대조됩니다.
- **한·영 문서**, 그리고 작고 읽기 쉬운 코드베이스.

## 주의할 점

정직한 한계:

- **계획은 항상 셸 명령으로 시작합니다.** pi는 도구가 자기 실행 안에서만 다른 도구를 실행하게
  허용하므로, `terminal`이 진입점입니다. 계획을 `read`나 `edit`으로 시작할 수 없어요(후속 동작은
  다른 도구도 가능). 이는 pi API 제약이지 선택이 아닙니다.
- **넓은 도구 범위는 아직 확실한 이득이 아닙니다.** `HARNESSMM_TOOL_SCOPE=curated`로 후속 동작이
  `read`, `edit`, `grep` 등을 쓸 수 있게 할 수 있지만, 자체 측정에서 일관되게 더 저렴하다는 결과가
  나오지 않아 기본값은 `reference`(`terminal`만)입니다.
  [docs/MEASUREMENT.md](./docs/MEASUREMENT.md)와 기록된 실행
  [docs/measurements](./docs/measurements/2026-12-08-tool-scope.md)을 참고하세요.
- **정책 버전 1–5는 거부합니다.** 이 포트가 실행하지 않는 계획 형식이라, 나중에 실패하는 대신
  명확한 메시지로 멈춥니다.
- **확정된 작업에만 도움이 됩니다.** 다음 동작이 아직 안 본 결과에 달린 탐색적 단계는 미리
  계획할 수 없어 영향받지 않습니다.
- **느슨한 조건은 원치 않는 후속 실행을 부를 수 있습니다.** 조건은 모델의 책임입니다. "종료 코드가
  0"만 보는 건 읽기에는 괜찮지만, 삭제나 배포 앞에서는 위험합니다.
- **약간의 오버헤드가 생길 수 있습니다.** 모델이 가끔 비거나 안 쓰이는 계획을 적습니다. 비용은
  작고, 어느 쪽이든 원장에 기록됩니다.

## 설정

```bash
# 고정 정책. 사용 전에 검증되며, 잘못된 값이면 확장이 멈춥니다.
export HARNESSMM_POLICY='{"version":6,"enabled":true,"maximum_candidates":16,"maximum_fast_steps":8,"maximum_public_bytes":65536}'

# 정책 버전 8과 10에서 필요합니다.
export HARNESSMM_TRAIN_PRIORS=/path/to/priors.json
```

정책 버전과 어드미션:

| 버전 | 어드미션 | 비고 |
| --- | --- | --- |
| 1–5 | 미지원 | 이 확장은 거부합니다. node 가드 없는 계획 형식 |
| 6 (기본) | 순 절감이 1024-토큰 임계값을 넘어야 하고, 적격 후보가 하나면 결정적으로 커밋 | 셀렉터 요청 없음 |
| 7 | 순 절감이 1024-토큰 임계값을 넘어야 함 | 셀렉터 비용을 `max(selector_upper_tokens, bytes(state))`로 부과 |
| 8, 10 | priors 기반; 고정된 TRAIN 카테고리 중앙값이 있어야 함 | `HARNESSMM_TRAIN_PRIORS` 없으면 닫힌 실패 |

`HARNESSMM_TOOL_SCOPE`는 후속 동작이 이름 붙일 수 있는 도구를 고릅니다:

| 범위 | 계획의 후속이 이름 붙일 수 있는 도구 |
| --- | --- |
| `reference` (기본) | `terminal`만, 원본 요구와 동일 |
| `curated` | `terminal`, `bash`, `read`, `grep`, `find`, `ls`, `edit`, `write` |
| `any` | 활성화된 모든 도구(MCP·커스텀 포함) |

`HARNESSMM_SELECTOR_MODEL`(`provider/id`)을 설정하거나 사용 가능한 첫 decision 모델이 있으면,
그 모델이 적격 후속 중 하나를 고를 수 있습니다. 없으면 세션 모델이 라벨 하나로 답합니다. pi의
chat API는 같은 모델 로그프롭을 노출하지 않으므로, 이는 원본 셀렉터의 근사이며 원장에 기록됩니다.

정책 버전 10 이상에서는 모델이 뱅크를 terminal 인자 안 `chisel_plan`으로 저작합니다. 확장은 그걸
text 뱅크로 옮기고 명령 실행 전에 제거합니다.

## HarnessMM 원본과의 차이

여기서 "원본(reference)"은 [upstream 저장소](https://github.com/microsoft/HarnessMinusMinus)의
`integrations/deepseek_harness/*.mjs`에 있는 HarnessMM 구현입니다. 충실도는 이 포크의 증거
수단이고 족쇄가 아닙니다. 건전성과 측정된 품질·성능 기준선은 고정이고, 충실도는 기본 출발점입니다.

| 메커니즘 | 원본 | 이 확장 | 판정 |
| --- | --- | --- | --- |
| 저작 지시문 텍스트 | 버전별 텍스트 | 바이트 동일(테스트됨) | 재현 |
| 셀렉터 프롬프트 텍스트 | `CHOICE_SYSTEM` / `SELECTOR_SYSTEM` | 바이트 동일(테스트됨) | 재현 |
| 계획 계약(`<CHISEL_PLAN>`) | `parseBank` | 포팅, parity 테스트 | 재현 |
| 가드 시맨틱 | `localGuard`, `receiptGuard` | 115개 차분 비교 | 재현 |
| 어드미션 산술 | `deterministicAdmission`, `admit` | 포팅, parity 테스트 | 재현 |
| 인증서 스키마 | `certified-native-substitution/v1` | 포팅 | 재현 |
| 느린 컨텍스트에서 뱅크 제거 | `compactSession` + 프로젝션 | `context` 훅 | 어댑터 등가물 |
| 셀렉터 실행 | 같은 모델 1-토큰 로그프롭 | decision 모델 확률, 그다음 1-토큰 형태 검사 | **편차** |
| v10 `chisel_plan` 저작 | 구조화 저작 스트림 | 파싱함 | 재현 |
| 턴 넘김 유지(v5) | `PersistentBank` | 미지원(버전 5는 거부) | **범위 밖** |
| 후속 도구 범위 | v8/10 `terminal` 전용 | 기본 `terminal`, 넓은 범위 opt-in | opt-in 확장 |

기록된 편차는 셀렉터입니다. pi에서 원본을 재현할 수 없는 곳에서는, 동등하다고 주장하는 대신 그
근사를 인증서 원장에 기록합니다.

## 기존 pi 포트와의 차이

이 패키지는 upstream 저장소 안에 들어 있던 커뮤니티 pi 포트 `pi-harnessmm`(jlon 제작)의
유지·배포되는 포크입니다. 그 포트의 메커니즘과 parity 테스트를 그대로 유지합니다.

다른 점:

- **배포되고 유지됨.** `pi install`과 pi.dev 갤러리용으로 패키징되었고, CI·체인지로그·유지
  관리자 네임스페이스를 갖춥니다.
- **자립형 parity.** 차분 검사가 비교하는 원본 모듈을 `tests/reference/`에 vendoring 했기
  때문에, 전체 upstream 체크아웃 없이도 검사가 돕니다.
- **문서화된 충실도 계약.** 위 표가 무엇이 재현되고, 무엇이 어댑터 등가물이고, 무엇이 기록된
  편차인지 정확히 밝힙니다.
- **원본의 더 많은 부분을 구현:** 후속 도구 범위, decision 모델 셀렉터, v10 `chisel_plan` 저작.

## 다른 토큰 절감 도구와의 차이

에이전트 토큰을 줄이는 방법은 여러 가지가 있고, 대부분은 *보내는 것*이나 *쓰는 것*을 줄입니다.
이 확장은 *왕복*을 없앱니다 — 후속 도구 호출을 모델 턴 없이 실행합니다. 축이 달라서 서로
조합됩니다.

| 접근 | 예 | 줄이는 것 | 방식 |
| --- | --- | --- | --- |
| 간결한 출력 스타일 | `pi-caveman` | 출력 토큰(그 패키지 설명 기준 대략 4분의 3) | 모델에게 압축된 "caveman" 문체로 쓰게 지시 |
| 산문·컨텍스트 압축 | `caveman-shrink`, Caveman CLI | 입력 토큰 | 도구 설명·산문 필드를 보내기 전에 더 작게 재작성 |
| 도구 출력 압축·명령 재작성 | `pi-rtk-optimizer`(rtk) | 입력/컨텍스트 토큰 | 명령을 rtk 등가물로 바꾸고 시끄러운 도구 출력을 모델이 보기 전에 압축 |
| 최소 해법 규칙셋 | `pi-ponytail` | 불필요한 작업의 토큰 | "게으른 시니어" 모드로 가장 작은 해법을 하게 유도 |
| 컴팩션·요약 | 여러 에이전트 내장 | 긴 세션의 입력 토큰 | 오래된 기록을 요약으로 교체 |
| 표시 컴팩션 | `pi-compact-steps`, `pi-compact-tools` | 없음 — 화면만 | 터미널에서 도구 행을 작게 그림 |
| **결정 재사용(이 확장)** | **pi-harnessmm** | **모델 왕복 전체** | 이미 확정된 후속을 모델 호출 없이 실행하고 각각 인증 |

- 스타일 도구는 *모델이 쓰는 방식*을 바꿉니다. 이 확장은 모델의 글을 건드리지 않고 턴을
  없앱니다.
- 압축 도구는 *보내는 내용*을 바꿉니다. 이 확장은 트랜스크립트를 그대로 두고, 다음 턴이 필요
  없을 뿐입니다.
- 서로 조합됩니다. 간결한 출력, 작은 컨텍스트, 적은 턴은 독립적인 절감입니다. 이미 caveman
  계열을 쓴다면 pi-harnessmm는 그 위에 턴을 줄입니다.

위 설명은 각 패키지의 자체 주장이며, 여기서 측정한 것이 아닙니다.

## 안전

`terminal` 도구는 pi 프로세스의 권한으로 셸 명령을 실행하고, stdout과 stderr를 분리된 파이프로
캡처합니다. 컨트롤러는 도구의 권한과 행동 범위를 그대로 유지하며, 절대 넓히지 않습니다. 가드는
코드가 아니라 데이터이고, 읽을 수 없는 가드는 추측 대신 모델로 되돌립니다.

- **환경 변수 정리.** 이름이 `key|password|secret|token|credential|passwd`에 맞는 변수는 명령
  실행 전에 제거됩니다.
- **기본 타임아웃.** `timeout_sec`가 없는 명령은 120초 후 종료됩니다(exit 124).
- **영수증을 두 방식으로 봄.** 가드는 정확한 영수증을 평가하고, 모델은 각 스트림의 최대 8 KiB만
  봅니다(꼬리 유지).
- **프롬프트 교체가 아니라 프롬프트 섹션.** 저작 지시문은 프롬프트 섹션으로 들어가므로, pi는 그
  섹션만 패치하고 다른 확장은 자기 섹션을 그대로 유지합니다.

## 테스트와 결과

직접 돌려보세요:

```bash
npm ci
npm test          # 92 테스트
npm run typecheck # clean
npm run parity    # parity check passed: 115 comparisons, 0 disagreements
```

- **92개 테스트 통과**(`node --test`). 계획 계약, 가드, 어드미션, 인증서, 도구 범위 디스패치,
  셀렉터, v10 저작, README까지 다룹니다.
- **115개 차분 비교**를 vendoring된 원본과 수행했고 불일치 0. 가드 시맨틱과 어드미션 산술을
  고정합니다.
- **`tsc --noEmit` clean.**
- **측정은 결론이 나지 않았고**, 기본값은 그걸 반영합니다. `scripts/measure.mjs`가 실제 태스크를
  두 스코프로 돌립니다. 처음 3개 태스크에서는 넓은 범위가 셋 다 토큰을 덜 썼지만, 이어진 6개
  태스크에서는 재현되지 않았고 6개 중 4개에서 더 나빴습니다.
  [docs/measurements/2026-12-08-tool-scope.md](./docs/measurements/2026-12-08-tool-scope.md)를
  참고하세요. 그래서 넓은 범위는 opt-in이고, 측정된 절감을 주장하지 않습니다.

## 라이선스 및 귀속

Apache-2.0. 메커니즘은 Yuhua Jiang, Chang Xu, Feifei Gao, Li Zhao의 HarnessMM이고, 이
포크는 jlon의 커뮤니티 pi 포트를 이어받습니다. [NOTICE](./NOTICE)를 참고하세요.

```bibtex
@misc{jiang2026harnessmmrecursiveselfimprovementharness,
  title={HarnessMM: Recursive Self-Improvement for Harness Token Efficiency},
  author={Yuhua Jiang and Chang Xu and Feifei Gao and Li Zhao},
  year={2026},
  eprint={2610.32813},
  archivePrefix={arXiv},
  primaryClass={cs.AI},
  url={https://arxiv.org/abs/2610.32813},
}
```
