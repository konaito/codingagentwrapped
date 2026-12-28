"""Recount prompts, models and spend without using any code from vendor/ or src/.

Usage: python3 -I scripts/check.py artifacts
"""
import bisect
import collections
import datetime
import glob
import json
import multiprocessing
import os
import re
import subprocess
import sys

HOME = os.path.expanduser("~")
FROM, UNTIL = 1767225600000, 1797897600000
CHANNELS = ("input", "output", "read", "write5m", "write1h")


def millis(stamp):
    return int(datetime.datetime.fromisoformat(stamp.replace("Z", "+00:00")).timestamp() * 1000)


def claude_file(path):
    calls = {}
    with open(path, "rb") as lines:
        for number, line in enumerate(lines):
            if b'"usage"' not in line or b'"assistant"' not in line:
                continue
            try:
                row = json.loads(line)
            except ValueError:
                continue
            message = row.get("message")
            if row.get("type") != "assistant" or not isinstance(message, dict):
                continue
            usage, model = message.get("usage"), message.get("model")
            if not usage or not model or model == "<synthetic>" or "timestamp" not in row:
                continue
            at = millis(row["timestamp"])
            created = usage.get("cache_creation_input_tokens") or 0
            hour = (usage.get("cache_creation") or {}).get("ephemeral_1h_input_tokens") or 0
            counts = (
                usage.get("input_tokens") or 0,
                usage.get("output_tokens") or 0,
                usage.get("cache_read_input_tokens") or 0,
                max(created - hour, 0),
                hour,
            )
            message_id = message.get("id")
            key = f"{message_id}:{row.get('requestId')}" if message_id else f"{path}:{number}"
            fast = usage.get("speed") == "fast"
            held = calls.get(key)
            if held:
                counts = tuple(map(max, held[3], counts))
                at = min(at, held[0])
            calls[key] = (at, model, fast, counts)
            for index, extra in enumerate(usage.get("iterations") or []):
                if extra.get("type") != "advisor_message" or not extra.get("model"):
                    continue
                created = extra.get("cache_creation_input_tokens") or 0
                hour = (extra.get("cache_creation") or {}).get("ephemeral_1h_input_tokens") or 0
                calls[f"{key}:{index}"] = (
                    at,
                    extra["model"],
                    False,
                    (
                        extra.get("input_tokens") or 0,
                        extra.get("output_tokens") or 0,
                        extra.get("cache_read_input_tokens") or 0,
                        max(created - hour, 0),
                        hour,
                    ),
                )
    return calls


def codex_file(path):
    calls = {}
    model = None
    command = ["zstd", "-dcq", path] if path.endswith(".zst") else ["cat", path]
    with subprocess.Popen(command, stdout=subprocess.PIPE) as process:
        previous = None
        for line in process.stdout:
            if b'"turn_context"' not in line and b'"token_count"' not in line:
                continue
            row = json.loads(line)
            payload = row.get("payload") or {}
            if row.get("type") == "turn_context":
                model = payload.get("model") or model
            info = payload.get("info") if payload.get("type") == "token_count" else None
            if not info or not info.get("last_token_usage"):
                continue
            total = json.dumps(info.get("total_token_usage"))
            if total == previous:
                continue
            previous = total
            last = info["last_token_usage"]
            cached = last.get("cached_input_tokens") or 0
            counts = (last["input_tokens"] - cached, last["output_tokens"], cached, 0, 0)
            at = millis(row["timestamp"])
            calls[f"{at}:{model}:{counts}"] = (at, model or "", False, counts)
    return calls


def price(rates, model, counts):
    rate = rates.get(model) or rates.get(re.sub(r"-\d{8}$", "", model))
    if not rate or "input_cost_per_token" not in rate:
        return None
    unit = rate["input_cost_per_token"]
    per = (
        unit,
        rate.get("output_cost_per_token", 0),
        rate.get("cache_read_input_token_cost", unit),
        rate.get("cache_creation_input_token_cost", unit),
        rate.get("cache_creation_input_token_cost_above_1hr", unit * 2),
    )
    return sum(a * b for a, b in zip(per, counts))


def check_usage(name, driver, paths, read, pool, rates, ours):
    merged = {}
    for calls in pool.imap_unordered(read, paths, 8):
        for key, (at, model, fast, counts) in calls.items():
            held = merged.get(key)
            if held:
                counts = tuple(map(max, held[3], counts))
                at = min(at, held[0])
            merged[key] = (at, model, fast, counts)
    totals = collections.defaultdict(lambda: [0, 0.0, 0])
    for at, model, fast, counts in merged.values():
        if not FROM <= at < UNTIL:
            continue
        row = totals[model]
        row[0] += 1
        row[1] += price(rates, model, counts) or 0
        row[2] += fast
    print(f"\n{name}: {len(paths)} files\n{'model':30}{'recount':>11}{'ours':>11}{'recount $':>11}{'ours $':>11}{'gap':>8}  fast")
    for model, (count, usd, fast) in sorted(totals.items(), key=lambda item: -item[1][1]):
        mine = [row for row in ours if row["driver"] == driver and row["model"] == model]
        our_usd, our_count = sum(r["usd"] for r in mine), sum(r["requests"] for r in mine)
        gap = f"{(our_usd / usd - 1) * 100:+.2f}%" if usd else ""
        print(f"{model:30}{count:>11}{our_count:>11}{usd:>11.0f}{our_usd:>11.0f}{gap:>8}  {fast}")
    usd = sum(row[1] for row in totals.values())
    our_usd = sum(row["usd"] for row in ours if row["driver"] == driver)
    gap = f"{(our_usd / usd - 1) * 100:+.2f}%" if usd else "none"
    print(f"total: recount ${usd:.0f}, ours ${our_usd:.0f}, gap {gap}")


def why_not_counted(row, children):
    folder, text = f"{row.get('project') or ''}/", row["display"].strip()
    if re.match(r"(/private)?/(tmp|var/folders)/", folder) or re.match(r"from local via \S+-test\b", text):
        return "test session"
    if re.match(r"(<pasted_content[^>]*>\s*)?from (agent|ccn):", text) or row["sessionId"] in children:
        return "sent by an agent"
    if text.startswith("[Pasted text"):
        return "pasted text (its content is not in the typed history, so this script cannot classify it)"
    return "unexplained"


def check_prompts(out, history):
    typed_history = f"{HOME}/.claude/history.jsonl"
    if not os.path.exists(typed_history):
        print("Claude Code: no history.jsonl, so prompts were not recounted")
        return
    registry = f"{HOME}/.specter/agents.json"
    children = set()
    if os.path.exists(registry):
        with open(registry, encoding="utf-8") as file:
            children = {a.get("sessionId") for a in json.load(file)["agents"].values() if a.get("parent")}
    reasons = collections.Counter()
    ours = collections.defaultdict(list)
    for prompt in history["prompts"]:
        if not prompt.get("untyped"):
            ours[history["threads"][prompt["t"]]].append(prompt["at"])
    for times in ours.values():
        times.sort()
    typed = kept = 0
    months = collections.defaultdict(lambda: [0, 0])
    with open(typed_history, encoding="utf-8") as lines:
        for line in lines:
            row = json.loads(line)
            at, session = row["timestamp"], row.get("sessionId")
            text = row["display"].strip()
            if not session or not FROM <= at < UNTIL or not text or text[0] in "/!":
                continue
            times = ours.get(session, [])
            index = bisect.bisect_left(times, at - 120_000)
            found = index < len(times) and times[index] <= at + 7_200_000
            month = datetime.datetime.fromtimestamp(at / 1000).strftime("%Y-%m")
            months[month][0] += 1
            months[month][1] += found
            typed += 1
            if not found:
                reasons[why_not_counted(row, children)] += 1
            kept += found
    print(f"\nClaude Code typed history (history.jsonl) entries that were counted: {kept} / {typed}")
    for reason, count in reasons.most_common():
        print(f"  not counted, {reason}: {count}")
    for month, (total, found) in sorted(months.items()):
        print(f"  {month} {found:>6} / {total}")


def main():
    out = sys.argv[1]
    with open(f"{out}/history.json", encoding="utf-8") as file:
        history = json.load(file)
    with open(f"{out}/breakdown.json", encoding="utf-8") as file:
        ours = json.load(file)["pricing"]
    with open(f"{out}/cache/rates.json", encoding="utf-8") as file:
        rates = json.load(file)["document"]
    check_prompts(out, history)
    claude = [
        os.path.join(folder, name)
        for folder, _, names in os.walk(f"{HOME}/.claude/projects", followlinks=True)
        for name in names
        if name.endswith(".jsonl")
    ]
    codex = glob.glob(f"{HOME}/.codex/*sessions/**/*.jsonl*", recursive=True)
    with multiprocessing.Pool(8) as pool:
        check_usage("Claude Code", "claudeAgent", claude, claude_file, pool, rates, ours)
        check_usage("Codex", "codex", codex, codex_file, pool, rates, ours)


if __name__ == "__main__":
    main()
