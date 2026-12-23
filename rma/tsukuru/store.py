"""The v1 account envelope, local sessions and durable writes."""

from __future__ import annotations

import base64
import ctypes
import hashlib
import json
import os
import re
import secrets
import sys
import time
import unicodedata
from pathlib import Path
from uuid import uuid4

from cryptography.exceptions import InvalidTag
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

ROOT = Path(getattr(sys, "_MEIPASS", Path(__file__).resolve().parents[1]))
WEEK = 7 * 86400000


def now():
    return time.time_ns() // 1000000


def dump(v):
    return json.dumps(v, ensure_ascii=False, allow_nan=False, separators=(",", ":"))


def sha(b):
    return hashlib.sha256(b if isinstance(b, bytes) else b.encode()).hexdigest()


def base():
    return Path(os.getenv("LOCALAPPDATA") or Path.home()) / "Tsukuru"


def check(ok, reason):
    if not ok:
        raise ValueError(reason)


def atomic(file, data, create=False):
    file.parent.mkdir(parents=True, exist_ok=True)
    tmp = file.with_name("." + uuid4().hex + ".tmp")
    try:
        with os.fdopen(
            os.open(
                tmp,
                os.O_WRONLY | os.O_CREAT | os.O_EXCL | getattr(os, "O_BINARY", 0),
                0o600,
            ),
            "wb",
        ) as f:
            f.write(data)
            f.flush()
            os.fsync(f.fileno())
        if create:
            os.link(tmp, file)
        else:
            os.replace(tmp, file)
    finally:
        tmp.unlink(missing_ok=True)


def child(root, rel):
    root = Path(root).resolve()
    check(
        isinstance(rel, str)
        and bool(rel)
        and ":" not in rel
        and not Path(rel).is_absolute()
        and ".." not in Path(rel).parts,
        "无效的相对路径。",
    )
    path = root / rel
    check(
        path.resolve() == path
        and path != root
        and path.is_relative_to(root)
        and not path.is_symlink(),
        "路径包含链接或越界。",
    )
    return path


def enc(key, tag, data):
    nonce = os.urandom(12)
    c = AESGCM(key).encrypt(nonce, data, tag.encode())
    return b"TSK1" + nonce + c[-16:] + c[:-16]


def dec(key, tag, data):
    check(data[:4] == b"TSK1" and len(data) >= 32, "账户数据格式错误。")
    try:
        return AESGCM(key).decrypt(data[4:16], data[32:] + data[16:32], tag.encode())
    except InvalidTag:
        raise ValueError("无法解锁账户数据。") from None


def b64(data):
    return base64.b64encode(data).decode()


def un64(text):
    return base64.b64decode(text, validate=True)


def derive(password, salt):
    check(isinstance(password, str) and 0 < len(password) <= 512, "请输入密码。")
    return hashlib.scrypt(
        password.encode(),
        salt=salt,
        n=131072,
        r=8,
        p=1,
        dklen=32,
        maxmem=192 * 1024 * 1024,
    )


def envelope(uid, password, key):
    check(15 <= len(password) <= 512 and password.strip(), "密码需 15–512 个字符。")
    salt = os.urandom(16)
    recovery = os.urandom(32)
    return dict(
        version=1,
        salt=b64(salt),
        password=b64(enc(derive(password, salt), "password/" + uid, key)),
        recovery=b64(enc(recovery, "recovery/" + uid, key)),
    ), "-".join(re.findall(".{8}", recovery.hex()))


class Blob(ctypes.Structure):
    _fields_ = [("cbData", ctypes.c_uint32), ("pbData", ctypes.c_void_p)]


def protect(data, unlock=False):
    check(os.name == "nt", "记住登录仅适用于 Windows。")

    def blob(buf):
        return Blob(len(buf), ctypes.cast(ctypes.c_char_p(buf), ctypes.c_void_p))

    output = Blob()
    fn = (
        ctypes.windll.crypt32.CryptUnprotectData
        if unlock
        else ctypes.windll.crypt32.CryptProtectData
    )
    if not fn(
        ctypes.byref(blob(data)),
        None,
        ctypes.byref(blob(b"Tsukuru/local/v1")),
        None,
        None,
        1,
        ctypes.byref(output),
    ):
        raise ValueError("Windows 无法保护登录凭据。")
    try:
        return ctypes.string_at(output.pbData, output.cbData)
    finally:
        ctypes.windll.kernel32.LocalFree(ctypes.c_void_p(output.pbData))


class Store:
    def __init__(self, name):
        self.name = unicodedata.normalize("NFKC", name.strip())
        check(
            re.fullmatch(r"[\w-]{1,40}", self.name),
            "账户 ID 限 1–40 个字母、数字、汉字、下划线或短横线。",
        )
        self.uid = sha(self.name.lower())
        self.root = child(base(), "accounts/" + self.uid)
        self.file = self.root / "account.json"
        self.work = self.root / "work"
        self.key = None
        self.revision = ""

    def create(self, pw):
        key = os.urandom(32)
        meta, recovery = envelope(self.uid, pw, key)
        check(not self.root.exists(), "此 ID 已存在。")
        self.root.mkdir(parents=True, mode=0o700)
        self.key = key
        self.save("profile", dict(id=self.name))
        atomic(self.file, dump(meta).encode(), True)
        self.revision = sha(dump(meta))
        return recovery

    def unlock(self, pw=None, ticket=None):
        meta = json.loads(self.file.read_bytes())
        self.revision = sha(dump(meta))
        if ticket:
            check(ticket["revision"] == self.revision, "请重新登录。")
            self.key = un64(ticket["key"])
        else:
            self.key = dec(
                derive(pw, un64(meta["salt"])),
                "password/" + self.uid,
                un64(meta["password"]),
            )
        check(self.get("profile", {}).get("id"), "账户数据不完整。")

    def reset(self, code, pw):
        raw = self.file.read_bytes()
        key = dec(
            bytes.fromhex(code.replace("-", "")),
            "recovery/" + self.uid,
            un64(json.loads(raw)["recovery"]),
        )
        meta, recovery = envelope(self.uid, pw, key)
        check(raw == self.file.read_bytes(), "账户已变化。")
        atomic(self.file, dump(meta).encode())
        (base() / "remember.bin").unlink(missing_ok=True)
        return recovery

    def keypath(self, key):
        check(re.fullmatch(r"[A-Za-z0-9_-]+", key), "无效的记录名。")
        return "work/" + key + ".json"

    def write(self, rel, data):
        check(self.key, "账户已锁定。")
        atomic(child(self.root, rel), enc(self.key, self.uid + "/" + rel, data))

    def read(self, rel):
        check(self.key, "账户已锁定。")
        return dec(self.key, self.uid + "/" + rel, child(self.root, rel).read_bytes())

    def get(self, key, fallback=None):
        rel = self.keypath(key)
        if not child(self.root, rel).exists():
            return fallback
        return json.loads(self.read(rel))

    def save(self, key, value):
        self.write(self.keypath(key), dump(value).encode())

    def remove(self, key):
        child(self.root, self.keypath(key)).unlink(missing_ok=True)


class Gate:
    def __init__(self):
        self.store = None
        self.token = ""
        self.failures = 0
        self.next = 0
        self.ticket = base() / "remember.bin"

    def lock(self):
        if self.store:
            self.store.key = None
        self.token = ""
        self.store = None

    def ping(self, session, active=False, busy=False):
        if self.store:
            try:
                valid = (
                    self.issued <= now() < self.until
                    and (busy or self.remember or now() - self.last < 900000)
                    and self.store.revision
                    == sha(dump(json.loads(self.store.file.read_bytes())))
                )
            except (ValueError, OSError):
                valid = False
            if not valid:
                self.lock()
        check(
            self.store and secrets.compare_digest(self.token, session or ""),
            "账户已锁定。",
        )
        if active:
            self.last = now()
        return dict(until=self.until, remember=self.remember)

    def auth(self, route, b, session):
        if route == "/auth/status":
            try:
                self.ping(session)
                active = True
            except ValueError:
                active = False
            return dict(
                registered=any((base() / "accounts").glob("*/account.json")),
                remembered=self.ticket.is_file(),
                active=active,
            )
        if route == "/auth/lock":
            self.ping(session)
            self.lock()
            self.ticket.unlink(missing_ok=True)
            return dict(locked=True)
        check(now() >= self.next, "尝试过于频繁，请稍后再试。")
        issued = now()
        remember = False
        result = {}
        if route == "/auth/remember":
            check(not self.store and self.ticket.is_file(), "请登录。")
            try:
                t = json.loads(protect(self.ticket.read_bytes(), True))
                issued = t["issued"]
                check(issued <= now() < issued + WEEK, "登录已过期。")
                store = Store(t["id"])
                store.unlock(ticket=t)
                remember = True
            except (ValueError, KeyError, OSError, TypeError):
                self.ticket.unlink(missing_ok=True)
                raise ValueError("请重新登录。") from None
        else:
            check(route in ("/auth/create", "/auth/login"), "未知操作。")
            store = Store(b.get("id", ""))
            pw = b.get("password", "")
            if route.endswith("create"):
                result["recovery"] = store.create(pw)
            else:
                try:
                    store.unlock(pw)
                except (OSError, ValueError, KeyError):
                    self.failures += 1
                    if self.failures >= 4:
                        self.next = now() + min(
                            60000, 1000 * 2 ** min(6, self.failures - 4)
                        )
                    raise ValueError("账户 ID 或密码错误。") from None
            self.ticket.unlink(missing_ok=True)
            if b.get("remember") and os.name == "nt":
                payload = dump(
                    dict(
                        id=store.name,
                        key=b64(store.key),
                        issued=issued,
                        revision=store.revision,
                    )
                ).encode()
                try:
                    atomic(self.ticket, protect(payload))
                    remember = True
                except (ValueError, OSError):
                    pass
        self.lock()
        self.store = store
        self.failures = 0
        self.token = secrets.token_urlsafe(32)
        self.remember = remember
        self.issued = self.last = issued
        self.until = issued + WEEK
        return dict(session=self.token, **self.ping(self.token), **result)
