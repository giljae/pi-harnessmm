# pi-harnessmm

모델이 이미 내린 결정을 대신 실행해서, 반복되는 추론 호출을 줄이는 [pi](https://pi.dev)
확장입니다.

[English](./README.md)

체크아웃에서:

```bash
pi -e ./
```

## 무엇을 하는가

에이전트가 일할 때 비용의 대부분은 "도구 결과를 본 뒤 다음에 뭘 할지"를 모델이 판단하는
데서 나옵니다. HarnessMM은 그 결정은 그대로 두되 왕복(round trip) 일부를 없앱니다. 모델이
*이미 완전히 확정한* 후속 도구 호출을 미리 적어두고, 루트 호출을 한 번 합니다. 앞선 도구
결과가 가드를 만족하면 그 후속 호출이 곧바로 실행되고, 각 실행은 "일어나지 않은 추론
콜백" 하나로 인증됩니다.

모델이 "느린 행위자(slow actor)"이고, 그 계획이 **실행 가능 결정 그래프(Executable
Decision Graph)** 입니다. 이 확장은 HarnessMM의 두 메커니즘을 구현합니다.

- **가드된 결정 재사용(GDR):** 앞선 도구 영수증이 모델이 적은 가드를 만족할 때만 후속
  동작을 실행합니다.
- **인증된 콜백 대체(CCS):** 그런 실행마다 정확한 명령, 정확한 영수증, 그리고 대체한 추론
  호출을 묶은 인증서를 기록합니다.

### 예시: 컴파일하고, 테스트

"`example.py`를 컴파일한 뒤 테스트"하는 일반적인 흐름은 이렇습니다. 모델이 `compile`을
호출하고, 도구가 종료 코드를 돌려주고, 모델이 깨어나 그걸 읽고 테스트를 호출합니다.

pi-harnessmm에서는 모델이 두 번째 단계를 미리 말합니다. *컴파일이 성공하면 테스트를
실행하라.* `compile`이 `0`을 돌려주면 두 번째 모델 요청 없이 테스트가 실행됩니다. 컴파일이
실패하면 가드가 성립하지 않아 제어가 모델로 돌아갑니다. 성공 경로에서 생략되는 것은
없습니다 — 사라지는 건 모델 왕복 하나뿐입니다.

### 모델이 적는 계획

루트 호출 전에, 모델은 자신의 메시지에 은행(bank) 하나를 넣을 수 있습니다.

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

파서가 강제하는 규칙은 원본과 동일합니다.

- 라벨은 `A`..`P`에서 유일하고, `predecessor_id`는 `root`거나 앞선 라벨입니다.
- `guard` 키는 `return_code`, `stdout_contains`, `stdout_equals`, `stderr_empty`,
  `json_equals`로 제한됩니다.
- 모든 가드 필드는 `required_receipt_fields`에 나열돼야 합니다.
- 모든 인자는 완전히 리터럴이어야 하고 `terminal` 스키마와 맞아야 합니다. `${...}`나
  `{{...}}`가 들어간 인자는 계약 위반이며, 나중 턴으로 미뤄야 합니다.
- 한 턴에 은행 하나, 루트 호출 하나만 허용됩니다.

## HarnessMM 원본과의 차이

여기서 "원본(reference)"은 upstream 저장소의 `integrations/deepseek_harness/*.mjs`에 있는
HarnessMM 구현을 뜻합니다. 충실도는 이 포크의 증거 수단이고 족쇄가 아닙니다. 건전성과
측정된 품질·성능 기준선은 고정이고, 충실도는 기본 출발점입니다.

| 메커니즘 | 원본 | 이 확장 | 판정 |
| --- | --- | --- | --- |
| 저작 지시문 텍스트 | 버전별 텍스트 | 바이트 동일(테스트됨) | 재현 |
| 셀렉터 프롬프트 텍스트 | `CHOICE_SYSTEM` / `SELECTOR_SYSTEM` | 바이트 동일(테스트됨) | 재현 |
| 뱅크 계약(`<CHISEL_PLAN>`) | `parseBank` | 포팅, parity 테스트 | 재현 |
| 가드 시맨틱 | `localGuard`, `receiptGuard` | 115개 차분 비교 | 재현 |
| 어드미션 산술 | `deterministicAdmission`, `admit` | 포팅, parity 테스트 | 재현 |
| 인증서 스키마 | `certified-native-substitution/v1` | 포팅 | 재현 |
| 느린 컨텍스트에서 뱅크 제거 | `compactSession` + 프로젝션 | `context` 훅 | 어댑터 등가물 |
| 셀렉터 실행 | 같은 모델 1-토큰 로그프롭 | decision 모델 확률, 그다음 1-토큰 형태 검사 | **편차** |
| v10 `chisel_plan` 저작 | 구조화 저작 스트림 | 파싱함 | 재현 |
| 턴 넘김 유지(v5) | `PersistentBank` | 미지원(버전 5는 거부) | **범위 밖** |
| 후속 도구 범위 | v8/v10 `terminal` 전용 | `terminal` 전용(확장 opt-in) | opt-in 확장 |

기록된 편차는 셀렉터와, 반대 방향으로 이 포크가 닫으려는 두 개의 포트 구멍입니다. pi에서
원본을 재현할 수 없는 곳에서는, 동등하다고 주장하는 대신 그 근사를 인증서 원장에
기록합니다.

## 기존 pi 포트와의 차이

이 패키지는 upstream 저장소 안에 들어 있던 커뮤니티 pi 포트 `pi-harnessmm`(jlon 제작)의
유지·배포되는 포크입니다. 그 포트의 메커니즘과 parity 테스트를 그대로 유지합니다.

지금 다른 점:

- **패키징되고 유지됨.** `pi install`과 pi.dev 갤러리로 공개될 수 있게 패키징되었고, CI·체인지로그·유지
  관리자 네임스페이스를 갖춥니다.
- **자립형 parity.** 차분 검사가 비교하는 원본 모듈을 `tests/reference/`에 vendoring 했기
  때문에, 전체 upstream 체크아웃 없이도 검사가 돕니다.
- **문서화된 충실도 계약.** 위 표가 무엇이 재현되고 무엇이 아닌지를 정확히 밝힙니다.

이 버전에서 구현됨:

- 설정 가능한 **후속(successor)** 도구 범위 (`HARNESSMM_TOOL_SCOPE`, 기본 `reference`).
- pi decision 모델을 통한 확률 기반 셀렉터, 세션 모델 폴백 포함.
- v10 `chisel_plan` 구조화 저작.

정책 버전 1–5는 거부합니다. node 가드가 없는 뱅크 형식이라 이 포트는 실행하지 않습니다.

## 설치

이 체크아웃에서:

```bash
pi -e ./
```

패키지가 npm에 공개되면(이름 `@giljae/pi-harnessmm`), 설정에 추가하려면:

```bash
pi install @giljae/pi-harnessmm
```

이 확장은 `terminal` 도구를 등록합니다. `{return_code, stdout, stderr}` 형태의 네이티브
영수증을 돌려주며 두 스트림을 분리해 유지하고, 뱅크가 이득이 되는 작업에서 `bash`를
대체합니다.

pi >= 1.4.0, Node >= 22.19가 필요합니다.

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
| 1–5 | 미지원 | 이 확장은 거부합니다. node 가드 없는 뱅크 형식이라 실행하지 않음 |
| 7 | 순 절감이 1024-토큰 임계값을 넘어야 함 | 셀렉터 비용을 `max(selector_upper_tokens, bytes(state))`로 부과 |
| 6 (기본) | 위와 같고, 적격 후보가 하나면 결정적으로 커밋 | 셀렉터 요청 없음 |
| 8, 10 | priors 기반, 고정된 TRAIN 카테고리 중앙값이 있어야 함 | `HARNESSMM_TRAIN_PRIORS` 없으면 닫힌 실패 |

`HARNESSMM_TOOL_SCOPE`는 뱅크의 **후속(successor)** 동작이 이름 붙일 수 있는 도구를 고릅니다.

| 범위 | 뱅크의 후속이 이름 붙일 수 있는 도구 |
| --- | --- |
| `reference` (기본) | `terminal`만, 원본 요구와 동일 |
| `curated` | `terminal`, `bash`, `read`, `grep`, `find`, `ls`, `edit`, `write` |
| `any` | 활성화된 모든 도구(MCP·커스텀 포함) |

루트 호출은 항상 `terminal`입니다. pi는 도구 실행 권한을 도구에게만 주므로, 오케스트레이터가
곧 모델이 호출하는 도구여야 합니다. `curated`가 아직 원본과 비교 측정되지 않아 기본값은
`reference`입니다.

측정 방법과 결정 규칙은 [docs/MEASUREMENT.md](./docs/MEASUREMENT.md)에 있습니다.

셀렉터는 다음 동작을 고릅니다. pi decision 모델이 있으면 그 모델의 `choice` 확률을 사용하고(신뢰도
0.5 이상일 때만 커밋), 없으면 세션 모델 1-토큰 검사로 폴백합니다. 모델은
`HARNESSMM_SELECTOR_MODEL`(`provider/id`) 또는 사용 가능한 첫 decision 모델입니다. pi의 chat API는
같은 모델 로그프롭을 노출하지 않으므로, 이는 원본 셀렉터의 근사이며 원장에 기록됩니다.

정책 버전 10 이상에서는 모델이 뱅크를 terminal 인자 안 `chisel_plan`으로 저작합니다. 확장은 그걸
text 뱅크로 옮기고 명령 실행 전에 제거합니다.

## 사용법

따로 배울 명령은 없습니다. 평소처럼 pi로 작업하면 됩니다. 의존 관계가 있는 여러 명령이
이미 완전히 확정되면, 모델이 루트 호출 전에 뱅크를 저작합니다. 확장은 적격 후속을 실행하고,
소진·판독 불가 가드·네이티브 오류·셀렉터 abstention 중 하나가 나오면 제어를 모델로
돌려줍니다.

`/harnessmm`를 실행하면 이 세션의 원장을 출력합니다. 저작된 뱅크, 느린 컨텍스트에서 제거된
뱅크, 인증된 대체, 보류(deferral), 셀렉터 abstention을 보여줍니다.

## 예시

### 1. 뱅크 (컴파일 후 테스트 계획)

"무엇을 하는가"의 `<CHISEL_PLAN>` 블록이 완전한 예시입니다. 후보 `A`는 루트가 성공했을 때
빌드를 실행하고, `B`는 `A`가 성공하고 `PASS`를 출력했을 때만 테스트를 실행합니다.

### 2. 결정 두 개를 재사용한 세션

후속 두 개를 대체한 턴이 끝나면, 도구 결과 끝에 이런 보고가 붙습니다.

```text
harnessmm: completed; 2 substitution(s) certified
root: exit=0
A: exit=0
B: exit=0
callbacks bypassed: 2
complete-task cost: authoring turn 1234 tokens, selector 0 tokens
```

각 대체는 인증서도 기록합니다. 모양은 이렇습니다(영수증 해시는 줄여 씀).

```json
{
  "schema": "certified-native-substitution/v1",
  "bank_sha256": "1a2b…",
  "candidate_id": "A",
  "bypassed_slow_callback_id": "call_abc:omitted:1",
  "predecessor_callback_id": "call_root",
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

이 셸에서 고정 정책으로 pi를 실행합니다.

```bash
export HARNESSMM_POLICY='{"version":6,"enabled":true,"maximum_candidates":16,"maximum_fast_steps":8,"maximum_public_bytes":65536}'
pi -e ./
```

## 안전

`terminal` 도구는 pi 프로세스의 권한으로 셸 명령을 실행하고, stdout과 stderr를 분리된
파이프로 캡처합니다. 컨트롤러는 도구의 권한과 행동 범위를 그대로 유지하며, 절대 넓히지
않습니다. 가드는 코드가 아니라 데이터이고, 읽을 수 없는 가드는 추측 대신 모델로
되돌립니다.

- **환경 변수 정리.** 이름이 `key|password|secret|token|credential|passwd`에 맞는 변수는
  명령 실행 전에 제거됩니다.
- **기본 타임아웃.** `timeout_sec`가 없는 명령은 120초 후 종료됩니다(exit 124).
- **영수증을 두 방식으로 봄.** 가드는 정확한 영수증을 평가하고, 모델은 각 스트림의 최대
  8 KiB만 봅니다(꼬리 유지).
- **프롬프트 교체가 아니라 프롬프트 섹션.** 저작 지시문은 프롬프트 섹션으로 들어가므로, pi는
  그 섹션만 패치하고 다른 확장은 자기 섹션을 그대로 유지합니다.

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
