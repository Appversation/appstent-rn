"""Check a fixture app's RN2 event log after the late reply has arrived."""

from __future__ import annotations

import argparse
import re
import struct
import subprocess
from pathlib import Path


def main(path: Path, capture_dir: Path | None, platform: str | None, media: bool = False,
         controls: bool = False, offline: bool = False) -> None:
    lines = path.read_text().splitlines()

    def positions(message: str) -> list[int]:
        return [index for index, line in enumerate(lines) if message in line]

    def once(message: str) -> int:
        matches = positions(message)
        if len(matches) != 1:
            raise SystemExit(f"Expected one occurrence of {message!r}, found {len(matches)}")
        return matches[0]

    if any("FAIL " in line for line in lines):
        raise SystemExit("The native fixture reported a failure")
    layout = once("layoutReady right:r1 attached=false")
    attach = once("attached right")
    frames = positions("frameReady right:r1 attached=true")
    if len(frames) != (2 if capture_dir else 1):
        raise SystemExit(f"Unexpected number of attached frames for right:r1: {len(frames)}")
    frame = frames[0]
    accepted = once("revisionAccepted left:r2 attached=true")
    left = once("frameReady left:r2 attached=true")
    stale = once("late reply left:r1")
    done = once("PASS native snapshots and revision sequence" if capture_dir else
                "PASS native attachment and revision sequence")
    if not layout < attach < frame < accepted < left < stale < done:
        raise SystemExit("The native frame or revision events arrived out of order")
    if offline:
        runtime = positions("runtimeReady")
        if not runtime or once("offline path unsatisfied") >= runtime[0]:
            raise SystemExit("Expected an unsatisfied network path before React Native startup")
        print("PASS: the default network path was unsatisfied before React Native started")
    for request in ("request left r1 shared", "request left r2 shared", "request right r1 shared"):
        once(request)
    if any("frameReady" in line and "attached=false" in line for line in lines):
        raise SystemExit("A detached surface reported frame readiness")
    print("PASS: independent surface requests, late reply, and attachment-gated frame events")
    if controls:
        invalidated = once("invalidation requested left:r2")
        replay = once("motionReplayed left:r2 attached=true")
        if len(positions("motionReplayed")) != 1 or not left < min(invalidated, replay) <= max(invalidated, replay) < done:
            raise SystemExit("Native controls did not stay with the live, attached left revision")
        if not max(invalidated, replay) < once("PASS native revision controls") < done:
            raise SystemExit("Native controls were not acknowledged before the fixture completed")
        print("PASS: native invalidation and motion replay stayed with left:r2")
    if capture_dir is None:
        return

    expected_order = [
        layout, once("capture rejected initial-detached"), attach, once("capture rejected initial-before-frame"),
        frame, once("capture accepted left-before-update"), once("capture rejected superseded-left"),
        once("capture rejected left-before-frame"),
    ]
    sibling_capture = once("capture accepted right-during-update")
    if media:
        if not expected_order[-1] < sibling_capture < stale:
            raise SystemExit("The sibling capture did not complete during the live update")
    else:
        expected_order.append(sibling_capture)
    expected_order.extend([
        left, stale, once("capture rejected left-after-late-reply"), once("capture rejected wrong-surface-revision"),
        once("capture saved left-r2.png"), once("capture saved right-r1.png"),
        once("capture rejected detached-after-frame"), once("capture rejected reattached-before-frame"),
        frames[1], once("capture accepted reattached-right"), done,
    ])
    if expected_order != sorted(set(expected_order)):
        raise SystemExit("Capture checks ran outside the expected revision and attachment transitions")

    names = ["left-r2.png", "right-r1.png"]
    if media:
        names.extend(["left-r1-before-update.png", "right-r1-during-update.png"])
        unavailable = once("capture rejected media-frame-unavailable")
        if not frame < unavailable < once("capture accepted left-before-update"):
            raise SystemExit("The missing media check did not run on a ready, attached revision")
        if platform == "android":
            superseded = once("capture rejected superseded-in-flight")
            detached = once("capture rejected detached-in-flight")
            if not once("capture rejected superseded-left") < superseded < stale:
                raise SystemExit("The stale PixelCopy request did not finish during the revision update")
            if not once("capture rejected detached-after-frame") < detached < done:
                raise SystemExit("The stale PixelCopy request did not finish after detachment")
    for name in names:
        logged = lines[once(f"capture saved {name}")]
        dimensions = re.search(r"(\d+)x(\d+)$", logged)
        with (capture_dir / f"{platform}-{name}").open("rb") as image:
            header = image.read(24)
        if not header.startswith(b"\x89PNG\r\n\x1a\n\x00\x00\x00\x0dIHDR") or len(header) != 24:
            raise SystemExit(f"Invalid capture PNG: {name}")
        if not dimensions or struct.unpack(">II", header[16:24]) != tuple(map(int, dimensions.groups())):
            raise SystemExit(f"PNG dimensions disagree with the native log: {name}")
    print("PASS: current-revision captures, rejection during transitions, and saved PNG dimensions", flush=True)
    if media:
        subprocess.run(["xcrun", "swift", str(Path(__file__).parent / "ios/VerifyMedia.swift"),
                        str(capture_dir), platform], check=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("log", type=Path)
    parser.add_argument("--capture-dir", type=Path)
    parser.add_argument("--platform", choices=("ios", "android"))
    parser.add_argument("--media", action="store_true", help="Check media PNGs and in-flight invalidation on macOS")
    parser.add_argument("--controls", action="store_true", help="Check native revision-local control events")
    parser.add_argument("--offline", action="store_true", help="Require the iOS fixture's offline launch check")
    args = parser.parse_args()
    if bool(args.capture_dir) != bool(args.platform):
        parser.error("--capture-dir and --platform must be used together")
    if args.media and not args.capture_dir:
        parser.error("--media requires --capture-dir and --platform")
    if args.controls and not args.capture_dir:
        parser.error("--controls requires --capture-dir and --platform")
    main(args.log, args.capture_dir, args.platform, args.media, args.controls, args.offline)
