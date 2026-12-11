from datetime import datetime, timezone
from pathlib import Path
import runpy

api = runpy.run_path(Path("scripts/sync-official-notices.py"))
now = datetime(2026, 12, 11, 18, tzinfo=timezone.utc)
mash = """
<div class="ItemsFilter-item item-1"><a href="https://mash.rks-gov.net/news/bursa/">
<img data-lazy-src="https://mash.rks-gov.net/wp-content/uploads/2026/12/bursa.jpg">
<div class="news-title">Bursa për studentë</div><span class="news-date">10/12/2026</span></a></div>
<div class="ItemsFilter-item item-2"><a href="https://mash.rks-gov.net/news/prokurim/">
<div class="news-title">Kërkesë për prokurim</div><span class="news-date">10/12/2026</span></a></div>
"""
qs = """
<rss><channel><item><title>NJOFTIM</title><link>https://qs.rks-gov.net/2026/12/11/njoftim/</link>
<pubDate>Fri, 11 Dec 2026 10:00:00 +0000</pubDate><category>Njoftime</category>
<description>Aplikim për lirim nga pagesa</description></item></channel></rss>
"""
post = {
    "_id": "012345678901234567890123", "name": "Trajnim prove", "isActive": True,
    "createdAt": "2026-12-11T08:00:00Z", "deadline": "2026-12-17T08:00:00Z",
    "business": {"businessName": "Organizata Test", "email": "private@example.test", "passwordResetToken": "fixture"},
}
kgu = {"success": True, "data": {"trainings": {"docs": [post]}}}
mash_list = list(api["mash_entries"](mash))
assert len(mash_list) == 1 and mash_list[0]["image"].endswith("bursa.jpg")
assert list(api["qs_entries"](qs))[0]["title"] == "Aplikimi për lirim nga pagesa e konviktit"
training = list(api["kgu_entries"](kgu, "kgu-training"))
assert training[0]["url"].endswith("/trainings/" + post["_id"])
assert set(training[0]) == {"id", "title", "url", "published", "category", "summary", "deadline"}
assert api["current"](training + training, now) == training
assert api["current"](training, datetime(2026, 12, 18, tzinfo=timezone.utc)) == []
print("PASS MAShTI, QS, K-GenU public field selection, deduplication and expiration")
