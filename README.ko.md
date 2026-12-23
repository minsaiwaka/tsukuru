<p align="center">
  <a href="README.md">English</a> &nbsp;·&nbsp; <a href="README.zh-CN.md">简体中文</a> &nbsp;·&nbsp; <a href="README.ja.md">日本語</a> &nbsp;·&nbsp; <strong>한국어</strong>
</p>

<p align="center">
  <img src="rma/resources/Tsukuru.svg" width="64" height="64" alt="">
</p>
<h1 align="center">Tsukuru</h1>
<p align="center"><strong>RPG Maker 게임 제작 도우미</strong></p>
<p align="center">
  <a href="https://github.com/minsaiwaka/tsukuru/releases/download/v0.10.1/Tsukuru-0.10.1-windows-x64.exe">Windows x64 다운로드</a> &nbsp;·&nbsp;
  <a href="https://github.com/minsaiwaka/tsukuru/releases/tag/v0.10.1">v0.10.1 Preview</a> &nbsp;·&nbsp;
  <a href="CHANGELOG.ko.md">변경 기록</a> &nbsp;·&nbsp;
  <a href="https://github.com/minsaiwaka/tsukuru/releases/download/v0.10.1/Tsukuru-0.10.1-windows-x64.exe.sha256">SHA-256</a>
</p>

![Fogtown Journal](docs/workspace.png)

## 시작하기

1. 로컬 계정을 만들고 복구 코드를 따로 보관하세요. 비밀번호는 15자 이상입니다.
2. 왼쪽 아래에서 **English**를 선택하고 프로젝트 이름을 눌러 **Demo project**를 여세요. **Project → Newsstand**에서 가판대로 가는 경로를, **Project checks → Events**에서 잘못된 이동 목적지를 확인하세요.
3. **Open project**에서 게임을 여세요. 화면 언어는 영어와 중국어 간체입니다. **Models**에서 응답 언어를 한국어, 영어, 중국어, 일본어 중 하나로 선택하세요.


## 호환 범위

| 엔진 | 프로젝트 | 기능 |
| --- | --- | --- |
| MV | `.rpgproject` | 맵, 이벤트, 데이터베이스, 리소스, 플러그인, 모의 전투, 복사본 테스트 |
| MZ | `.rmmzproject` | 맵, 이벤트, 데이터베이스, 리소스, 플러그인, 모의 전투 |
| VX Ace | `.rvproj2` | RGSS3 데이터 읽기, 타일과 이벤트 편집 |
| XP | `.rxproj` | RGSS 데이터 읽기, 3개 레이어의 통행 검사, 타일과 이벤트 편집 |

VX, 2003, 2000은 향후 지원 예정입니다. ACTION GAME MAKER, RPG MAKER U2U, Pixel Game Maker MV / アクションゲームツクールMV는 지원 대상에서 제외됩니다.

## 제작과 검증

**Project plan**에서 목표와 검증 조건을 입력합니다. 한 줄에 단계 이름, 필수 도구, 선택 사항인 JSON 조건을 작성합니다.

```text
맵 2 이동 위치 검사 | review_events | [{"kind":"valid_transfers","mapId":2}]
맵 2 이동 경로 및 중복 보상 | map_layout route_trials explore_event
```

최신 버전과 대상 맵의 검사 결과를 대조합니다. **Drafts & backups**에서 변경 사항을 확인하고 저장한 뒤 편집기에서 프로젝트를 다시 여세요. **Project notes**에서는 설정 이력, 충돌하는 후보, 동의어, 사용자 의견, 테스트 기록을 관리합니다.

이벤트 검사는 선택지, 조건 분기, 스위치, 변수, 소지금, 반복 보상을 추적합니다. 최대 8회 방문, 128개 경로를 기록합니다. MV 복사본은 게임 스크립트를 실행하므로 신뢰할 수 있는 프로젝트만 테스트하세요.

**Battle & economy**에서 직업, 장비, 기술, 적을 지정해 일대일 전투를 10~3000회 실행합니다. 승률, 95% 구간, 턴 수, 순수입을 비교합니다. 속성, 상태 효과, 별도 플러그인은 편집기에서 확인하세요.

## Python 3.12

```powershell
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -X utf8 rma\server.py --demo
```

```powershell
$py = ".\.venv\Scripts\python.exe"
& $py rma/server.py --demo --audit
& $py rma/server.py --demo --events 1
& $py rma/server.py --demo --explore 1 1
& $py rma/server.py --demo --layout 1
& $py rma/server.py --demo --alternatives 1 1
& $py rma/server.py --demo --experience 1
& $py rma/server.py --demo --battle 1 1 --level 5 --trials 500 --seed 42 --price 400
& $py rma/server.py "D:\Games\MyProject" --refs switch 12
& $py rma/server.py "D:\Games\MyProject" --mcp
```

[빌드](docs/windows.md) · [테스트 기록](docs/validation.md) · [라이선스](rma/THIRD_PARTY_NOTICES.md)
