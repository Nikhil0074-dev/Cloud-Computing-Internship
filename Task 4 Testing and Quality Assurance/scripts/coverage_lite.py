"""Line coverage of app/ using only the standard library (Python 3.12+).

Usage: python scripts/coverage_lite.py [pytest arguments]
Line coverage only; branch coverage is not measured.
"""
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent
APP = str(ROOT / "app")
sys.path.insert(0, str(ROOT))
hits = {}


def on_line(code, line):
    if code.co_filename.startswith(APP):
        hits.setdefault(code.co_filename, set()).add(line)
    return sys.monitoring.DISABLE


def executable(code):
    lines = {n for _, _, n in code.co_lines() if n}
    for const in code.co_consts:
        if hasattr(const, "co_lines"):
            lines |= executable(const)
    return lines


mon = sys.monitoring
mon.use_tool_id(mon.COVERAGE_ID, "coverage_lite")
mon.register_callback(mon.COVERAGE_ID, mon.events.LINE, on_line)
mon.set_events(mon.COVERAGE_ID, mon.events.LINE)
status = pytest.main(sys.argv[1:] or ["-q", "-p", "no:cacheprovider"])
mon.set_events(mon.COVERAGE_ID, 0)

total = covered = 0
print(f"\n{'File':20}{'Lines':>7}{'Run':>6}{'Cover':>8}")
for path in sorted(Path(APP).glob("*.py")):
    lines = executable(compile(path.read_text(), str(path), "exec"))
    run = lines & hits.get(str(path), set())
    total, covered = total + len(lines), covered + len(run)
    print(f"{path.name:20}{len(lines):7}{len(run):6}{len(run) / len(lines):8.1%}  "
          f"missed: {sorted(lines - run)}")
print(f"{'TOTAL':20}{total:7}{covered:6}{covered / total:8.1%}")
sys.exit(status)
