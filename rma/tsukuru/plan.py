"""Editable milestones. Only require tools actually offered for the selected engine."""

STAGES = [
    (
        "brief",
        "draft_document",
        "确定受众、时长、核心循环和失败条件，写一页设计稿",
        "Write a brief with audience, duration, core loop and fail states",
        "対象、長さ、遊びの流れと失敗条件を企画書にまとめる",
        "대상, 분량, 핵심 루프와 실패 조건을 기획서에 정리",
    ),
    (
        "world",
        "draft_document",
        "梳理人物关系、故事分支、结局和开关编号，建立剧情表",
        "Document characters, branches, endings and switch IDs",
        "人物関係、分岐、結末、スイッチ番号を整理",
        "인물 관계, 분기, 결말과 스위치 번호 정리",
    ),
    (
        "prototype",
        "inspect_map inspect_cell",
        "选定出生点、首个交互与出口，核对可玩原型的站位",
        "Choose and inspect the spawn, first interaction and exit",
        "開始地点、最初の操作、出口を確認",
        "시작 위치, 첫 상호작용과 출구 확인",
    ),
    (
        "maps",
        "review_layers map_layout inspect_cell",
        "按角色动线核对图层、遮挡、柜台、区域与传送落点",
        "Check layers, occlusion, counters, regions and transfer landings",
        "レイヤー、遮蔽、カウンター、リージョン、移動先を確認",
        "레이어, 가림, 카운터, 영역과 이동 지점 점검",
    ),
    (
        "events",
        "draft_event review_events",
        "制作首个可交互事件，检查页条件、重复触发与自动执行",
        "Build the first interaction and check page priority, repeats and autoruns",
        "最初のイベントを作り、ページ条件、再実行、自動開始を確認",
        "첫 이벤트 제작 후 페이지 조건, 반복과 자동 실행 확인",
    ),
    (
        "story",
        "review_story experience_review search_project",
        "检查分支对白、说话人、控制符和本地化用语",
        "Check dialogue branches, speaker names, control codes and terminology",
        "分岐会話、話者、制御文字、用語を確認",
        "분기 대사, 화자, 제어 문자와 용어 확인",
    ),
    (
        "actors",
        "actor_stats growth_scenario",
        "校准角色定位、职业成长、装备与技能习得节奏",
        "Tune role, class growth, gear and skill progression",
        "役割、成長、装備、スキル習得を調整",
        "역할, 성장, 장비와 스킬 습득 조정",
    ),
    (
        "battle",
        "review_game growth_scenario",
        "对照关键等级估算战斗回合、奖励与商店购买成本",
        "Estimate combat length, rewards and shop costs at key levels",
        "節目の戦闘時間、報酬、購入費用を試算",
        "레벨별 전투 길이, 보상과 구매 비용 추산",
    ),
    (
        "assets",
        "sprites music_audit",
        "清点角色图、演出素材和音频引用，列出缺失项与授权待核项",
        "Inventory sprites, cutscene assets and audio. List missing files and license checks",
        "歩行画像、演出、音声素材の不足と権利を確認",
        "캐릭터, 연출 및 오디오 파일의 누락과 권리 점검",
    ),
    (
        "ux",
        "review_game plugins",
        "检查开场引导、菜单、存档、输入反馈与插件顺序",
        "Review onboarding, menus, saves, input feedback and plugin order",
        "導入、メニュー、セーブ、操作感、プラグイン順を確認",
        "도입, 메뉴, 저장, 입력 피드백과 플러그인 순서 검토",
    ),
    (
        "test",
        "trace_quest review_events explore_event route_trials",
        "从新游戏推演关键事件，检查失败重试、回访和重复结算",
        "Trace key events from New Game, retries, revisits and duplicate rewards",
        "ニューゲームから再挑戦、再訪、二重報酬を検証",
        "새 게임부터 재시도, 재방문과 중복 보상 검증",
    ),
    (
        "release",
        "audit verify",
        "复核发布依赖、事件错误和改动范围，列出实机回归与发布清单",
        "Audit dependencies, events and changes. Prepare device test and release checklists",
        "依存関係、イベントと変更点を確認し、実機検証・公開リストを作成",
        "의존성, 이벤트와 변경 범위 검토 후 실기 테스트 및 출시 목록 작성",
    ),
]
LEGACY = [
    (
        "brief",
        "inspect_map",
        "结合现有工程确定范围、玩法循环、角色与分支",
        "Scope the loop, cast and branches for this project",
        "企画範囲、遊び、登場人物、分岐を整理",
        "기획 범위, 핵심 루프, 인물 및 분기 정리",
    ),
    (
        "assets",
        "sprites",
        "核对角色图规格与引用，检查演出素材",
        "Review character sheet sizes, references and cutscene assets",
        "歩行画像の仕様、参照、演出素材を確認",
        "캐릭터 규격, 참조와 연출 자산 점검",
    ),
]
LIVE = {
    "MV": (
        "play",
        "live_quest",
        "在 MV 副本实测主线并记录中断点",
        "Play the main path on an MV copy and record stops",
        "MV の複製で本編をテストし停止点を記録",
        "MV 복사본에서 주요 경로 테스트 및 중단 지점 기록",
    ),
    "RGSS": (
        "play",
        "rgss_playtest",
        "从编辑器 F12 试玩副本并核对 NPC 对话",
        "Use F12 on a copy and verify NPC dialogue",
        "複製を F12 でテストし NPC の会話を確認",
        "F12로 복사본을 테스트하고 NPC 대사 확인",
    ),
}


def blueprint(version, language, *, live=False, demo=False):
    legacy = version in ("XP", "VXAce")
    index = {"zh-CN": 2, "en": 3, "ja": 4, "ko": 5}.get(language, 3)
    steps = list(STAGES)
    if legacy:
        steps = [LEGACY[0], *steps[2:6], LEGACY[1], *steps[-2:]]
    if live and not demo and version != "MZ":
        steps.insert(-1, LIVE["RGSS" if legacy else "MV"])
    return [{"title": row[index], "requires": row[1].split()} for row in steps]
