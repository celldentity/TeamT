// 발표 «팀원 카드» 를 R2 에 올린다 — node scripts/upload_teamcards.js <폴더>
// <폴더>/cards.json({"v":1,"cards":[{id,name,company,team,intro,tags[]}]}) 과 <id>.jpg 를 버킷의 teamcards/ 로. 실명·회사·그림은 공개 저장소에 두지 않으므로 폴더는 저장소 밖에 둔다.
// 어느 버킷에 올리는지 먼저 보여 준다. 시험은 `set -a; . D:/Coding/.config/teamt-test.env; set +a` 뒤에(테스트 버킷), 운영은 환경변수 없이(.env, 운영 버킷) — 값은 찍지 않는다.
const fs = require("fs"), path = require("path");
try { for (const l of fs.readFileSync(path.resolve(__dirname, "../.env"), "utf8").split(/\r?\n/)) { const i = l.indexOf("="); if (i > 0 && !l.trim().startsWith("#")) process.env[l.slice(0, i).trim()] ??= l.slice(i + 1).trim(); } } catch {}
const L = require("../api/_lib");
const { PutObjectCommand } = require("@aws-sdk/client-s3");
const dir = process.argv[2];
(async () => {
  if (!dir) throw new Error("폴더를 알려 주세요: node scripts/upload_teamcards.js <폴더>");
  const cards = JSON.parse(fs.readFileSync(path.join(dir, "cards.json"), "utf8"));
  for (const c of cards.cards) if (!/^[a-z0-9]{2,20}$/.test(c.id) || !fs.existsSync(path.join(dir, c.id + ".jpg"))) throw new Error(`${c.id}: id 형식이 틀렸거나 ${c.id}.jpg 가 없어요`);
  console.log(`버킷 ${L.env.R2_BUCKET} (APP_ENV=${L.env.APP_ENV || "없음 = 운영"}) 에 올립니다 — 카드 ${cards.cards.length}장`);
  for (const c of cards.cards) await L.r2().send(new PutObjectCommand({ Bucket: L.env.R2_BUCKET, Key: `teamcards/${c.id}.jpg`, Body: fs.readFileSync(path.join(dir, c.id + ".jpg")), ContentType: "image/jpeg" }));
  await L.r2().send(new PutObjectCommand({ Bucket: L.env.R2_BUCKET, Key: "teamcards/cards.json", Body: JSON.stringify(cards), ContentType: "application/json" }));
  console.log("올렸어요.");
})().catch((e) => { console.error("실패:", e.message); process.exit(1); });
