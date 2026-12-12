// 비밀번호를 잊은 팀원에게 줄 일회용 재설정 링크를 만든다(DB 는 읽기만 하고 아무것도 바꾸지 않는다).
// 실행: node scripts/reset_pw.js <이메일> [사이트주소=https://tnieping.com]
// 링크는 1시간 안에 한 번만 쓸 수 있다. 본인에게 개별 메시지로만 전달할 것(단톡방 금지).
// 접속 값은 .env(운영) — 시험은 먼저 `set -a; . D:/Coding/.config/teamt-test.env; set +a` 를 하면 그쪽이 우선한다.
const fs = require("fs"), path = require("path");
const root = path.resolve(__dirname, "..");
for (const l of fs.readFileSync(path.join(root, ".env"), "utf8").split(/\r?\n/)) { const i = l.indexOf("="); if (i > 0 && !l.trim().startsWith("#")) process.env[l.slice(0, i).trim()] ??= l.slice(i + 1).trim(); }
const L = require("../api/_lib"), R = require("../api/_reset");
const [email, base = "https://tnieping.com"] = process.argv.slice(2);
if (!email) { console.error("쓰는 법: node scripts/reset_pw.js <이메일> [사이트주소]"); process.exit(1); }
(async () => {
  const [rows] = await L.db().query("SELECT id, email, nickname, pw_hash FROM users WHERE email = ?", [email.trim().toLowerCase()]);
  if (!rows[0]) { console.error("그 이메일로 가입한 사람이 없어요."); process.exit(1); }
  console.log(`${rows[0].nickname} (${rows[0].email}) — ${R.HOURS}시간 안에 한 번만 쓸 수 있는 링크:`);
  console.log(`${base.replace(/\/$/, "")}/join?reset=${R.make(rows[0])}`);
  process.exit(0);
})().catch((e) => { console.error("오류", e.message); process.exit(1); });
