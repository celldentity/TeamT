// 문의하기: 로그인한 팀원이 운영자에게 궁금한 것을 남긴다.
//   GET  /api/inquiries          내가 보낸 문의 목록(최근 50개)
//   GET  /api/inquiries?all=1    (운영자만) 모든 사람의 문의 — 클라이언트가 사람별로 묶어 보여 준다
//   POST /api/inquiries {body}   문의 보내기(하루 10건까지) → 운영자에게 폰 푸시
//   PATCH /api/inquiries {id, reply}  (운영자만) 문의에 답변 달기·고치기 → 문의한 사람에게 폰 푸시
// 운영자 = 환경변수 DOMAIN_NOTICE_EMAIL 의 이메일로 가입한 팀원(L.isAdmin 과 같은 기준).
const L = require("./_lib");

const MAX = 1000, DAILY = 10;

async function tellOperator(db, from, body) {
  const email = String(L.env.DOMAIN_NOTICE_EMAIL || "").trim().toLowerCase();
  if (!email) return;
  const [[op]] = await db.query("SELECT id FROM users WHERE LOWER(email) = ?", [email]);
  if (!op || op.id === from.id) return;
  const snip = body.replace(/\s+/g, " ").slice(0, 60);
  await require("./_push").notify([op.id], () => ({ title: "문의가 왔어요", body: `${from.nickname}: ${snip}`, url: "/me", tag: "inquiry" }));
}

module.exports = async (req, res) => {
  try {
    const u = await L.currentUser(req);
    if (!u) return L.json(res, 401, { error: "로그인이 필요합니다." });
    const db = L.db();

    if (req.method === "GET") {
      if (req.query.all !== undefined) {
        if (!L.publicUser(u).admin) return L.json(res, 403, { error: "운영자만 볼 수 있어요." });
        const [rows] = await db.query("SELECT q.id, q.body, q.created_at, q.reply, q.replied_at, u.id AS uid, u.nickname, u.photo_v FROM inquiries q JOIN users u ON u.id = q.user_id ORDER BY q.id DESC LIMIT 500");
        return L.json(res, 200, { items: rows.map((r) => ({ id: r.id, body: r.body, createdAt: r.created_at, reply: r.reply, repliedAt: r.replied_at, user: { id: r.uid, nickname: r.nickname, photoUrl: L.photoUrl({ id: r.uid, photo_v: r.photo_v }) } })) });
      }
      const [rows] = await db.query("SELECT id, body, created_at, reply, replied_at FROM inquiries WHERE user_id = ? ORDER BY id DESC LIMIT 50", [u.id]);
      return L.json(res, 200, { items: rows.map((r) => ({ id: r.id, body: r.body, createdAt: r.created_at, reply: r.reply, repliedAt: r.replied_at })) });
    }

    if (req.method === "POST") {
      if (!L.isJson(req)) return L.json(res, 415, { error: "JSON 으로 요청해 주세요." });
      const body = String(L.readBody(req).body || "").trim();
      if (body.length < 2) return L.json(res, 400, { error: "문의 내용을 적어 주세요." });
      if (body.length > MAX) return L.json(res, 400, { error: `문의는 ${MAX}자까지 쓸 수 있어요.` });
      const [[c]] = await db.query("SELECT COUNT(*) AS n FROM inquiries WHERE user_id = ? AND created_at > DATE_SUB(NOW(), INTERVAL 1 DAY)", [u.id]);
      if (c.n >= DAILY) return L.json(res, 429, { error: `문의는 하루 ${DAILY}건까지 보낼 수 있어요. 내일 다시 남겨 주세요.` });
      const [r] = await db.query("INSERT INTO inquiries (user_id, body) VALUES (?, ?)", [u.id, body]);
      await tellOperator(db, u, body).catch((e) => console.error("inquiries push", e.message));   // 푸시가 실패해도 문의는 저장된 것
      return L.json(res, 201, { item: { id: r.insertId, body, createdAt: new Date().toISOString() } });
    }
    if (req.method === "PATCH") {
      if (!L.publicUser(u).admin) return L.json(res, 403, { error: "운영자만 답변할 수 있어요." });
      if (!L.isJson(req)) return L.json(res, 415, { error: "JSON 으로 요청해 주세요." });
      const b = L.readBody(req), reply = String(b.reply || "").trim();
      if (reply.length < 1) return L.json(res, 400, { error: "답변을 적어 주세요." });
      if (reply.length > MAX) return L.json(res, 400, { error: `답변은 ${MAX}자까지 쓸 수 있어요.` });
      const [[q]] = await db.query("SELECT user_id FROM inquiries WHERE id = ?", [Number(b.id)]);
      if (!q) return L.json(res, 404, { error: "문의를 찾을 수 없어요." });
      await db.query("UPDATE inquiries SET reply = ?, replied_at = NOW() WHERE id = ?", [reply, Number(b.id)]);
      await require("./_push").notify([q.user_id], () => ({ title: "문의에 답변이 도착했어요", body: reply.replace(/\s+/g, " ").slice(0, 80), url: "/me", tag: "inquiry-reply" })).catch((e) => console.error("inquiries reply push", e.message));
      return L.json(res, 200, { ok: true });
    }
    return L.json(res, 405, { error: "허용되지 않는 요청입니다." });
  } catch (e) {
    console.error("inquiries", e);
    return L.json(res, 500, { error: "서버에 문제가 생겼습니다. 잠시 뒤 다시 시도해 주세요." });
  }
};
