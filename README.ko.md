<p align="center">
  <a href="README.md">English</a> &nbsp;·&nbsp; <a href="README.zh-CN.md">简体中文</a> &nbsp;·&nbsp; <a href="README.ja.md">日本語</a> &nbsp;·&nbsp; <strong>한국어</strong>
</p>

<p align="center">
  <img src="rma/web/Tsukuru.svg" width="64" height="64" alt="">
</p>
<h1 align="center">Tsukuru</h1>
<p align="center"><strong>RPG Maker를 위한 AI 에이전트</strong><br>
Windows용 RPG Maker MV, VX Ace, XP에서 동작을 확인했습니다.</p>
<p align="center">
  <a href="#빠른-시작">빠른 시작</a> ·
  <a href="#테스트-범위">테스트 범위</a> ·
  <a href="#모델-설정">모델 설정</a> ·
  <a href="docs/windows.md">Windows 빌드</a> ·
  <a href="CHANGELOG.ko.md">변경 내역</a>
</p>

매표소 바로 앞에서 결정 키를 눌러도 직원이 대답하지 않습니다. 스위치가 켜지면서 다른 이벤트 페이지가 활성화됐을까요? 카운터 타일에 속성을 지정하지 않았을까요? 어느 칸에서 어느 쪽을 바라봐야 대화가 시작될까요?

Tsukuru는 프로젝트의 맵과 타일 통행 설정, 이벤트 페이지를 읽습니다. 상호작용 조건을 추적하고 수정안을 만든 뒤, MV에서는 게임 사본으로 직접 경로를 확인할 수 있습니다.

![내장 데모의 맵과 이벤트 목록](docs/workspace.png)

**0.8.0 미리 보기** XP와 VX Ace 에디터에서 프로젝트를 만들고 테스트 플레이로 대화를 확인할 수 있습니다. [변경 내역과 알려진 문제](CHANGELOG.ko.md#080)

## 빠른 시작

Windows x64와 [Node.js 24 이상](https://nodejs.org/)이 필요합니다. 브라우저 버전은 별도의 npm 패키지 설치 없이 실행됩니다.

~~~powershell
git clone https://github.com/minsaiwaka/tsukuru.git
cd tsukuru
node .\rma\server.mjs --demo
~~~

1. 로컬 계정을 만들고 복구 코드를 따로 보관하세요. 사이드바에서 언어를 바꿀 수 있습니다.
2. **Ctrl+,** 로 모델 설정을 열고 제공업체, 모델 ID, API 키를 입력하세요. 프로젝트를 조작하려면 도구 호출을 지원하는 모델이 필요합니다.
3. 프로젝트 패널에서 **셀 검사**를 선택하고 맵을 클릭하세요. 데모에서 아래와 같이 요청해 볼 수도 있습니다.

> 1번 맵의 (9, 12)에서 출발해서 (7, 7)에 있는 신문 가판대 직원과 대화할 수 있는 위치까지 가는 길을 알려 줘. 마지막에 어느 쪽을 바라봐야 하는지도 확인해 줘. 맵은 그대로 둬.

데모를 살펴보는 데는 RPG Maker 설치나 모델 연결이 필요하지 않습니다. 터미널에서 **Ctrl+C** 를 누르면 서버가 종료됩니다.

직접 만든 게임은 **프로젝트 열기**에서 `.rxproj`, `.rvproj2`, `.rpgproject` 또는 `.rmmzproject` 파일을 선택하세요. 기본 권한에서는 수정안을 검토한 뒤 적용합니다. 전체 권한을 허용하면 현재 프로젝트에 변경 사항을 자동으로 적용할 수 있습니다.

## 요청 예시

| 작업 | 예시 |
| --- | --- |
| 맵 | 남쪽 출구 아래 칸이 왜 막혔지? 출발 지점과 다음 맵의 도착 지점을 모두 확인해 줘. |
| 이벤트 | 방에 다시 들어가면 상자가 초기화돼. 셀프 스위치와 활성 페이지를 확인해 줘. |
| 대사 | 예전 역 이름이 나오는 대사를 찾아 줘. 화자 이름과 색상 제어 문자는 유지해 줘. |
| 캐릭터 | 다른 캐릭터와 프레임 크기를 맞춰서 배달원의 네 방향 걷기 시트를 만들어 줘. |
| 전투 | 힐러가 8레벨에 회복 스킬을 배우고 지금 장비로 사용할 수 있을까? |
| 보상 | 퀘스트 완료 후 의뢰인에게 두 번 말을 걸고, 각 대화 직후의 소지금을 비교해 줘. |

여러 세션에 걸쳐 작업하려면 **제작 계획**에 한 줄씩 단계를 적으세요. `|` 뒤에는 확인에 쓸 도구 이름을 지정할 수 있습니다.

~~~text
12번 스위치를 읽는 이벤트 찾기 | references
성문이 열린 뒤 이동 경로 확인하기 | trace_quest
MV 에디터에서 경로 테스트하기 | live_quest
~~~

프로젝트 노트는 폴더, 링크, 백링크 및 Markdown 내보내기를 지원합니다. 작업 기록에서 도구 실행 결과와 모델 제공업체가 보고한 토큰 사용량을 확인할 수 있습니다.

## 테스트 범위

| 버전 | 검증 범위 |
| --- | --- |
| RPG Maker MV 1.6.1 | Windows에서 에디터로 프로젝트를 열고 플레이 테스트를 통해 이동, 충돌 판정, 이벤트 실행을 확인했습니다. |
| RPG Maker MZ | 프로젝트 파일 읽기와 쓰기만 테스트했습니다. MZ 에디터와 런타임은 아직 검증하지 않았습니다. |
| RPG Maker XP | 시작 지점 옆의 경비병과 대화했습니다. Windows 빌드로 다시 테스트할 때는 여덟 칸을 걸어 다른 경비병에게 말을 걸고 대사를 확인했습니다. |
| RPG Maker VX Ace | Tsukuru가 시작 지점 주변이 물로 막혀 있음을 확인하고 잔디로 바꿨습니다. 이동이 가능한지 확인한 뒤 Mira와 대화했습니다. |

### XP / VX Ace

Tsukuru가 두 Windows 에디터에서 직접 프로젝트를 만들고 저장한 뒤 다시 열었습니다. 임시 복사본에서 **F12**로 테스트 플레이를 실행하고 Ruby 스크립트로 새 게임을 시작해 실제로 실행된 이벤트와 대사를 기록했습니다. [테스트 결과와 한계](docs/rgss.md#verified-in-080)

### MV 플레이 테스트

RPG Maker에서 편집 내용을 먼저 저장하세요. Steam 버전은 Steam을 먼저 실행하세요. MV를 찾지 못하면 `RMA_MV_HOME`에 `RPGMV.exe`가 있는 폴더를 지정한 뒤 서버를 실행하세요.

새 게임부터 시작하도록 요청하고 확인하려는 결과를 알려 주세요. Tsukuru는 임시 사본에서 이동하고 메뉴를 조작하며 실제로 실행된 이벤트 페이지를 기록합니다. 캐릭터 일러스트가 나타나는 시점, 환경음이 시작되는 시점, 조작권이 돌아오는 시점도 확인할 수 있습니다.

`trace_quest`는 지정한 전투 결과를 바탕으로 경로를 예측합니다. `live_quest`는 MV에서 관찰한 결과를 기록합니다. 선택지나 방향 확인 단계에서 중단되면 이후 단계는 검증되지 않은 상태로 남습니다. 커스텀 전투 메뉴는 직접 조작해야 할 수 있습니다.

## 모델 설정

| 인터페이스 | 설정 |
| --- | --- |
| Chat Completions | DeepSeek, OpenAI, Qwen, GLM, Kimi, MiniMax, OpenRouter 및 호환 서비스 |
| 기타 대화 프로토콜 | OpenAI Responses, Anthropic Messages, Google Gemini |
| 로컬 서버 | 기본값은 `http://127.0.0.1:11434/v1/chat/completions` |
| 미디어 및 검색 | 이미지 인식, 이미지 생성, 음성 인식, 음성 합성, 임베딩을 개별 설정 |

고급 설정에서 temperature, top-p, 출력 한도와 추가 JSON 필드를 지정할 수 있습니다. [대화 어댑터](rma/lib/providers.mjs) · [미디어 어댑터](rma/lib/services.mjs)

앱은 PC에서 실행됩니다. 선택한 모델 엔드포인트로 요청과 관련 프로젝트 정보가 전송됩니다. 게임 파일, 내보낸 파일 및 임시 사본은 로컬 계정의 암호화된 작업 공간 외부에 있습니다.

## 스킬과 플러그인

- [이벤트 스킬](rma/skills/rm-events/SKILL.md)을 참고해 Markdown 파일을 작성하세요. 폴더와 스킬의 이름을 일치시켜 주세요.
- [대사 검색 플러그인](rma/extensions/dialogue)은 JSON 선언과 JavaScript 실행 파일로 구성됩니다. 활성화된 플러그인은 로컬 파일과 네트워크에 접근할 수 있습니다.

영어, 중국어 간체, 일본어, 한국어 UI를 지원합니다. 일부 자료와 스킬 설명, 진단 메시지는 중국어로 표시됩니다.

## 개발

~~~powershell
node --test rma/test/*.test.mjs
node continuity-sim.mjs
~~~

[Windows 빌드 안내](docs/windows.md)에 데스크톱 의존성과 MV 설치가 필요한 테스트가 정리되어 있습니다.

[에이전트 루프](rma/lib/turn.mjs) · [맵 상호작용](rma/lib/spatial.mjs) · [플레이 테스트](rma/lib/playback.mjs) · [타사 라이선스](rma/THIRD_PARTY_NOTICES.md)
