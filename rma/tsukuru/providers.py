"""Wire formats for the four model API families."""

import json
import uuid
from urllib.parse import quote, urlsplit

from .catalog import resource
from .store import check, dump

ENDPOINTS = resource("resources/providers.json")


def configure(b):
    provider = b["provider"]
    label, url, protocol = ENDPOINTS[provider]
    model = b["model"].strip()
    check(model and len(model) <= 200, "请填写模型 ID。")
    if not url:
        url = b.get("endpoint") or (
            "http://127.0.0.1:11434/v1/chat/completions" if provider == "local" else ""
        )
    url = url.replace("{model}", quote(model, safe=""))
    parts = urlsplit(url)
    local = parts.hostname in ("localhost", "127.0.0.1", "::1")
    check(
        parts.hostname
        and not parts.username
        and not parts.password
        and (parts.scheme == "https" or parts.scheme == "http" and local),
        "仅支持 HTTPS 或本机接口。",
    )
    check(provider != "local" or local, "请选择兼容服务。")
    if protocol == "chat" and url.rstrip("/").endswith("/v1"):
        url = url.rstrip("/") + "/chat/completions"
    return dict(
        url=url, model=model, protocol=protocol, plain=bool(b.get("plain")), local=local
    )


def encode(api, token, messages, tools):
    family = api["protocol"]
    model = api["model"]
    headers = {"Content-Type": "application/json"}
    if token:
        headers["Authorization"] = "Bearer " + token
    if api["plain"]:
        tools = []
    if family == "chat":
        body = dict(model=model, messages=messages, stream=True)
        if tools:
            body["tools"] = [dict(type="function", function=t) for t in tools]
    elif family == "responses":
        items = []
        for m in messages:
            if m["role"] == "tool":
                items.append(
                    dict(
                        type="function_call_output",
                        call_id=m["tool_call_id"],
                        output=m["content"],
                    )
                )
            elif m.get("content"):
                items.append(dict(role=m["role"], content=m["content"]))
            for call in m.get("tool_calls", []):
                items.append(
                    dict(type="function_call", call_id=call["id"], **call["function"])
                )
        body = dict(
            model=model,
            input=items,
            tools=[dict(type="function", **t) for t in tools],
            store=False,
        )
    else:
        ag = family == "anthropic"
        headers.pop("Authorization", None)
        rows = []
        names = {}
        for m in messages[1:]:
            role = (
                ("assistant" if ag else "model") if m["role"] == "assistant" else "user"
            )
            parts = []
            if m["role"] == "tool":
                ref = m["tool_call_id"]
                parts.append(
                    dict(type="tool_result", tool_use_id=ref, content=m["content"])
                    if ag
                    else dict(
                        functionResponse=dict(
                            name=names[ref], response={"result": m["content"]}
                        )
                    )
                )
            elif m.get("content"):
                parts.append(
                    dict(type="text", text=m["content"])
                    if ag
                    else dict(text=m["content"])
                )
            for call in m.get("tool_calls", []):
                f = call["function"]
                names[call["id"]] = f["name"]
                args = json.loads(f["arguments"])
                parts.append(
                    dict(type="tool_use", name=f["name"], input=args, id=call["id"])
                    if ag
                    else dict(
                        functionCall=dict(name=f["name"], args=args),
                        **(
                            {"thoughtSignature": call["signature"]}
                            if call.get("signature")
                            else {}
                        ),
                    )
                )
            k = "content" if ag else "parts"
            if rows and rows[-1]["role"] == role:
                rows[-1][k].extend(parts)
            else:
                rows.append({"role": role, k: parts})
        if ag:
            headers.update({"x-api-key": token, "anthropic-version": "2023-06-01"})
            body = dict(
                model=model,
                system=messages[0]["content"],
                max_tokens=6144,
                messages=rows,
                tools=[
                    dict(
                        name=t["name"],
                        description=t["description"],
                        input_schema=t["parameters"],
                    )
                    for t in tools
                ],
            )
        else:
            headers["x-goog-api-key"] = token
            body = dict(
                systemInstruction=dict(parts=[dict(text=messages[0]["content"])]),
                contents=rows,
            )
            if tools:
                body["tools"] = [dict(functionDeclarations=tools)]
    return dict(headers=headers, payload=body)


def normalize(family, raw):
    text = []
    calls = []

    def add(name, args, ref=None, signature=None):
        row = dict(
            id=ref or uuid.uuid4().hex,
            type="function",
            function=dict(
                name=name, arguments=args if isinstance(args, str) else dump(args)
            ),
        )
        if signature:
            row["signature"] = signature
        calls.append(row)

    if family == "responses":
        check(raw.get("status") == "completed", "模型回复未完成。")
        for row in raw["output"]:
            if row["type"] == "function_call":
                add(row["name"], row["arguments"], row["call_id"])
            if row["type"] == "message":
                text.extend(t["text"] for t in row["content"] if "text" in t)
    elif family == "anthropic":
        check(
            raw.get("stop_reason") in ("end_turn", "tool_use", "stop_sequence"),
            "模型回复未完成。",
        )
        for row in raw["content"]:
            if row["type"] == "text":
                text.append(row["text"])
            if row["type"] == "tool_use":
                add(row["name"], row["input"], row["id"])
    else:
        row = raw["candidates"][0]
        check(row.get("finishReason") == "STOP", "模型回复未完成。")
        for t in row["content"]["parts"]:
            if "text" in t and not t.get("thought"):
                text.append(t["text"])
            if "functionCall" in t:
                call = t["functionCall"]
                add(
                    call["name"],
                    call.get("args", {}),
                    signature=t.get("thoughtSignature"),
                )
    check(text or calls, "没有可用回复。")
    msg = dict(role="assistant", content="\n".join(text))
    if calls:
        msg["tool_calls"] = calls
    return dict(
        usage=raw.get("usage", raw.get("usageMetadata")),
        choices=[dict(message=msg, finish_reason="tool_calls" if calls else "stop")],
    )
