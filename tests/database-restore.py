"""Exercise a populated pre-upgrade database, a SQL backup and a fresh restoration locally."""
from pathlib import Path
from statistics import median
from time import perf_counter
import sqlite3

migrations = sorted(Path("server/account-approvals/drizzle").glob("*.sql"))
upgrade = next(p for p in migrations if p.name == "0004_lookup_indexes.sql")
db = sqlite3.connect(":memory:")
for migration in migrations:
    if migration >= upgrade:
        break
    db.executescript(migration.read_text(encoding="utf8"))
db.executemany("INSERT INTO approval_nonces VALUES (?,?)", ((str(i), i) for i in range(30000)))
db.execute("INSERT INTO approval_limits VALUES ('existing-counter', 12)")
dump = "\n".join(db.iterdump())

def query_sample(conn):
    query = "SELECT key FROM approval_nonces WHERE expires_at < 8"
    plan = conn.execute("EXPLAIN QUERY PLAN " + query).fetchone()[-1]
    samples = []
    for _ in range(51):
        start = perf_counter()
        assert len(conn.execute(query).fetchall()) == 8
        samples.append((perf_counter() - start) * 1000)
    return plan, median(samples)

def check_data(conn):
    assert conn.execute("PRAGMA integrity_check").fetchone()[0] == "ok"
    assert not conn.execute("PRAGMA foreign_key_check").fetchall()
    assert conn.execute("SELECT count(*),sum(expires_at) FROM approval_nonces").fetchone() == (30000, 449985000)
    assert conn.execute("SELECT count FROM approval_limits WHERE key='existing-counter'").fetchone()[0] == 12

before, old_ms = query_sample(db)
restored = sqlite3.connect(":memory:")
restored.executescript(dump)
check_data(restored)
for conn in (db, restored):
    conn.executescript(upgrade.read_text(encoding="utf8"))
    check_data(conn)
after, new_ms = query_sample(restored)
assert "SCAN" in before and "approval_nonces_expiry" in after
print(f"PASS SQL restore, integrity, row preservation. Median expiry lookup {old_ms:.4f} -> {new_ms:.4f} ms.")
