// 비밀번호 재설정 링크 — 표를 늘리지 않고 서명만으로 만든다(메일 발송 설비가 없어 관리자가 링크를 건넨다).
// 토큰 = base64url(JSON{u:사용자,e:만료,f:현재 비밀번호 해시의 지문}).HMAC("reset:"+본문)
// 비밀번호가 바뀌면 지문이 달라져 같은 링크는 다시 못 쓴다(= 한 번만). 세션 쿠키와는 HMAC 입력이 달라 서로 못 쓴다.
const crypto = require("crypto");
const L = require("./_lib");

const HOURS = 1; // 링크 유효 시간
const mac = (b) => crypto.createHmac("sha256", L.env.SESSION_SECRET).update("reset:" + b).digest("base64url");
const fp = (h) => crypto.createHash("sha256").update(String(h)).digest("base64url").slice(0, 16);

const make = (u) => {
  const b = Buffer.from(JSON.stringify({ u: u.id, e: Date.now() + HOURS * 36e5, f: fp(u.pw_hash) })).toString("base64url");
  return `${b}.${mac(b)}`;
};

// 유효하면 {id, email, nickname, pw_hash}, 아니면 null
async function verify(token) {
  const [b, sig] = String(token || "").split(".");
  if (!b || !sig || !L.same(sig, mac(b))) return null;
  let p; try { p = JSON.parse(Buffer.from(b, "base64url")); } catch { return null; }
  if (!(p.e > Date.now())) return null;
  const [rows] = await L.db().query("SELECT id, email, nickname, pw_hash FROM users WHERE id = ?", [p.u]);
  return rows[0] && L.same(p.f, fp(rows[0].pw_hash)) ? rows[0] : null;
}

const pwError = (p) => (p.length < 8 || p.length > 100 ? "비밀번호는 8자 이상 100자 이하로 정해 주세요." : null);

// ---- 이메일 인증번호(6자리) — 사용자가 스스로 비밀번호를 찾는 길. 표 pw_resets, 번호는 서명 해시로만 저장 ----
const CODE_MIN = 10, MAX_TRIES = 5, COOLDOWN_SEC = 60, MAX_PER_HOUR = 5;
const codeHash = (uid, code) => crypto.createHmac("sha256", L.env.SESSION_SECRET).update(`rc:${uid}:${code}`).digest("hex");

// 가입된 이메일이면 번호를 만들어 보낸다. 가입 여부·쿨다운·한도는 밖으로 새지 않게 호출한 쪽은 항상 같은 답을 준다.
async function sendCode(email) {
  const db = L.db();
  const [[u]] = await db.query("SELECT id, email FROM users WHERE email = ?", [email]);
  if (!u) return;
  const [[old]] = await db.query("SELECT TIMESTAMPDIFF(SECOND, sent_at, NOW()) AS since, TIMESTAMPDIFF(SECOND, hour_at, NOW()) AS hr, n_hour FROM pw_resets WHERE user_id = ?", [u.id]);
  if (old && old.since < COOLDOWN_SEC) return;
  const fresh = !old || old.hr >= 3600;                      // 1시간 창이 새로 시작되는가
  if (old && !fresh && old.n_hour >= MAX_PER_HOUR) return;
  const code = String(crypto.randomInt(0, 1e6)).padStart(6, "0");
  await db.query(
    `INSERT INTO pw_resets (user_id, code_hash, expires_at, tries, sent_at, n_hour, hour_at)
     VALUES (?, ?, DATE_ADD(NOW(), INTERVAL ? MINUTE), 0, NOW(), 1, NOW())
     ON DUPLICATE KEY UPDATE code_hash = VALUES(code_hash), expires_at = VALUES(expires_at), tries = 0, sent_at = NOW(),
       n_hour = IF(?, 1, n_hour + 1), hour_at = IF(?, NOW(), hour_at)`,
    [u.id, codeHash(u.id, code), CODE_MIN, fresh ? 1 : 0, fresh ? 1 : 0]);
  await require("./_mail").sendCode(u.email, code, CODE_MIN);
}

// 번호가 맞으면 사용자({id}) 를 돌려주고 번호를 폐기한다. 틀리면 null. 시도 횟수는 맞춰 보기 전에 원자적으로 먼저 깎는다.
async function checkCode(email, code) {
  const db = L.db();
  const [[u]] = await db.query("SELECT id FROM users WHERE email = ?", [email]);
  if (!u || !/^\d{6}$/.test(code)) return null;
  const [r] = await db.query("UPDATE pw_resets SET tries = tries + 1 WHERE user_id = ? AND tries < ? AND expires_at > NOW()", [u.id, MAX_TRIES]);
  if (!r.affectedRows) return null;
  const [[row]] = await db.query("SELECT code_hash FROM pw_resets WHERE user_id = ?", [u.id]);
  if (!row || !L.same(row.code_hash, codeHash(u.id, code))) return null;
  await db.query("DELETE FROM pw_resets WHERE user_id = ?", [u.id]);
  return u;
}

module.exports = { HOURS, make, verify, pwError, sendCode, checkCode };
