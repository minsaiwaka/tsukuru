"""Optional, account-local vector cache and reciprocal rank fusion for notes."""

import math
from urllib.parse import urlsplit

import aiohttp

from .memory import hybrid_notes
from .store import check, dump, sha


async def query(store, book, q):
    config = store.get("embedding", {})
    url = config["endpoint"]
    model = config["model"]
    parts = urlsplit(url)
    check(
        model
        and parts.hostname
        and not parts.username
        and not parts.password
        and (
            parts.scheme == "https"
            or parts.scheme == "http"
            and parts.hostname in ("localhost", "127.0.0.1", "::1")
        ),
        "请核对向量服务地址。",
    )
    key = "vector-" + sha(dump([book.key, url, model]))
    cache = store.get(key, {})
    chunks = []
    for name, record in book.data["notes"].items():
        body = record["text"]
        for idx in range(0, len(body), 750):
            excerpt = body[idx : idx + 900]
            chunks.append(
                dict(
                    name=name,
                    text=excerpt,
                    line=1 + body.count("\n", 0, idx),
                    id=sha(excerpt),
                )
            )
    check(len(chunks) <= 2048, "向量索引超过 2048 个片段。")
    headers = {}
    if config.get("key"):
        headers["Authorization"] = "Bearer " + config["key"]
    pending = {r["id"]: r["text"] for r in chunks if r["id"] not in cache}
    pending["query"] = q
    try:
        async with aiohttp.ClientSession(
            timeout=aiohttp.ClientTimeout(total=35)
        ) as http:
            for i in range(0, len(pending), 32):
                keys = list(pending)[i : i + 32]
                async with http.post(
                    url,
                    headers=headers,
                    json=dict(model=model, input=[pending[k] for k in keys]),
                    allow_redirects=False,
                ) as response:
                    response.raise_for_status()
                    data = (await response.json())["data"]
                    check(
                        sorted(v["index"] for v in data) == list(range(len(keys))),
                        "向量数量不符。",
                    )
                    for item in data:
                        row = item["embedding"]
                        norm = math.hypot(*row)
                        check(0 < norm < math.inf and len(row) <= 8192, "无效向量。")
                        cache[keys[item["index"]]] = [v / norm for v in row]
    except (aiohttp.ClientError, TimeoutError) as e:
        raise ValueError("向量检索服务不可用。") from e
    vector = cache.pop("query")
    for r in chunks:
        values = cache[r["id"]]
        check(len(values) == len(vector), "向量维度不符。")
        r["score"] = sum(x * y for x, y in zip(vector, values))
    store.save(key, {r["id"]: cache[r["id"]] for r in chunks})
    return dict(matches=hybrid_notes(dict(chunks=chunks), dict(query=q)))
