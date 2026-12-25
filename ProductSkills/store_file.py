"""
Reads and writes Product Agent's store.json for the inject scripts.

The app can be open while a script runs, so:
  - the file is replaced in one step, and nobody ever reads half of it
  - a file that was saved after the script read it is never written over
"""

import json
import os
import sys
import time
import uuid
from pathlib import Path

# A console that can't show a character must not stop a script halfway
for stream in (sys.stdout, sys.stderr):
    if hasattr(stream, "reconfigure"):
        stream.reconfigure(errors="replace")

_read_at: dict[Path, int] = {}


def read_store(path: Path) -> dict:
    # The time comes first: a save in between then counts as a change
    _read_at[path] = path.stat().st_mtime_ns
    with open(path, "r", encoding="utf-8") as f:
        return json.load(f)


def write_store(path: Path, store: dict) -> None:
    tmp = path.with_name(f"{path.name}.{uuid.uuid4()}.tmp")
    try:
        with open(tmp, "w", encoding="utf-8") as f:
            json.dump(store, f, indent=2, ensure_ascii=False)
        for wait in (0.02, 0.05, 0.1, 0.2, 0.4, 0.8, None):
            if path.stat().st_mtime_ns != _read_at.get(path):
                print("Error: the app saved store.json while this script was running. Nothing was written, so run it again.")
                sys.exit(1)
            try:
                os.replace(tmp, path)
                return
            except PermissionError:
                # Windows can't replace a file that something else is reading
                if wait is None:
                    raise
                time.sleep(wait)
    finally:
        tmp.unlink(missing_ok=True)
