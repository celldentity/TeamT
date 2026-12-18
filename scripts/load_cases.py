"""HR 사례 카드(인살롱 글 요약)를 검사하고 TiDB hr_cases 에 적재한다.
  D:\\Coding\\.venv\\Scripts\\python.exe scripts/load_cases.py <out_*.json 이 있는 폴더>            # 검사만(기본, DB 연결 없음)
  D:\\Coding\\.venv\\Scripts\\python.exe scripts/load_cases.py <폴더> --execute                  # 적재(src 로 덮어쓰기, 한 트랜잭션)
기본이 .env(운영) — 테스트 DB 에 넣으려면 먼저 `set -a; . D:/Coding/.config/teamt-test.env; set +a`. 운영 DB 에 쓰는 일이라 사용자 확인 뒤에 한다.
원글의 주소·제목은 로컬 수집본 D:\\Coding\\insalon\\insalon.db 에서 src 로 찾아 붙인다(없으면 건너뜀). 카드 내용은 «우리 말로 다시 쓴 요약»이어야 한다 — 이메일·URL·원문 그대로 이어 붙인 긴 문장은 걸러 낸다."""
import json, os, re, sqlite3, sys
from pathlib import Path

args = [a for a in sys.argv[1:] if not a.startswith("--")]
EXEC = "--execute" in sys.argv
if not args:
    sys.exit(__doc__)
SRC_DB = Path(r"D:\Coding\insalon\insalon.db")
TOPICS = {"채용", "온보딩", "조직문화", "평가·보상", "교육", "노무·제도", "HR운영·기획", "리더십", "기타"}

cards, bad = {}, []
for f in sorted(Path(args[0]).glob("out_*.json")):
    for c in json.loads(f.read_text(encoding="utf-8")).get("cards", []):
        try:
            src = int(c["src"])
        except Exception:
            bad.append((f.name, "src 없음")); continue
        adv = [str(x).strip() for x in c.get("advice", []) if str(x).strip()]
        pit = [str(x).strip() for x in c.get("pitfalls", []) if str(x).strip()]
        row = dict(src=src, title=str(c.get("title", "")).strip()[:200], topic=str(c.get("topic", "")).strip(), tags=", ".join(str(t).strip() for t in c.get("tags", []))[:200],
                   situation=str(c.get("situation", "")).strip(), dilemma=str(c.get("dilemma", "")).strip()[:400], advice=adv[:5], pitfalls=pit[:3], when_to=str(c.get("when", "")).strip()[:300])
        txt = json.dumps(row, ensure_ascii=False)
        why = []
        if not row["situation"] or not adv: why.append("상황/해법 비어 있음")
        if row["topic"] not in TOPICS: row["topic"] = "기타"
        if re.search(r"https?://|www\.|@[A-Za-z0-9.-]+\.[a-z]{2,}", txt): why.append("URL·이메일")
        if any(len(x) > 220 for x in adv + pit) or len(row["situation"]) > 420: why.append("너무 김")
        if why: bad.append((src, ", ".join(why))); continue
        cards[src] = row   # 같은 글이 두 조에 있으면 나중 것

con = sqlite3.connect(f"file:{SRC_DB}?mode=ro", uri=True)
meta = {i: (m, t) for i, m, t in con.execute("select id, mode, title from posts")}
ok = []
for src, row in cards.items():
    if src not in meta: bad.append((src, "수집본에 없는 글")); continue
    m, t = meta[src]
    row["url"] = f"https://social.wanted.co.kr/community/{'article' if m == 'article' else 'post'}/{src}"
    if not row["title"]: row["title"] = (t or "")[:200]
    ok.append(row)
from collections import Counter
print(f"카드 {len(ok)}개 적재 대상 · 거른 것 {len(bad)}개", dict(Counter(r["topic"] for r in ok)))
for b in bad[:20]: print("  거름:", b)
if not EXEC:
    sys.exit("검사만 했어요(--execute 로 적재).")

import certifi, pymysql
for line in (Path(__file__).resolve().parent.parent / ".env").read_text(encoding="utf-8").splitlines():
    if "=" in line and not line.lstrip().startswith("#"):
        k, v = line.split("=", 1); os.environ.setdefault(k.strip(), v.strip())
conn = pymysql.connect(host=os.environ["TIDB_HOST"], port=int(os.environ.get("TIDB_PORT", 4000)), user=os.environ["TIDB_USER"], password=os.environ["TIDB_PASSWORD"], database=os.environ["TIDB_DATABASE"], ssl={"ca": certifi.where()}, charset="utf8mb4", autocommit=False)
try:
    with conn.cursor() as cur:
        for r in ok:
            cur.execute("REPLACE INTO hr_cases (src, title, url, topic, tags, situation, dilemma, advice, pitfalls, when_to) VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)",
                        (r["src"], r["title"], r["url"], r["topic"], r["tags"], r["situation"], r["dilemma"], json.dumps(r["advice"], ensure_ascii=False), json.dumps(r["pitfalls"], ensure_ascii=False), r["when_to"]))
        cur.execute("SELECT COUNT(*), DATABASE() FROM hr_cases"); print("적재 후", cur.fetchone())
    conn.commit()
finally:
    conn.close()
