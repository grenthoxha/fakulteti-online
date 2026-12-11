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
<rss xmlns:content="http://purl.org/rss/1.0/modules/content/"><channel><item><title>NJOFTIM</title><link>https://qs.rks-gov.net/2026/12/11/njoftim/</link>
<pubDate>Fri, 11 Dec 2026 10:00:00 +0000</pubDate><category>Njoftime</category>
<description>Aplikim për lirim nga pagesa</description>
<content:encoded><![CDATA[<p>Aplikimi për lirim nga pagesa për vitin akademik 2026/2027 do të fillojë më <strong>14.12.2026</strong> dhe do të përfundojë më <strong>16.12.2026</strong>.</p><p>Lista e aplikuesve nuk publikohet në feed.</p>]]></content:encoded>
</item></channel></rss>
"""
post = {
    "_id": "012345678901234567890123", "name": "Trajnim prove", "isActive": True,
    "createdAt": "2026-12-11T08:00:00Z", "deadline": "2026-12-17T08:00:00Z",
    "business": {"businessName": "Organizata Test", "email": "private@example.test", "passwordResetToken": "fixture"},
}
kgu = {"success": True, "data": {"trainings": {"docs": [post]}}}
mash_list = list(api["mash_entries"](mash))
assert len(mash_list) == 1 and mash_list[0]["image"].endswith("bursa.jpg")
qs_notice = list(api["qs_entries"](qs))[0]
assert qs_notice["title"] == "Aplikimi për lirim nga pagesa e konviktit"
assert qs_notice["deadline"] == "2026-12-16T23:59:59.999+01:00"
assert "summary" not in qs_notice and "deadlineHasTime" not in qs_notice
assert api["current"]([qs_notice], datetime(2026, 12, 16, 22, tzinfo=timezone.utc)) == [qs_notice]
assert api["current"]([qs_notice], datetime(2026, 12, 16, 23, tzinfo=timezone.utc)) == []
article = """
<header>Afati i aplikimit: 27 dhjetor</header>
<div class="elementor-widget elementor-widget-theme-post-content"><div>
<p>Afati për aplikim është nga data 11 dhjetor deri më 19 dhjetor, në orën 16:30.</p>
<p>Rezultatet do të shpallen më 21 dhjetor.</p>
</div></div><footer>Afati i fundit: 30 dhjetor</footer>
"""
pages = {
    "https://mash.rks-gov.net/lajme/": mash,
    "https://mash.rks-gov.net/thirrje/": mash,
    "https://mash.rks-gov.net/news/bursa/": article,
}
enriched = api["collect"]("mash", fetch=pages.__getitem__)
assert len(enriched) == 1
assert enriched[0]["deadline"] == "2026-12-19T16:30:00.000+01:00" and enriched[0]["deadlineHasTime"]
pages["https://mash.rks-gov.net/news/bursa/"] = "<html>Mirëmbajtje</html>"
assert api["collect"]("mash", fetch=pages.__getitem__, previous=enriched) == enriched
deadline = api["deadline_fields"]
assert deadline("Aplikimi është pezulluar për 30 ditë. Vendimi është publikuar më 12.12.2026.", now) == {}
assert deadline("Afati për aplikim është deri më 10 janar.", now)["deadline"].startswith("2027-01-10")
assert deadline("Afati i aplikimit: 31.02.2027", now) == {}
training = list(api["kgu_entries"](kgu, "kgu-training"))
assert training[0]["url"].endswith("/trainings/" + post["_id"])
assert set(training[0]) == {"id", "title", "url", "published", "category", "summary", "deadline"}
assert api["current"](training + training, now) == training
assert api["current"](training, datetime(2026, 12, 18, tzinfo=timezone.utc)) == []
print("PASS MAShTI, QS, K-GenU public field selection, deduplication and expiration")
