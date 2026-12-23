"""Reset a local account using the saved recovery code."""

import sys
from getpass import getpass
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from tsukuru.store import Store, check

if __name__ == "__main__":
    try:
        store = Store(input("账户 ID   "))
        code = getpass("恢复码   ")
        password = getpass("新密码   ")
        check(password == getpass("确认密码   "), "密码不一致。")
        print("请单独保存新的恢复码\n" + store.reset(code, password))
    except (OSError, ValueError):
        sys.exit("重置失败，请核对账户、恢复码及两次输入的密码。")
