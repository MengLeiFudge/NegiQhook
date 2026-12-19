"""Record account/transport evidence without saving message bodies or tokens."""
from __future__ import annotations

import argparse
import json
import os
from pathlib import Path
import re
import time
from datetime import datetime, timedelta, timezone

try:
    import psutil
except ImportError:
    psutil = None

ROOT = Path(__file__).resolve().parents[1]
TZ = timezone(timedelta(hours=8))


def stamp():
    return datetime.now(TZ).isoformat(timespec="seconds")


def read_json(path):
    try:
        value = json.loads(path.read_text(encoding="utf-8-sig"))
        return value if isinstance(value, dict) else {}
    except (OSError, ValueError):
        return {}


def snapshot(profile):
    file = profile / "endpoint.health.json"
    health = read_json(file)
    try:
        age = time.time() - file.stat().st_mtime
    except OSError:
        # A normal endpoint shutdown can remove the file between read and stat.
        age = None
    bridge = health.get("bridge", {})
    beat = bridge.get("heartbeat") or {}
    fresh = age is not None and 0 <= age < 20
    heartbeat_at = bridge.get("lastHeartbeatAt")
    heartbeat_age = time.time() - heartbeat_at / 1000 if heartbeat_at else None
    heartbeat_fresh = heartbeat_age is not None and 0 <= heartbeat_age < 45
    result = {
        "at": stamp(), "healthAgeSeconds": round(age, 1) if age is not None else None,
        "accountOnline": bool(fresh and heartbeat_fresh and health.get("ok") and not health.get("offline")),
        "heartbeatAgeSeconds": round(heartbeat_age, 1) if heartbeat_age is not None else None,
        "bridgeConnected": bool(fresh and bridge.get("connected")),
        "reverseConnections": health.get("clients", {}).get("onebot", 0) if fresh else 0,
        "writesBlocked": health.get("compat", {}).get("writesBlocked"),
        "qqVersion": bridge.get("qqVersion"), "endpointPid": health.get("pid"),
        "receivedEvents": bridge.get("counters", {}).get("events", 0),
        "kernelSends": beat.get("counters", {}).get("send", 0),
        "kernelActionErrors": beat.get("counters", {}).get("actionError", 0),
        "offlineFlag": bool(health.get("offline")),
    }
    if psutil:
        processes = []
        expected = os.path.normcase(str(ROOT / "qqclient" / "QQ.exe"))
        launcher_pid = read_json(profile / "launcher.lock").get("pid")
        for process in psutil.process_iter(["pid", "exe", "memory_info"]):
            try:
                data = process.info
                if os.path.normcase(data["exe"] or "") == expected or data["pid"] in (launcher_pid, health.get("pid")):
                    if data.get("memory_info"):
                        processes.append(data)
            except (psutil.Error, OSError):
                continue
        result["projectProcesses"] = len(processes)
        result["workingSetMiB"] = round(sum(p["memory_info"].rss for p in processes) / 1048576, 1)
        result["privateBytesMiB"] = round(sum(getattr(p["memory_info"], "private", 0) for p in processes) / 1048576, 1)
    return result


class ErrorCounts:
    patterns = {
        "versionRefusals": re.compile(r'refusing write action'),
        "mediaKeyFailures": re.compile(r'incoming image URL could not be completed'),
        "sendFailures": re.compile(r'onebot send_\w+ -> failed|send queue failed'),
        "botZeroEvents": re.compile(r'Bot 0 connected|OneBot V11 0 \|'),
        "urlProtocolFailures": re.compile(r"Request URL is missing an 'http://' or 'https://' protocol")
    }

    def __init__(self, paths):
        self.offsets = {path: path.stat().st_size if path.exists() else 0 for path in paths}
        self.counts = {name: 0 for name in self.patterns}

    def poll(self):
        for path, offset in list(self.offsets.items()):
            try:
                size = path.stat().st_size
                if size < offset:
                    offset = 0
                with path.open('rb') as stream:
                    stream.seek(offset)
                    chunk = stream.read(1024 * 1024)
                    self.offsets[path] = stream.tell()
                text = chunk.decode('utf-8', errors='replace')
                for name, pattern in self.patterns.items():
                    self.counts[name] += len(pattern.findall(text))
            except OSError:
                pass
        return dict(self.counts)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--hours", type=float, default=8)
    parser.add_argument("--interval", type=float, default=30)
    parser.add_argument("--out", type=Path, default=ROOT / "build" / "session-observation-20261130")
    parser.add_argument("--bot-log", type=Path)
    args = parser.parse_args()
    if args.hours <= 0 or args.interval <= 0:
        parser.error("--hours and --interval must be positive")
    args.out.mkdir(parents=True, exist_ok=True)
    profile = ROOT / "qqclient" / "headless"
    errors = ErrorCounts([profile / 'endpoint.log'] + ([args.bot_log] if args.bot_log else []))
    summary = {"startedAt": stamp(), "status": "recording", "samples": 0,
               "onlineSamples": 0, "onlineWithoutReverseWsSamples": 0,
               "observedOnlineSeconds": 0, "longestContinuousOnlineSeconds": 0,
               "note": "Only fresh account reports and heartbeats count. Waiting for login and observation gaps do not count. No messages are sent by this recorder."}
    (args.out / "recorder.pid").write_text(str(os.getpid()), encoding="ascii")
    deadline = time.monotonic() + args.hours * 3600
    previous = time.monotonic()
    continuous = 0
    last_online = False
    try:
        with (args.out / "samples.jsonl").open("a", encoding="utf-8", buffering=1) as log:
            while time.monotonic() < deadline:
                sample = snapshot(profile)
                sample["errorCountersSinceRecorderStart"] = errors.poll()
                now = time.monotonic()
                elapsed = now - previous
                previous = now
                summary["samples"] += 1
                if sample["accountOnline"]:
                    summary["onlineSamples"] += 1
                    if last_online and elapsed <= args.interval * 2:
                        continuous += elapsed
                        summary["observedOnlineSeconds"] += elapsed
                    else:
                        continuous = 0
                    if not sample["reverseConnections"]:
                        summary["onlineWithoutReverseWsSamples"] += 1
                else:
                    continuous = 0
                last_online = sample["accountOnline"]
                summary["longestContinuousOnlineSeconds"] = max(summary["longestContinuousOnlineSeconds"], continuous)
                summary["latest"] = sample
                summary["updatedAt"] = stamp()
                log.write(json.dumps(sample, ensure_ascii=False) + "\n")
                tmp = args.out / "summary.tmp"
                tmp.write_text(json.dumps(summary, ensure_ascii=False, indent=2), encoding="utf-8")
                tmp.replace(args.out / "summary.json")
                time.sleep(min(args.interval, max(0, deadline - time.monotonic())))
    finally:
        summary["status"] = "finished"
        summary["finishedAt"] = stamp()
        (args.out / "summary.json").write_text(json.dumps(summary, ensure_ascii=False, indent=2), encoding="utf-8")
        (args.out / "recorder.pid").unlink(missing_ok=True)


if __name__ == "__main__":
    main()
