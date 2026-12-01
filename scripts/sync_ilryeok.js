// HR 일력 시트 → daily_cards 반영(운영자 PC 에서 직접 돌릴 때). 기본은 «미리보기»(아무것도 쓰지 않고 무엇이 바뀔지만 보여 준다).
//   node scripts/sync_ilryeok.js                 → 미리보기
//   node scripts/sync_ilryeok.js --apply         → 실제로 반영
//   node scripts/sync_ilryeok.js --csv 파일.csv   → 시트 대신 내려받은 CSV 로(시험용)
// 시트 주소는 환경변수 ILRYEOK_SHEET_ID (운영은 Vercel 에 들어 있고, 여기서는 .env 또는 셸에 있어야 한다). 어디에 붙는가: 기본 .env(운영 TiDB). 시험은 먼저  set -a; . D:/Coding/.config/teamt-test.env; set +a
// 정기 반영은 Vercel 크론 /api/cron?job=ilryeok (매시 7분)이 같은 함수를 부른다.
const fs = require("fs"), path = require("path");
for (const l of fs.readFileSync(path.join(__dirname, "..", ".env"), "utf8").split(/\r?\n/)) { const i = l.indexOf("="); if (i > 0 && !l.trim().startsWith("#")) process.env[l.slice(0, i).trim()] ??= l.slice(i + 1).trim().replace(/^["']|["']$/g, ""); }
const L = require("../api/_lib");
const S = require("../api/_ilrsheet");

(async () => {
  const apply = process.argv.includes("--apply"), ci = process.argv.indexOf("--csv");
  console.error(`[${process.env.APP_ENV === "test" ? "테스트" : "운영"} 환경 · DB ${process.env.TIDB_DATABASE}] ${apply ? "반영" : "미리보기"}`);
  const out = await S.sync(L.db(), { apply, csv: ci > 0 ? fs.readFileSync(process.argv[ci + 1], "utf8") : undefined });
  console.log(JSON.stringify(out, null, 2));
  if (!apply && (out.added || out.updated)) console.error("→ 실제로 반영하려면 --apply 를 붙이세요.");
  process.exit(0);
})().catch((e) => { console.error("실패:", e.message); process.exit(1); });
