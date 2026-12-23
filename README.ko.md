<p align="center">
  <a href="README.md">English</a> &nbsp;·&nbsp; <a href="README.zh-CN.md">简体中文</a> &nbsp;·&nbsp; <a href="README.ja.md">日本語</a> &nbsp;·&nbsp; <strong>한국어</strong>
</p>

<p align="center">
  <img src="rma/web/Tsukuru.svg" width="64" height="64" alt="">
</p>
<h1 align="center">Tsukuru</h1>
<p align="center"><strong>RPG Maker 게임 기획과 제작을 돕는 에이전트</strong></p>

[Windows x64 다운로드](https://github.com/minsaiwaka/tsukuru/releases/download/v0.9.0/Tsukuru-0.9.0-windows-x64.exe) · [0.9.0 미리 보기](https://github.com/minsaiwaka/tsukuru/releases/tag/v0.9.0) · [변경 기록](CHANGELOG.ko.md) · [Windows 빌드](docs/windows.md) · [이전 버전 0.7.0](https://github.com/minsaiwaka/tsukuru/releases/tag/v0.7.0)

Tsukuru는 맵과 이벤트 페이지, 타일셋, 데이터베이스를 읽습니다. 퀘스트를 기획하고 이벤트를 만든 뒤 플레이어가 목표를 달성할 수 있는지 확인하세요. 변경 사항은 초안에서 비교한 다음 프로젝트에 반영하거나 내보낼 수 있습니다.

![데모 프로젝트와 맵 검사 화면](docs/workspace.png)

## 시작하기

1. Windows x64 프로그램을 실행합니다. Python과 Node.js가 포함되어 있으며 화면 표시에 Microsoft Edge WebView2를 사용합니다.
2. 로컬 계정을 만들고 복구 코드를 보관합니다. 왼쪽 아래 언어 메뉴에서 한국어를 선택합니다.
3. **프로젝트 검사 → 경로**에서 맵 1과 이벤트 1을 선택하고 실행합니다.
4. **Ctrl+,** 로 모델 설정을 엽니다. 제공사와 모델 ID, API 키를 입력합니다. 프로젝트 편집에는 도구 호출을 지원하는 모델을 선택합니다.
5. **Ctrl+O** 로 프로젝트를 엽니다. 초안을 반영하기 전에 RPG Maker에서 진행 중인 작업을 저장합니다.

데모와 프로젝트 검사, 제작 계획 양식, 엔진 자료는 오프라인에서 사용할 수 있습니다.

## 지원 범위

| 에디터 | 프로젝트 파일 | 편집과 검사 | 플레이 테스트 |
| --- | --- | --- | --- |
| XP | `.rxproj` | 새 프로젝트, 타일, 이벤트, 대화 | F12로 시작 지점과 NPC 대화 확인 |
| VX Ace | `.rvproj2` | 새 프로젝트, 타일, 이벤트, 대화 | F12로 시작 지점과 NPC 대화 확인 |
| MV | `.rpgproject` | 새 프로젝트, 맵, 이벤트, 데이터베이스, 소재, 플러그인 | 복사본에서 이동, 메뉴 조작, 퀘스트 결과 기록 |
| MZ | `.rmmzproject` | 맵, 이벤트, 데이터베이스, 정적 검사 | 에디터에서 직접 실행 |

**지원 예정**　RPG Maker VX, RPG Maker 2003, RPG Maker 2000

**지원 제외**　ACTION GAME MAKER, RPG MAKER U2U, Pixel Game Maker MV / アクションゲームツクールMV

## 제작 계획

**제작 계획 → 전체 제작 단계 불러오기**를 선택합니다. MV와 MZ는 12단계, XP와 VX Ace는 8단계로 시작합니다. 실제 MV, XP, VX Ace 프로젝트에는 플레이 테스트를 추가할 수 있습니다. 줄 단위로 순서를 바꾸고 `|` 뒤에 검증 도구를 쉼표로 구분해 적습니다.

~~~text
막차 탑승 조건과 실패 시 돌아갈 지점 정하기 | draft_document
매표소 입구와 카운터 확인하기 | review_layers, inspect_cell
구매 전후 대화 작성과 페이지 조건 확인하기 | draft_event, review_events
구매 후 다시 대화하고 중복 결제 여부 확인하기 | trace_quest
~~~

기획 단계에서 핵심 플레이, 등장인물, 분기와 결말을 정합니다. 시범 맵에서 시작 위치와 출구를 확인한 뒤 이벤트와 대사, 직업 성장, 전투와 보상을 조정합니다. 배포 전에 캐릭터 이미지, 오디오 참조, 메뉴, 저장, 플러그인 순서를 점검합니다.

실행 중에 지시를 추가하거나 일시 정지할 수 있습니다. 외부에서 프로젝트를 수정하면 관련 단계에 **확인 필요**가 표시됩니다.

## 프로젝트 검사

- **점검과 검색**　이벤트 구조와 소재, 플러그인을 점검합니다. 대사, 선택지, 주석, 데이터베이스 이름을 검색하고 스위치와 변수의 사용처를 추적합니다.
- **이벤트**　뒷 페이지에 가려진 조건, 자동 실행 반복, 대기가 없는 병렬 처리, 겹친 장애물과 잘못된 이동 지점을 찾습니다.
- **레이어**　타일과 통행 설정, 그림자, 영역, 시작 위치에서 걸어갈 수 있는 범위를 확인합니다.
- **경로**　데모에서는 (9, 12)에서 위로 다섯 칸, 왼쪽으로 한 칸 이동합니다. (8, 7)에서 왼쪽을 보고 결정 버튼을 누르면 신문 가판대와 대화할 수 있습니다.
- **수치**　MV와 MZ의 레벨별 직업 능력치 8개를 비교합니다. 적 ID와 목표 가격을 입력하면 양쪽의 필요 타격 횟수와 구매까지 필요한 전투 횟수를 추산합니다. 기본식은 `max(0, 공격력 × 4 − 방어력 × 2)`입니다. 장비, 특성, 스킬과 치명타는 전투 테스트에서 확인합니다.

결과를 JSON으로 내보내거나 대화에 추가할 수 있습니다.

![신문 가판대까지의 이동 경로](docs/route.png)

## 장기 기억과 초안

프로젝트 규칙에 명명 방식과 예약한 변수 번호를 기록하고 제작 계획의 프로젝트 설정에 인물과 이야기의 결정 사항을 저장합니다. Markdown 노트는 태그, 역링크, 선택형 벡터 검색을 지원합니다.

기록은 프로젝트별로 검색합니다. 변경이 있는 작업은 파일에 반영한 뒤에 참조하며 되돌리거나 폐기한 초안은 완료한 작업에서 제외합니다. 대상이 달라지면 다시 읽도록 안내합니다.

표준 권한에서는 차이를 확인한 뒤 취소, 내보내기, 반영 중에서 선택합니다. 자동 반영 중 맵에 새 문제가 생기면 초안으로 보관합니다. 원본은 반영 기록의 `before` 폴더에 남습니다.

## 플레이 테스트와 모델

MV를 찾지 못하면 `RMA_MV_HOME`에 `RPGMV.exe`가 있는 폴더를 지정합니다. Steam판은 먼저 Steam을 실행합니다. `trace_quest`는 지정한 상태에서 경로를 추정하고 `live_quest`는 MV 복사본에서 실제 이벤트와 변수, 보상, 중단 지점을 기록합니다. [XP와 VX Ace 설정](docs/rgss.md) · [공식 문서와 제작 예시](docs/design.md)

Chat Completions, OpenAI Responses, Anthropic Messages, Google Gemini를 지원합니다. 이미지, 음성 인식, 음성 합성, 임베딩은 각각 설정합니다. 변환에는 FFmpeg를 PATH에 추가하거나 `TSUKURU_FFMPEG`에 실행 파일을 지정합니다.

로컬 계정은 작업 공간과 모델 설정을 암호화합니다. 모델을 호출하면 요청과 관련 프로젝트 정보가 선택한 제공사로 전송됩니다. 비밀번호를 잊었다면 프로그램 종료 후 `%LOCALAPPDATA%\Tsukuru\config\reset.cmd`를 실행하고 복구 코드를 입력합니다.

## 소스에서 실행

Windows x64와 Python 3.11 이상을 사용합니다. 의존성 목록에 Node.js 24가 포함되어 있습니다.

~~~powershell
git clone https://github.com/minsaiwaka/tsukuru.git
cd tsukuru
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe .\rma\server.py --demo
~~~

`--demo` 대신 프로젝트 폴더나 파일을 지정하세요. 종료하려면 **Ctrl+C** 를 누릅니다.

### 명령줄과 MCP

아래 명령은 점검, 검색, 이벤트, 레이어, 경로, 참조, 직업 성장, 제작 계획 순서입니다. 마지막 명령은 표준 입출력 방식으로 MCP 서버를 시작합니다. 클라이언트 작업 폴더는 저장소 루트로 지정합니다.

~~~powershell
$python = ".\.venv\Scripts\python.exe"
$game = "D:\Games\MyProject\Game.rpgproject"
& $python rma/server.py $game --audit
& $python rma/server.py $game --search "역 앞"
& $python rma/server.py $game --events 1
& $python rma/server.py $game --layers 1
& $python rma/server.py $game --route 1 2
& $python rma/server.py $game --refs switch 12
& $python rma/server.py $game --growth 1
& $python rma/server.py $game --plan
& $python rma/server.py $game --mcp
~~~

**단축키**　Ctrl+K 검색 · Ctrl+N 새 작업 · Ctrl+O 열기 · Ctrl+J 프로젝트 · Ctrl+B 사이드바 · Ctrl+, 모델

[빌드 및 테스트](docs/windows.md) · [플러그인 예제](rma/extensions/dialogue) · [라이선스 안내](rma/THIRD_PARTY_NOTICES.md)
