[English](README.md)　·　[简体中文](README.zh-CN.md)　·　[日本語](README.ja.md)　·　**한국어**

# Tsukuru

RPG Maker 게임의 기획, 맵과 이벤트 편집, 전투 밸런스 조정, 테스트 플레이를 돕는 제작 도구입니다.

**[Windows x64 미리 보기](https://github.com/minsaiwaka/tsukuru/releases/download/v0.10.0/Tsukuru-0.10.0-windows-x64.exe)** · [SHA-256](https://github.com/minsaiwaka/tsukuru/releases/download/v0.10.0/Tsukuru-0.10.0-windows-x64.exe.sha256) · [변경 기록](CHANGELOG.ko.md)

![맵과 이동 경로](docs/route.png)

## 시작하기

1. 로컬 계정을 만들고 복구 코드를 따로 보관하세요. 비밀번호는 15자 이상입니다.
2. **示例**에서 예제를 여세요. 맵 1의 이벤트 2가 존재하지 않는 맵 9로 이동하는 오류를 확인할 수 있습니다. 이벤트 1을 선택하고 **交互路线**을 실행해 가판대까지 가는 경로를 비교하세요.
3. **打开工程**에서 프로젝트를 여세요. **模型设置**에서 모델과 응답 언어를 설정하세요. 화면은 중국어 간체이며 응답은 한국어, 중국어, 영어, 일본어를 지원합니다. 로컬 검사, 메모, 전투 모의실험은 오프라인에서도 사용할 수 있습니다.

## 호환 범위

| 엔진 | 프로젝트 | 기능 |
| --- | --- | --- |
| MV | `.rpgproject` | 맵, 이벤트, 데이터베이스, 리소스, 플러그인, 모의 전투, 복사본 테스트 |
| MZ | `.rmmzproject` | 맵, 이벤트, 데이터베이스, 리소스, 플러그인, 모의 전투 |
| VX Ace | `.rvproj2` | RGSS3 데이터 읽기, 타일과 이벤트 편집 |
| XP | `.rxproj` | RGSS 데이터 읽기, 3개 레이어의 통행 검사, 타일과 이벤트 편집 |

VX, 2003, 2000은 향후 지원 예정입니다. ACTION GAME MAKER, RPG MAKER U2U, Pixel Game Maker MV / アクションゲームツクールMV는 지원 대상에서 제외됩니다.

## 제작과 검증

**制作计划**에서 목표와 검증 조건을 입력합니다. 한 줄에 단계 이름, 필수 도구, 선택 사항인 JSON 조건을 작성합니다.

```text
맵 2 이동 위치 검사 | review_events | [{"kind":"valid_transfers","mapId":2}]
맵 2 이동 경로 및 중복 보상 | map_layout route_trials explore_event
```

최신 버전과 대상 맵의 검사 결과를 대조합니다. **草稿与备份**에서 변경 사항을 확인하고 저장한 뒤 편집기에서 프로젝트를 다시 여세요. **项目记忆**에서는 설정 이력, 충돌하는 후보, 동의어, 사용자 의견, 테스트 기록을 관리합니다.

이벤트 검사는 선택지, 조건 분기, 스위치, 변수, 소지금, 반복 보상을 추적합니다. 최대 8회 방문, 128개 경로를 기록합니다. MV 복사본은 게임 스크립트를 실행하므로 신뢰할 수 있는 프로젝트만 테스트하세요.

**战斗与经济**에서 직업, 장비, 기술, 적을 지정해 일대일 전투를 10~3000회 실행합니다. 승률, 95% 구간, 턴 수, 순수입을 비교합니다. 속성, 상태 효과, 별도 플러그인은 편집기에서 확인하세요.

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
