// 발표용 «기간 한정 가입 티켓» 링크·QR 를 만든다(DB 는 건드리지 않는다 — 서명만 한다, api/_ticket.js).
// 실행: node scripts/make_ticket.js [유효일수=7] [사이트주소=https://tnieping.com]
// 서명 키는 .env(운영)의 SESSION_SECRET — 시험은 먼저 `set -a; . D:/Coding/.config/teamt-test.env; set +a` 를 하면 그쪽이 우선한다.
// 링크를 아는 사람은 만료일(한국 날짜, 그날 끝까지)까지 누구나 가입할 수 있다. QR 이미지는 따로 만든다(스크래치패드 make_ticket_qr.py).
const fs = require("fs"), path = require("path");
const root = path.resolve(__dirname, "..");
for (const l of fs.readFileSync(path.join(root, ".env"), "utf8").split(/\r?\n/)) { const i = l.indexOf("="); if (i > 0 && !l.trim().startsWith("#")) process.env[l.slice(0, i).trim()] ??= l.slice(i + 1).trim().replace(/^["']|["']$/g, ""); }
const T = require("../api/_ticket");
const days = Number(process.argv[2] || 7), base = (process.argv[3] || "https://tnieping.com").replace(/\/$/, "");
const kst = new Date(Date.now() + 9 * 36e5 + days * 864e5), ymd = kst.toISOString().slice(0, 10);
const code = T.make(ymd);
console.log(`만료일(한국, 그날 끝까지): ${ymd}`);
console.log(`${base}/join?code=${code}`);
