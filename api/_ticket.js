// 발표용 «기간 한정 가입 티켓» — 표를 늘리지 않고 서명만으로 만든다(DB 에 아무것도 쓰지 않는다).
// 코드 12자 = "T" + 만료일(2026-01-01 부터 센 날 수, 3자) + 서명 8자(HMAC). 기존 초대장과 같은 12자라 /join?code= 링크·가입 화면을 그대로 쓴다.
// 초대장과 달리 한 번에 한 명이 아니라 만료일(한국 날짜, 그날 끝까지)까지 여러 명이 쓸 수 있다. 서명 키는 SESSION_SECRET.
const crypto = require("crypto");
const L = require("./_lib");

const ALPHA = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // 31자. 초대장과 같은 알파벳(헷갈리는 0 O 1 I L 제외)
const EPOCH = Date.UTC(2026, 0, 1), DAY = 864e5, KST = 9 * 36e5;

const enc = (n, len) => { let s = ""; for (let i = 0; i < len; i++) { s = ALPHA[n % 31] + s; n = Math.floor(n / 31); } return s; };
const dec = (s) => [...s].reduce((n, c) => (n < 0 || ALPHA.indexOf(c) < 0 ? -1 : n * 31 + ALPHA.indexOf(c)), 0);
const sig = (body) => { const h = crypto.createHmac("sha256", L.env.SESSION_SECRET).update("ticket:" + body).digest(); return Array.from(h.subarray(0, 8), (b) => ALPHA[b % 31]).join(""); };
const today = () => Math.floor((Date.now() + KST - EPOCH) / DAY); // 한국 날짜의 일 번호

// 만료일("YYYY-MM-DD", 한국 날짜 — 그날 끝까지 유효)로 코드를 만든다
const make = (ymd) => {
  const [y, m, d] = String(ymd).split("-").map(Number);
  const day = Math.round((Date.UTC(y, m - 1, d) - EPOCH) / DAY);
  if (!(day >= 0 && day < 31 ** 3)) throw new Error("만료일을 확인해 주세요 (YYYY-MM-DD)");
  const body = "T" + enc(day, 3);
  return body + sig(body);
};

// 정규화된 12자 코드가 서명이 맞고 만료일이 안 지났으면 true
const valid = (code) => {
  if (!/^T[A-Z0-9]{11}$/.test(code)) return false;
  const body = code.slice(0, 4), day = dec(body.slice(1));
  return day >= 0 && L.same(code.slice(4), sig(body)) && day >= today();
};

module.exports = { make, valid };
