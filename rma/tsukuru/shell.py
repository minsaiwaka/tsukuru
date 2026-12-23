"""Conversation workspace, project rail, and on-demand panels."""

from __future__ import annotations

import json
import re
from html import escape
from itertools import groupby
from pathlib import Path

from PySide6.QtCore import QSize, Qt, QTimer, Signal
from PySide6.QtGui import (
    QAction,
    QColor,
    QIcon,
    QKeySequence,
    QPainter,
    QPixmap,
    QShortcut,
)
from PySide6.QtSvg import QSvgRenderer
from PySide6.QtWidgets import (
    QAbstractButton,
    QApplication,
    QCheckBox,
    QFileDialog,
    QGraphicsDropShadowEffect,
    QLabel,
    QLineEdit,
    QListWidget,
    QListWidgetItem,
    QMenu,
    QPlainTextEdit,
    QSizePolicy,
    QStackedWidget,
    QTabWidget,
    QVBoxLayout,
    QWidget,
)

from . import __version__
from .catalog import resource
from .store import ROOT
from .widgets import Canvas, box, btn, choose, describe, label, line, row, viewer

EN = resource("resources/desktop.en.json")
PATHS = resource("resources/icons.json")
DEMO = {
    "雾镇手记": "Fogtown Journal",
    "钟楼街": "Clocktower Street",
    "诊所大厅": "Clinic Lobby",
    "报刊亭": "Newsstand",
    "旧路标": "Old Signpost",
    "学徒": "Apprentice",
    "雾林守卫": "Mistwood Guard",
    "基础攻击": "Basic attack",
}


def vector(key, size=17, color="#565656"):
    if key == "brand":
        return QApplication.windowIcon()
    svg = f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="{color}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="{PATHS[key]}"/></svg>'
    pix = QPixmap(size * 3, size * 3)
    pix.fill(Qt.transparent)
    p = QPainter(pix)
    QSvgRenderer(svg.encode()).render(p)
    p.end()
    pix.setDevicePixelRatio(3)
    return QIcon(pix)


def mark(key, size):
    w = label()
    w.setFixedSize(size, size)
    w.setPixmap(vector(key, size).pixmap(QSize(size, size), w.devicePixelRatioF()))
    return w


def button(key, text, action, role="tool", size=17, tip=""):
    b = btn(text, action, role)
    b.setIcon(vector(key, size, "white" if role == "send" else "#595959"))
    b.setIconSize(QSize(size, size))
    b.setAccessibleName(tip or text)
    if tip:
        b.setToolTip(tip)
    if role == "icon":
        b.setFixedSize(32, 32)
    return b


def rule():
    w = QWidget()
    w.setObjectName("line")
    w.setFixedHeight(1)
    return w


def pad(w, x, y=None):
    if y is None:
        y = x
    w.layout().setContentsMargins(x, y, x, y)
    return w


def shadow(w, amount=23, opacity=21):
    fx = QGraphicsDropShadowEffect(w)
    fx.setOffset(0, 4)
    fx.setBlurRadius(amount)
    fx.setColor(QColor(0, 0, 0, opacity))
    w.setGraphicsEffect(fx)


def footer_action(b, extra):
    l = label(extra, "hint")
    l.setAttribute(Qt.WA_TransparentForMouseEvents)
    layout = QVBoxLayout(b)
    layout.setContentsMargins(0, 0, 13, 0)
    layout.addWidget(l, 0, Qt.AlignRight | Qt.AlignVCenter)
    return l


class Prompt(QPlainTextEdit):
    submitted = Signal()

    def keyPressEvent(self, e):
        if e.key() in (Qt.Key_Return, Qt.Key_Enter) and e.modifiers() == Qt.NoModifier:
            if self.toPlainText().strip():
                self.submitted.emit()
            return
        super().keyPressEvent(e)


class Shade(QWidget):
    def __init__(self, parent):
        super().__init__(parent)
        self.setObjectName("shade")
        self.setAttribute(Qt.WA_StyledBackground)
        self.hide()

    def mousePressEvent(self, event):
        if not self.parent().dialog.geometry().contains(event.position().toPoint()):
            self.parent().goto(1)
        event.accept()


class Shell:
    def L(self, cn, en):
        return en if self.english else cn

    def demo_name(self, v):
        return DEMO.get(v, v) if self.english and self.e.project.demo else v

    def setup_shell(self):
        self.english = self.e.store.get("desktop-locale", "zh-CN") == "en"
        self.setObjectName("root")
        self.setWindowTitle("Tsukuru")
        self.setMinimumSize(840, 620)
        display = QApplication.primaryScreen().availableGeometry()
        self.resize(min(1440, display.width() - 50), min(920, display.height() - 80))
        self.status = label("", "notice")
        self.status.setParent(self)
        self.status.setWordWrap(True)
        self.status.hide()
        self.fade = QTimer(self)
        self.fade.setSingleShot(True)
        self.fade.timeout.connect(self.status.hide)
        self.nav = []
        self.title = label("", "title")
        self.sub = label("", "muted")
        self.pages = QStackedWidget()
        self.pages.setSizePolicy(QSizePolicy.Ignored, QSizePolicy.Ignored)

        self.home = self.chat_ui()
        self.side = self.sidebar()
        self.rail = self.inspector()
        for page in (
            self.inspect_ui,
            QWidget,
            self.plan_ui,
            self.battle_ui,
            self.memory_ui,
            self.files_ui,
            self.history_ui,
            self.guide_ui,
            self.model_ui,
        ):
            w = page()
            self.pages.addWidget(w)
        self.shell = box(self.side, (self.home, 1), self.rail, h=True, space=0)
        root = QVBoxLayout(self)
        root.setContentsMargins(0, 0, 0, 0)
        root.addWidget(self.shell)
        self.shade = Shade(self)
        self.dialog = pad(
            box(
                row(
                    self.title,
                    self.sub,
                    None,
                    button("close", "", lambda: self.goto(1), "icon", 16, "Esc"),
                ),
                (self.pages, 1),
                space=15,
            ),
            27,
            24,
        )
        self.dialog.setParent(self.shade)
        self.dialog.setObjectName("popup")
        shadow(self.dialog, 46, 43)
        self.shortcuts = []
        for key, slot in [
            ("Ctrl+N", self.new_task),
            ("Ctrl+K", self.find_text),
            ("Ctrl+O", self.open_file),
            ("Ctrl+,", lambda: self.goto(8)),
            ("Ctrl+B", self.toggle_left),
            ("Ctrl+Shift+P", self.toggle_rail),
            ("Esc", self.escape_panel),
        ]:
            sc = QShortcut(QKeySequence(key), self)
            sc.activated.connect(slot)
            self.shortcuts.append(sc)
        self.rail.hide()
        self.overlay_index = 1
        self.retranslate()
        self.clock = QTimer(self)
        self.clock.timeout.connect(self.alive)
        self.clock.start(1800)
        self.reload_config()
        self.refresh(self.loop.run_until_complete(self.ws.snapshot()))
        self.goto(1)
        self.run_check()

    def info(self, text):
        text = str(text or "")
        if text in ("就绪", "Ready", ""):
            self.status.hide()
            return
        self.status.setText(self.translated(text)[:240])
        self.status.setToolTip(text)
        self.status.setMaximumWidth(max(240, min(720, self.width() - 60)))
        self.status.adjustSize()
        self.status.move(
            (self.width() - self.status.width()) // 2,
            self.height() - self.status.height() - 18,
        )
        self.status.raise_()
        self.status.show()
        self.fade.start(5400)

    def sidebar(self):
        nav = []

        def item(key, name, fn, shortcut=""):
            b = button(key, "  " + name, fn, "nav", 17)
            b.setFixedHeight(35)
            nav.append(b)
            self.nav.append(b)
            if shortcut:
                return footer_action(b, shortcut)
            return b

        self.collapse = button("panel", "", self.toggle_left, "icon", 17, "Ctrl+B")
        brand = pad(
            row(mark("brand", 24), label("Tsukuru", "brand"), None, self.collapse),
            10,
            0,
        )
        brand.setFixedHeight(53)
        item("edit", "新任务", self.new_task, "Ctrl N")
        self.nav[0].setCheckable(True)
        item("search", "搜索", self.find_text, "Ctrl K")
        self.plan_count = item("route", "制作计划", lambda: self.goto(2), " ")
        item("audit", "工程检查", lambda: self.open_check("audit"))
        self.task_count = item("archive", "任务归档", lambda: self.goto(6), "0")
        item("folder", "打开工程", self.open_file)
        nav.append(pad(box(rule()), 12, 13))
        self.skill_count = item("box", "技能与插件", self.skills_menu, "10")
        item("nodes", "项目知识库", lambda: self.goto(4))
        item("book", "引擎资料库", lambda: self.goto(7))
        self.recent = QListWidget()
        self.recent.setObjectName("list")
        self.recent.setHorizontalScrollBarPolicy(Qt.ScrollBarAlwaysOff)
        self.recent.itemClicked.connect(
            lambda r: self.action("open", id=r.data(Qt.UserRole))
        )
        self.rec_title = pad(row(label("最近会话", "muted"), None), 12, 7)
        self.locale = choose({"zh-CN": "简体中文", "en": "English"})
        self.locale.setCurrentIndex(int(self.english))
        self.locale.setStyleSheet(
            "QComboBox {background:transparent;border:0;padding:6px 13px} QComboBox:hover{background:#ededed}"
        )
        self.locale.activated.connect(self.change_locale)
        nav.extend([self.rec_title, (self.recent, 1), self.locale])
        item("settings", "模型设置", lambda: self.goto(8))
        self.account_btn = item("brand", self.e.store.name, self.account_menu)
        self.account_btn.setIconSize(QSize(23, 23))
        side = pad(box(brand, *nav, space=2), 12, 9)
        side.setObjectName("left")
        side.setFixedWidth(246)
        return side

    def chat_ui(self):
        self.showleft = button("panel", "", self.toggle_left, "icon", 17, "Ctrl+B")
        self.showleft.hide()
        self.meter = button("meter", "", self.usage, "icon", 17)
        self.side_btn = button("panel", "工程", self.toggle_rail, "flat")
        self.side_btn.setCheckable(True)
        self.drafts = button("archive", "", lambda: self.goto(5))
        self.drafts.hide()
        self.crumb = btn("", self.project_menu, "flat")
        self.crumb.setMaximumWidth(215)
        head = row(
            self.showleft, self.crumb, None, self.drafts, self.meter, self.side_btn
        )
        head.setFixedHeight(60)
        self.chat = viewer()
        self.chat.setObjectName("stream")
        self.chat.hide()
        self.project = btn("", self.project_menu, "project")
        self.project.setSizePolicy(QSizePolicy.Maximum, QSizePolicy.Preferred)
        self.project.setMinimumWidth(0)
        self.hero = row(
            None,
            mark("brand", 43),
            self.project,
            button("down", "", self.project_menu, "icon", 15),
            None,
        )
        self.hero.setFixedHeight(52)
        self.prompt = Prompt()
        self.prompt.setObjectName("prompt")
        self.prompt.setPlaceholderText("描述一个任务…")
        self.prompt.setMinimumHeight(60)
        self.prompt.setMaximumHeight(170)
        self.prompt.submitted.connect(self.submit_prompt)
        self.prompt.textChanged.connect(self.resize_prompt)
        self.use_model = button("chip", "接入模型", lambda: self.goto(8))
        self.use_model.setMaximumWidth(170)
        self.allow = QAction(self)
        self.allow.setCheckable(True)
        self.plugins = QAction(self)
        self.plugins.setCheckable(True)
        self.access = button("shield", "标准权限", self.access_menu)
        for action in (self.allow, self.plugins):
            action.toggled.connect(self.show_access)
        self.send_btn = button("arrow", "", self.submit_prompt, "send", 21, "Enter")
        self.send_btn.setFixedSize(36, 36)
        self.attach = button("plus", "", self.attach_menu, "icon", 17)
        self.skills = button("bolt", "技能", self.skills_menu)
        self.studio = button("media", "制作", self.studio_menu)
        self.tools = box(
            self.attach,
            self.use_model,
            self.skills,
            self.studio,
            None,
            self.access,
            self.send_btn,
            h=True,
            space=5,
        )
        self.composer = box(self.prompt, self.tools, space=6)
        self.composer.setObjectName("composer")
        self.composer.layout().setContentsMargins(16, 15, 16, 13)
        shadow(self.composer, 21, 18)
        self.resume = btn("恢复任务", lambda: self.send(resume=True), "go")
        self.abandon = btn(
            "放弃任务", lambda: self.action("abandon", id=self.pause["id"])
        )
        self.cancelbar = row(
            btn("暂停", lambda: self.control("pause"), "flat"),
            btn("停止", lambda: self.control("stop"), "flat"),
        )
        self.cancelbar.hide()
        self.recovery = row(None, self.resume, self.abandon, self.cancelbar)
        self.recovery.hide()
        self.quick = row(
            None,
            button("audit", "检查工程", lambda: self.open_check("audit"), "quick"),
            button("plus", "创建事件", self.create_prompt, "quick"),
            button("route", "检查路线", self.show_route, "quick"),
            button("box", "查找对白", self.find_text, "quick"),
            None,
        )
        self.intro = box(self.hero, self.recovery, self.composer, self.quick, space=26)
        self.intro.setMaximumWidth(750)
        self.chat.setMaximumWidth(790)
        self.quick.layout().setSpacing(10)
        self.column = box(None, (self.chat, 1), self.intro, None, space=10)
        self.column.layout().setStretch(0, 1)
        self.column.layout().setStretch(3, 1)
        self.column.setMaximumWidth(750)
        body = row(None, (self.column, 100), None)
        body.layout().setSpacing(0)
        body.layout().setStretch(0, 1)
        body.layout().setStretch(2, 1)
        page = box(head, (body, 1), space=0)
        page.layout().setContentsMargins(21, 0, 21, 52)
        return page

    def inspector(self):
        self.meta = label("", "mono")
        head = pad(
            row(
                label("工程", "strong"),
                self.meta,
                None,
                button("close", "", self.toggle_rail, "icon", 16, "Esc"),
            ),
            19,
            0,
        )
        head.setFixedHeight(60)
        self.rail_maps = choose()
        self.rail_maps.setStyleSheet(
            "QComboBox {background:transparent;border:0;padding:5px 18px 5px 2px;font-weight:600}"
        )
        self.rail_maps.activated.connect(lambda: self.select_map(self.rail_maps))
        self.dims = label("", "mono")
        self.coords = label()
        self.map_no = label()
        self.canvas = Canvas()
        self.canvas.selected.connect(self.probe)
        card = pad(
            box(
                row(
                    label("MAP"),
                    None,
                    btn("检查", lambda: self.open_check("review_events")),
                    None,
                    self.map_no,
                ),
                (self.canvas, 1),
                row(self.coords, None, label("STATIC")),
                space=9,
            ),
            14,
            12,
        )
        card.setObjectName("mapCard")
        card.setMaximumHeight(261)
        self.event_count = label("", "mono")
        self.eventlist = QListWidget()
        self.eventlist.setObjectName("list")
        self.eventlist.itemClicked.connect(self.click_event)

        self.eventlist.setHorizontalScrollBarPolicy(Qt.ScrollBarAlwaysOff)
        self.eventlist.setMinimumHeight(40)
        events = box(
            row(label("事件", "muted"), None, self.event_count), (self.eventlist, 1)
        )
        inner = pad(
            box(
                row(button("book", "工程约定", self.open_rules), None),
                rule(),
                row((self.rail_maps, 1), self.dims),
                (card, 4),
                (pad(events, 0, 12), 5),
                space=9,
            ),
            20,
            13,
        )
        w = box(head, rule(), (inner, 1), space=0)
        w.setFixedWidth(314)
        w.setObjectName("right")
        return w

    def click_event(self, item):
        if not self.busy:
            self.events.setCurrentIndex(self.eventlist.row(item))
            self.show_route()

    def open_rules(self):
        self.goto(4)
        self.pages.widget(4).setCurrentIndex(1)

    def select_map(self, selector):
        mid = selector.currentData()
        for combo in [self.maps, self.rail_maps]:
            combo.setCurrentIndex(combo.findData(self.e.project.focus))
        if mid != self.e.project.focus:
            self.action("focus", mapId=mid)

    def sync_map(self):
        p = self.e.project
        self.project.setText(
            self.demo_name(self.data["info"]["title"])[:28].replace("&", "&&")
        )
        self.meta.setText(p.version + (" · DEMO" if p.demo else ""))
        self.coords.setText("X —  Y —")
        self.map_no.setText(f"{p.focus:03d}")
        self.rail_maps.clear()
        for m in self.data["info"]["maps"]:
            self.rail_maps.addItem(
                f"#{m['id']:03d}   " + self.demo_name(m["name"]), m["id"]
            )
        self.rail_maps.setCurrentIndex(self.rail_maps.findData(p.focus))
        self.dims.setText(f"{self.canvas.g.w} × {self.canvas.g.h}")
        self.eventlist.clear()
        for e in self.canvas.g.m["events"]:
            item = QListWidgetItem(self.eventlist)
            item.setSizeHint(QSize(240, 36))
            name = label(self.demo_name(e["name"]))
            name.setMinimumWidth(0)
            name.setSizePolicy(QSizePolicy.Ignored, QSizePolicy.Preferred)
            item.setToolTip(name.text())
            cell = pad(
                row(
                    label(f"#{e['id']:02d}", "mono"),
                    (name, 1),
                    label(f"{e['x']}, {e['y']}", "mono"),
                ),
                4,
                0,
            )
            cell.setAttribute(Qt.WA_TransparentForMouseEvents)
            self.eventlist.setItemWidget(item, cell)
        self.event_count.setText(str(self.eventlist.count()))

    def inspect_ui(self):
        self.maps = choose()
        self.maps.activated.connect(lambda: self.select_map(self.maps))
        self.events = choose()
        self.op = choose(self.actions)
        self.op.currentIndexChanged.connect(self.highlight)
        self.op.activated.connect(self.clear_report)
        self.events.activated.connect(self.clear_report)
        self.report = viewer()
        self.report.setObjectName("report")
        self.raw = QCheckBox("原始数据")
        self.raw.toggled.connect(self.render_report)
        self.query = line("搜索事件、台词、数据库")
        self.query.returnPressed.connect(self.search)
        self.playlist = btn("多路线试玩", self.multi)
        self.go = btn("运行", self.run_check, "go")
        self.tabs = {}
        for key, title in [
            ("audit", "概览"),
            ("search", "查找"),
            ("review_events", "事件"),
            ("explore_event", "分支"),
            ("review_layers", "图层"),
            ("route_trials", "路线"),
            ("map_layout", "构图"),
            ("experience_review", "引导"),
        ]:
            b = btn(title, lambda k=key: self.open_check(k), "tab")
            b.setCheckable(True)
            self.tabs[key] = b
        bar = box(
            *self.tabs.values(),
            btn("数值", lambda: self.goto(3), "tab"),
            None,
            h=True,
            space=3,
        )
        self.filterbar = row((self.query, 1), btn("查找", self.search, "go"))
        self.filterbar.hide()
        self.settings = row((self.op, 3), (self.maps, 4), (self.events, 3), self.go)
        self.highlight()
        return box(
            bar,
            rule(),
            self.settings,
            self.filterbar,
            (self.report, 1),
            rule(),
            row(
                btn("导出报告", self.export, "flat"),
                self.raw,
                None,
                self.playlist,
                btn("加入对话", self.to_chat, "go"),
            ),
            space=14,
        )

    def clear_report(self):
        self.report.clear()
        self.last = None
        self.canvas.paths = []
        self.canvas.update()

    def highlight(self):
        key = "search" if not self.filterbar.isHidden() else self.op.currentData()
        for k, b in self.tabs.items():
            b.setChecked(k == key)
        self.events.setEnabled(key in ("explore_event", "route_trials", "live"))
        self.maps.setEnabled(key not in ("audit", "sprites", "plugins"))

    def open_check(self, key):
        if self.busy:
            return
        self.goto(0)
        self.clear_report()
        searching = key == "search"
        self.filterbar.setVisible(searching)
        self.settings.setVisible(not searching)
        if searching:
            self.query.setFocus()
            self.report.clear()
            self.last = None
        else:
            self.op.setCurrentIndex(self.op.findData(key))
            self.run_check()
        self.highlight()

    def menu(self, where, items):
        menu = QMenu(self)
        menu.setAttribute(Qt.WA_DeleteOnClose)
        for v in items:
            if v is None:
                menu.addSeparator()
            elif isinstance(v, QAction):
                menu.addAction(v)
            else:
                action = menu.addAction(v[0])
                action.triggered.connect(lambda _, fn=v[1]: fn())
        menu.popup(where.mapToGlobal(where.rect().bottomLeft()))

    def project_menu(self):
        opts = [
            (self.L("打开工程", "Open project"), self.open_file),
            (self.L("新建工程", "New project"), self.new_file),
            (self.L("示例工程", "Demo project"), lambda: self.action("open", root="")),
            (self.L("草稿与备份", "Drafts & backups"), lambda: self.goto(5)),
        ]
        if not self.e.project.demo:
            opts.append(
                (self.L("打开编辑器", "Open in editor"), lambda: self.action("editor"))
            )
        self.menu(
            self.project if self.crumb.isHidden() else self.crumb,
            [
                *opts,
                None,
                *[
                    (f, lambda path=f: self.action("open", root=path))
                    for f in self.ws.meta["native"]["favorites"]
                ],
            ],
        )

    def account_menu(self):
        self.menu(
            self.account_btn,
            [
                ("Tsukuru  " + __version__, lambda: self.goto(7)),
                (self.L("锁定并退出", "Lock and quit"), self.lock),
            ],
        )

    def access_menu(self):
        self.allow.setText(self.L("允许副本试玩", "Allow playtests"))
        self.plugins.setText(self.L("允许插件修改", "Allow plugin changes"))
        self.menu(self.access, [self.allow, self.plugins])

    def show_access(self):
        self.access.setText(
            self.L("自定义权限", "Custom")
            if self.allow.isChecked() or self.plugins.isChecked()
            else self.L("标准权限", "Standard")
        )

    def usage(self):
        u = self.data.get("usage", {})
        self.info(
            self.L(
                "输入  {}    输出  {}    总计  {} tokens",
                "Input  {}    Output  {}    Total  {} tokens",
            ).format(
                *(
                    u.get(k) if u.get(k) is not None else "—"
                    for k in ("input", "output", "total")
                )
            )
        )

    def insert(self, text):
        self.goto(1)
        self.prompt.insertPlainText(text)
        self.prompt.setFocus()

    def skills_menu(self):
        items = [
            (f.parent.name, lambda name=f.parent.name: self.insert(name + " "))
            for f in sorted((ROOT / "skills").glob("*/SKILL.md"))
        ]
        self.menu(
            self.nav[6] if self.nav[6].underMouse() else self.skills,
            [
                *items,
                None,
                (
                    self.L("插件检查", "Check plugins"),
                    lambda: self.open_check("plugins"),
                ),
            ],
        )

    def studio_menu(self):
        self.menu(
            self.studio,
            [
                (self.L("战斗与经济", "Battle & economy"), lambda: self.goto(3)),
                (self.L("制作计划", "Project plan"), lambda: self.goto(2)),
                (self.L("草稿与备份", "Drafts & backups"), lambda: self.goto(5)),
                (
                    self.L("角色图检查", "Check sprites"),
                    lambda: self.open_check("sprites"),
                ),
                (self.L("副本试玩", "Playtest"), lambda: self.open_check("live")),
            ],
        )

    def attach_menu(self):
        self.menu(
            self.attach,
            [
                (self.L("插入文本文件", "Insert text file"), self.read_text),
                (self.L("打开工程", "Open project"), self.open_file),
                (self.L("新建工程", "New project"), self.new_file),
                (self.L("草稿与备份", "Drafts & backups"), lambda: self.goto(5)),
            ],
        )

    def read_text(self):
        f = QFileDialog.getOpenFileName(
            self,
            self.L("插入文本文件", "Insert text file"),
            "",
            "Text (*.md *.txt *.json *.csv)",
        )[0]
        if f:
            try:
                path = Path(f)
                if path.stat().st_size > 32000:
                    self.info(
                        self.L("请选择 32 KB 以内的文件", "Choose a file under 32 KB")
                    )
                    return
                self.insert(
                    "\n" + path.name + "\n" + path.read_text("utf-8-sig") + "\n"
                )
            except (OSError, UnicodeError) as e:
                self.info(str(e))

    def find_text(self):
        self.open_check("search")

    def new_task(self):
        self.goto(1)
        self.action("clear")

    def create_prompt(self):
        self.insert(
            self.L("在地图", "On map ")
            + f" #{self.e.project.focus:03d}"
            + self.L(" 创建事件，", " create an event that ")
        )

    def resize_prompt(self):
        self.prompt.setFixedHeight(
            max(
                74,
                min(
                    170,
                    round(
                        self.prompt.document().size().height()
                        * self.prompt.fontMetrics().lineSpacing()
                        + 16
                    ),
                ),
            )
        )

    def submit_prompt(self):
        if not self.prompt.toPlainText().strip():
            return
        if self.ws.agent:
            self.control("steer")
        else:
            self.send()

    def show_chat(self, active=False):
        history = active or bool(self.data.get("history")) or bool(self.pause)
        self.hero.setVisible(not history)
        self.quick.setVisible(not history)
        self.chat.setVisible(history)
        for i in (0, 3):
            self.column.layout().setStretch(i, 0 if history else 1)
        self.recovery.setVisible(active or bool(self.pause))
        self.cancelbar.setVisible(active)
        self.crumb.setVisible(history)
        self.crumb.setText(self.project.text() if history else "")
        self.home.layout().setContentsMargins(21, 0, 21, 28 if history else 100)
        self.nav[0].setChecked(not history)

    def sync_shell(self, d):
        self.show_chat()
        self.recent.clear()
        for r in d["threads"][:16]:
            item = QListWidgetItem(r["title"].split("\n")[0], self.recent)
            item.setToolTip(r["project"])
            item.setData(Qt.UserRole, r["sid"])
        self.rec_title.setVisible(bool(self.recent.count()))
        self.task_count.setText(str(len(self.ws.tasks)))
        plan = d["production"]
        self.plan_count.setText(
            f"{plan['done']}/{len(plan['stages'])}" if plan["stages"] else ""
        )
        self.skill_count.setText(str(len(list((ROOT / "skills").glob("*/SKILL.md")))))
        self.drafts.setVisible(bool(self.e.project.edits))
        self.drafts.setText(str(len(self.e.project.edits)))
        self.sub.setText(
            self.project.text().replace("&&", "&") + " · " + self.e.project.version
        )

    def toggle_left(self):
        show = self.side.isHidden()
        self.side.setVisible(show)
        self.showleft.setVisible(not show)
        if show and self.width() < 1120:
            self.rail.hide()
        self.arrange()

    def toggle_rail(self):
        show = self.rail.isHidden()
        if show and self.width() < 1120 and not self.side.isHidden():
            self.toggle_left()
        self.rail.setVisible(show)
        self.arrange()

    def escape_panel(self):
        if self.overlay_index != 1:
            self.goto(1)
        elif not self.rail.isHidden():
            self.toggle_rail()

    def resizeEvent(self, event):
        super().resizeEvent(event)
        if hasattr(self, "overlay_index"):
            self.arrange()

    def arrange(self):
        if self.width() < 1120 and not self.side.isHidden():
            self.rail.hide()
        self.side_btn.setChecked(not self.rail.isHidden())
        available = (
            self.width()
            - (0 if self.side.isHidden() else 246)
            - (0 if self.rail.isHidden() else 314)
        )
        self.studio.setVisible(available >= 585)
        self.skills.setVisible(available >= 530)
        self.use_model.setMaximumWidth(170 if available >= 650 else 140)
        self.project.setMaximumWidth(max(200, available - 175))
        self.shade.setGeometry(self.rect())
        width, height = {0: (836, 538), 3: (968, 568), 8: (700, 595)}.get(
            self.overlay_index, (850, 580)
        )
        width = min(width, self.width() - 48)
        height = min(height, self.height() - 42)
        self.dialog.setGeometry(
            (self.width() - width) // 2, (self.height() - height) // 2, width, height
        )

    def goto(self, i):
        self.overlay_index = i
        if i == 1:
            self.shade.hide()
            self.shell.setEnabled(True)
            self.prompt.setFocus()
            return
        self.title.setText(self.translated(self.page_names[i]))
        self.pages.setCurrentIndex(i)
        self.arrange()
        self.shell.setEnabled(False)
        self.shade.show()
        self.shade.raise_()
        self.dialog.setFocus()

    def translated(self, s):
        return EN.get(s, s) if self.english else s

    def retranslate(self):
        for w in self.findChildren(QWidget):
            if isinstance(w, (QLabel, QAbstractButton)):
                s = w.property("cn") or w.text()
                if s.strip() in EN:
                    w.setProperty("cn", s)
                    text = s.replace(s.strip(), self.translated(s.strip()))
                    w.setText(
                        text.replace("&", "&&")
                        if isinstance(w, QAbstractButton)
                        else text
                    )
                    w.setAccessibleName(w.text().strip())
            if isinstance(w, (QLineEdit, QPlainTextEdit)):
                s = w.property("ph") or w.placeholderText()
                if s in EN:
                    w.setProperty("ph", s)
                    w.setPlaceholderText(self.translated(s))
            if isinstance(w, QTabWidget):
                for i in range(w.count()):
                    k = f"cn{i}"
                    s = w.property(k) or w.tabText(i)
                    w.setProperty(k, s)
                    w.setTabText(i, self.translated(s))
        for i, v in enumerate(self.actions.values()):
            self.op.setItemText(i, self.translated(v))
        self.show_access()
        self.skill_label.setText(self.L("技能", "Skill"))
        self.criteria.setText(
            self.L(
                "阶段名称  |  必查工具  |  验收条件 JSON",
                "Stage  |  Required tools  |  Acceptance JSON",
            )
        )
        self.meter.setToolTip(self.L("用量", "Token usage"))
        self.attach.setToolTip(self.L("添加", "Add"))
        self.resize_prompt()

    def change_locale(self):
        self.english = self.locale.currentData() == "en"
        self.e.store.save("desktop-locale", self.locale.currentData())
        self.retranslate()
        self.use_model.setText(
            self.config.get("model") or self.L("接入模型", "Connect model")
        )
        self.data = dict(self.data, rev=None)
        self.refresh(dict(self.data, rev=self.ws.rev))
        if self.overlay_index != 1:
            self.goto(self.overlay_index)

    def table(self, heading, rows, foot=""):
        def t(s):
            return escape(str(s)).replace("\n", "<br>")

        body = "".join(
            f'<tr><td width="62%">{t(a)}</td><td align="right">{t(b)}</td></tr>'
            for a, b in rows
        )
        return f'<p style="font-size:16px;font-weight:600">{t(heading)}</p><table width="100%" cellspacing="1" cellpadding="8" bgcolor="#eeeeee" style="color:#363636">{body}</table><p style="color:#757575;font-size:12px">{t(foot)}</p>'.replace(
            "<td ", '<td bgcolor="white" '
        )

    def render_report(self):
        r = self.last
        if r is None:
            return
        if self.raw.isChecked():
            self.report.setPlainText(json.dumps(r, indent=2, ensure_ascii=False))
            return
        if isinstance(r, dict) and "routes" in r and r.get("scope") == "static":
            arrows = {2: "↓", 4: "←", 6: "→", 8: "↑"}
            rows = []
            for n, route in enumerate(r["routes"], 1):
                at = route["at"]
                rows.append(
                    (
                        self.L(f"路线 {n}", f"Path {n}"),
                        self.L(f"{route['distance']} 步", f"{route['distance']} steps"),
                    )
                )
                for leg in route["legs"]:
                    moves = "   ".join(
                        f"{arrows.get(k, k)} × {len(list(g))}"
                        for k, g in groupby(leg["moves"])
                    )
                    rows.append(
                        (
                            f"M{leg['mapId']}    {tuple(leg['from'])}   →   {tuple(leg['to'])}",
                            moves,
                        )
                    )
                rows.append(
                    (
                        self.L("交互站位", "Interaction tile"),
                        f"M{at['mapId']}   ({at['x']}, {at['y']})  {arrows.get(at['d'], '')}",
                    )
                )
            self.report.setHtml(
                self.table(
                    self.L("新游戏   ·   静态寻路", "New game   ·   Static paths"),
                    rows,
                    self.L("找不到路线", "No path found") if not rows else "",
                )
            )
        elif self.english:
            self.report.setPlainText(english_report(r))
        else:
            self.report.setPlainText(describe(r) or "无记录")

    def battle_result(self, r):
        if "winRate" not in r:
            self.breport.setPlainText(
                english_report(r) if self.english else describe(r)
            )
            return
        l = self.L
        rows = [
            (l("胜率", "Win rate"), f"{r['winRate']:.1%}"),
            (
                l("95% 威尔逊区间", "95% Wilson interval"),
                "{:.1%} – {:.1%}".format(*r["wilson95"]),
            ),
            (
                l("胜 / 负 / 超时", "Wins / losses / timeouts"),
                f"{r['wins']} / {r['losses']} / {r['timeouts']}",
            ),
            (
                l("回合数   中位数 / P90", "Turns   Median / P90"),
                f"{r['medianTurns']:g} / {r['p90Turns']}",
            ),
            (l("平均剩余生命", "Mean remaining HP"), r["meanRemainingHP"]),
            (l("场均净收入", "Net gold per battle"), r["netGoldPerAttempt"]),
            (
                l("按均值估算所需场次", "Battles to target at mean income"),
                r["attemptsAtMeanIncome"]
                if r["attemptsAtMeanIncome"] is not None
                else "—",
            ),
            (l("伤害公式", "Damage formula"), r["skill"]["expr"]),
        ]
        self.breport.setHtml(
            self.table(
                l("模拟结果", "Results")
                + f"    ·    {r['trials']}   /   "
                + l("种子", "Seed")
                + f" {r['seed']}",
                rows,
                l(
                    r["scope"],
                    "1 vs 1 · 60-turn limit · Shared hit and critical rates · Base equipment and unconditional enemy actions · Excludes elements, plugins and status effects",
                ),
            )
        )


def english_report(value, level=0):
    if isinstance(value, list):
        return "\n\n".join(english_report(v, level + 1) for v in value[:100])
    if not isinstance(value, dict):
        return str(value)
    rows = []
    for k, v in value.items():
        if k in ("trace", "points", "data", "token", "keyId", "timeline") or v in (
            None,
            [],
            {},
            "",
        ):
            continue
        title = (
            re.sub(r"([a-z])([A-Z])", r"\1 \2", str(k)).replace("_", " ").capitalize()
        )
        rows.append(
            "   " * level
            + title
            + ("\n" if isinstance(v, (dict, list)) else "    ")
            + english_report(v, level + 1)
        )
    return "\n".join(rows)
