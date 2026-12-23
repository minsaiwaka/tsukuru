"""Native desktop widgets and report formatting."""

import json

from PySide6.QtCore import QPointF, QRectF, Qt, Signal
from PySide6.QtGui import QColor, QPainter, QPen
from PySide6.QtWidgets import (
    QComboBox,
    QHBoxLayout,
    QLabel,
    QLineEdit,
    QPushButton,
    QSpinBox,
    QTextBrowser,
    QVBoxLayout,
    QWidget,
)

from .routes import Grid

STYLE = """
QWidget {background:#fafbf9;color:#22332f;font:14px "Microsoft YaHei UI"}
QLabel {background:transparent}
QLabel#title {font-size:23px;font-weight:bold;letter-spacing:1px}
QLabel#strong {font-size:16px;font-weight:bold}
QLabel#muted {font-size:13px;color:#56706a}
QLabel#error {color:#aa411b}
QWidget#sidebar QWidget {background:transparent}
QWidget#sidebar {background:#eef2ee;border-right:1px solid #dae2dd}
QPushButton {background:white;border:1px solid #d6ded9;border-radius:7px;padding:7px 12px}
QPushButton:hover {background:#edf3ed;border-color:#8aa69b}
QPushButton:disabled {color:#97a8a2;background:#f3f5f2}
QPushButton#go {background:#116953;color:white;border-color:#116953;font-weight:bold}
QPushButton#go:hover {background:#0e5646}
QPushButton#nav {background:transparent;border:0;text-align:left;padding:11px 16px;font-size:15px;color:#46625b}
QPushButton#nav:hover {background:#e4ebe5}
QPushButton#nav:checked {background:#d3e8df;color:#105a45;font-weight:bold}
QLineEdit,QSpinBox,QComboBox,QPlainTextEdit,QTextBrowser,QListWidget {background:white;border:1px solid #d5dfd9;border-radius:7px;padding:7px;selection-background-color:#15745b}
QSpinBox,QComboBox {padding-right:20px}
QComboBox QAbstractItemView{background:white;selection-background-color:#d3e8df;selection-color:#105a45}
QLineEdit:focus,QPlainTextEdit:focus,QComboBox:focus {border-color:#438675}
QListWidget::item {padding:8px;border-radius:4px}
QListWidget::item:selected {color:#105a45;background:#d3e8df}
QToolTip {background:white;color:#22332f}
QCheckBox {background:transparent;spacing:7px}
QTabBar::tab {background:#eef2ee;padding:9px 19px}
QTabBar::tab:selected {background:#d3e8df;color:#105a45}
QTabWidget::pane {border:0;padding-top:10px}
"""


def label(s="", role=""):
    w = QLabel(s)
    w.setObjectName(role)
    w.setTextFormat(Qt.PlainText)
    return w


def btn(s, call=None, role=""):
    b = QPushButton(s)
    b.setObjectName(role)
    b.setCursor(Qt.PointingHandCursor)
    if call:
        b.clicked.connect(lambda: call())
    return b


def box(*items, h=False, space=10):
    w = QWidget()
    layout = (QHBoxLayout if h else QVBoxLayout)(w)
    layout.setContentsMargins(0, 0, 0, 0)
    layout.setSpacing(space)
    for item in items:
        if item is None:
            layout.addStretch()
        elif isinstance(item, tuple):
            layout.addWidget(*item)
        else:
            layout.addWidget(item)
    return w


def row(*items):
    return box(*items, h=True)


def line(prompt="", secret=False):
    w = QLineEdit()
    w.setPlaceholderText(prompt)
    if secret:
        w.setEchoMode(QLineEdit.Password)
    return w


def spin(value=1, lo=1, hi=9999):
    s = QSpinBox()
    s.setRange(lo, hi)
    s.setValue(value)
    return s


def choose(options=None):
    c = QComboBox()
    c.setSizeAdjustPolicy(QComboBox.AdjustToMinimumContentsLengthWithIcon)
    if options:
        for k, v in options.items():
            c.addItem(v, k)
    return c


def viewer():
    t = QTextBrowser()
    t.setOpenLinks(False)
    t.document().setDocumentMargin(10)
    return t


TITLE = dict(
    seed="随机种子",
    stats="角色参数",
    skill="技能",
    enemyActions="敌方行动",
    name="名称",
    expr="公式",
    map="地图",
    at="位置",
    action="操作",
    distance="距离",
    hit="命中",
    cost="消耗",
    crit="暴击",
    var="浮动",
    repeats="次数",
    visit="访问次数",
    gold="金币",
    page="页码",
    delta="变化",
    position="位置",
    runs="各轮试玩",
    speakers="说话人",
    cells="格数",
    regions="区域",
    detours="绕行测试",
    blocked="阻挡位置",
    success="可绕行",
    activeTriggers="生效触发类型",
    transfers="传送目标",
    errors="错误",
    warnings="提示",
    maps="地图",
    pages="事件页",
    lines="对话行",
    choices="选项",
    longestDialogue="最长连续对话",
    components="独立步行区",
    deadEnds="死胡同",
    upperTileDensity="上层覆盖率",
    count="记录数",
    trials="模拟场次",
    wins="胜场",
    losses="负场",
    timeouts="超时",
    medianTurns="回合中位数",
    p90Turns="回合 P90",
    meanRemainingHP="平均剩余 HP",
    netGoldPerAttempt="场均净收益",
    attemptsAtMeanIncome="按均值估算所需场次",
    verified="实机验证",
    region="区域",
    layers="图层",
    shadow="阴影",
    directions="通行方向",
    complete="检查完成",
    events="事件",
    opening="开场",
    issues="待核查",
    review="建议",
    lessons="经验",
    facts="项目设定",
    priorWork="相关记录",
    notes="笔记",
    conflicts="冲突",
    repeated_reward="重复奖励",
    deadlock="死锁",
    budget="遍历上限",
    autorun_cycle="自动事件循环",
    invalid_transfer="传送目标无效",
    unresolved="未解析",
    story="叙事",
    steps="操作",
    examples="示例",
    sources="资料",
    manual="手册",
    areas="分区",
    fragmentedRegions="跨区标记",
    upperTilesByThird="九宫格上层图块",
    matches="匹配项",
    title="标题",
    mapId="地图",
    eventId="事件",
    traces="遍历路径",
    routes="可选路线",
    summary="摘要",
    stop="中止原因",
    scope="范围",
)


def describe(data, depth=0):
    if isinstance(data, bool):
        return "是" if data else "否"
    if not isinstance(data, (dict, list)):
        return str(data)
    if isinstance(data, list):
        if all(not isinstance(x, (dict, list)) for x in data):
            return "、".join(map(str, data))
        return "\n".join("• " + describe(x, depth + 1) for x in data[:40])
    if depth and "code" in data:
        d = data
        target = d.get("target") or {}
        return "  ".join(
            str(x)
            for x in [
                TITLE.get(d["code"], d["code"]),
                d.get("name"),
                f"E{d['eventId']}" if d.get("eventId") else "",
                f"第 {d['page']} 页" if d.get("page") else "",
                f"第 {d['line']} 行" if d.get("line") else "",
                f"→ M{target.get('mapId')}"
                if isinstance(target, dict) and target.get("mapId")
                else "",
                d.get("reason"),
                d.get("message"),
                f"第 {d['visit']} 次访问" if d.get("visit") else "",
            ]
            if x
        )
    parts = []
    if depth == 0 and "activeTriggers" in data:
        t = ["确定键", "玩家接触", "事件接触", "自动执行", "并行处理"]
        parts.append(
            f"地图 {data['mapId']}    {data['events']} 个事件  ·  {data['pages']} 页"
        )
        parts.append(f"{data['count']} 项待核查" if data["count"] else "事件页检查通过")
        if data.get("issues"):
            parts.append(describe(data["issues"], 1))
        parts.append(
            "触发方式\n"
            + "    ".join(
                f"{t[int(k)]} × {n}" for k, n in data["activeTriggers"].items()
            )
        )
        if data.get("transfers"):
            parts.append(
                "传送目标\n"
                + "    ".join(f"M{k} × {n}" for k, n in data["transfers"].items())
            )
        return "\n\n".join(parts)
    if "winRate" in data:
        parts.append(
            "胜率  {:.1%}     95% 区间  {:.1%} – {:.1%}".format(
                data["winRate"], *data["wilson95"]
            )
        )
    for k, v in data.items():
        if (
            k
            in (
                "winRate",
                "wilson95",
                "points",
                "legs",
                "timeline",
                "state",
                "token",
                "trace",
                "data",
                "keyId",
            )
            or v is None
            or v == ""
            or v == []
            or v == {}
        ):
            continue
        if k == "stats" and "winRate" in data:
            parts.append(
                "角色参数\n"
                + "   ".join(
                    f"{key} {value}"
                    for key, value in zip(
                        ("HP", "MP", "攻击", "防御", "魔攻", "魔防", "敏捷", "幸运"),
                        v.values(),
                    )
                )
            )
            continue
        if k == "skill" and "winRate" in data:
            parts.append(v["name"] + "    " + v["expr"])
            continue
        if k == "scope" and v == "static geometry":
            v = "静态地图"
        if k == "scope" and isinstance(v, str) and v.startswith("bounded event"):
            v = "有限次回访，战斗按结果分支"
        if k == "scope" and v == "static":
            v = "静态寻路"
        if k == "routes":
            parts.extend(
                f"路线 {i}   {r['distance']} 步   站位 ({r['at']['x']}, {r['at']['y']})"
                for i, r in enumerate(v, 1)
            )
            continue
        if k == "traces":
            parts.append(f"遍历路径    {len(v)}")
            continue
        if k == "upperTileDensity":
            v = f"{v:.1%}"
        val = (
            describe(v, depth + 1)
            if depth < 5
            else json.dumps(v, ensure_ascii=False)[:280]
        )
        parts.append(str(TITLE.get(k, k)) + ("\n" if "\n" in val else "   ") + val)
    return ("   " if depth else "\n\n").join(parts)


class Canvas(QWidget):
    selected = Signal(int, int)

    def __init__(self):
        super().__init__()
        self.g = None
        self.paths = []
        self.setMinimumSize(310, 250)
        self.setCursor(Qt.CrossCursor)

    def load(self, p, mid):
        self.g = Grid(p, mid)
        self.origin = p.start
        self.paths = []
        self.tile = None
        self.update()

    def mousePressEvent(self, event):
        if self.g and hasattr(self, "scale"):
            x = int((event.position().x() - self.left) // self.scale)
            y = int((event.position().y() - self.top) // self.scale)
            if self.g.inside((x, y)):
                self.tile = (x, y)
                self.update()
                self.selected.emit(x, y)

    def paintEvent(self, event):
        g = self.g
        if not g:
            return
        q = QPainter(self)
        q.setRenderHint(QPainter.Antialiasing)
        q.setPen(Qt.NoPen)
        q.setBrush(QColor("#e8eeea"))
        q.drawRoundedRect(self.rect(), 10, 10)
        z = self.scale = min((self.width() - 30) / g.w, (self.height() - 30) / g.h)
        self.left = (self.width() - z * g.w) / 2
        self.top = (self.height() - z * g.h) / 2
        q.translate(self.left, self.top)
        step = max(1, int(1 / z))
        gap = 1 if z >= 9 else 0
        for y in range(0, g.h, step):
            for x in range(0, g.w, step):
                i = g.index((x, y))
                mask = g.mask[i]
                v = g.m["data"][i]
                c = (
                    "#718683"
                    if mask == 15
                    else "#b9b1a3"
                    if mask is None
                    else "#bad3c7"
                    if any(g.m["data"][i + g.size * k] for k in (1, 2, 3))
                    else ["#f7fbf5", "#e0efdb", "#dbe9dd", "#d1e6de", "#e5edde"][v % 5]
                )
                q.fillRect(
                    QRectF(z * x, z * y, z * step - gap, z * step - gap), QColor(c)
                )

        def pt(x, y):
            return QPointF((x + 0.5) * z, (y + 0.5) * z)

        for n, points in reversed(list(enumerate(self.paths[:5]))):
            q.setPen(
                QPen(
                    QColor("#16816a" if not n else "#7cb7b7"),
                    max(1, z * 0.14),
                    Qt.DashLine if n else Qt.SolidLine,
                )
            )
            for a, b in zip(points, points[1:]):
                if a[0] == b[0] == g.mid and abs(a[1] - b[1]) + abs(a[2] - b[2]) == 1:
                    q.drawLine(pt(*a[1:]), pt(*b[1:]))

        def marker(x, y, s, c):
            p = pt(x, y)
            r = max(2, z * 0.43)
            q.setPen(QPen(QColor("white"), 1.3))
            q.setBrush(QColor(c))
            q.drawEllipse(p, r, r)
            if z > 17:
                q.drawText(
                    QRectF(p.x() - z / 2, p.y() - z / 2, z, z), Qt.AlignCenter, s
                )

        if self.origin[0] == g.mid:
            marker(*self.origin[1:], "S", "#146452")
        for e in g.m["events"]:
            marker(
                e["x"], e["y"], str(e["id"]), "#b95a32" if e["active"] else "#8b9694"
            )
        if self.tile:
            q.setBrush(Qt.NoBrush)
            q.setPen(QPen(QColor("#183c5c"), 2))
            q.drawRect(QRectF(self.tile[0] * z, self.tile[1] * z, z, z))
        q.end()
