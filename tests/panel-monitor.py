import runpy
import sqlite3
import tempfile
from pathlib import Path

export = runpy.run_path("deploy/monitor/export.py")
monitor = runpy.run_path("deploy/monitor/status.py")
bridge = runpy.run_path("deploy/panel-bridge.py")
db = sqlite3.connect(":memory:")
now = 1800000000
for i in range(10080):
    monitor["record"](db, (now-60*i, 25, 50, 520, 200, 30, 18, 5))
data = export["samples"](db, now)
assert len(data["day"]) == 289 and len(data["week"]) == 169
assert len(data["recent"]) == 3 and data["latest"][0] == now
assert not export["samples"](db, now+700000)["day"]
with tempfile.TemporaryDirectory() as d:
    p = Path(d)
    release, fetch = p/"success", p/"FETCH_HEAD"
    sha = "a"*40
    release.write_text("b"*12+" "+sha)
    fetch.write_text(sha+"\t\tbranch 'main' of https://github.com/nonnoqteh/mewoghaser-kie")
    (p/"mewo-20261219T125000Z.dump.part").write_text("private data")
    assert export["metadata"](release,fetch,p)["backup"] is None
    (p/"mewo-20261219T125000Z.dump").write_text("private data")
    summary = export["metadata"](release,fetch,p)
    assert summary["backup"] and summary["main"] == summary["version"] == sha
    assert "private data" not in str(summary)
for method,route in [("PUT","monitor"),("GET","monitor?path=other"),("GET","../monitor")]:
    try:
        bridge["target"](method,route)
    except ValueError:
        continue
    raise AssertionError(route)
print("Panel history, backup and route tests passed")
assert bridge["target"]("GET", "support?cursor=test") == "support?cursor=test&limit=10"
route = "support/550e8400-e29b-41d4-a716-446655440000"
assert bridge["target"]("PUT", route) == route
for method, route in [("GET","support/other"),("PUT","support"),("POST","support")]:
    try:
        bridge["target"](method, route)
    except ValueError:
        continue
    raise AssertionError(route)
