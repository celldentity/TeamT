// 오늘의 질문 «답 독촉 알림» (2026-12-02 요청). 파일명이 _ 로 시작해 라우트로 노출되지 않는다.
//  · 알림을 켠 사람(푸시 구독이 있는 사람)이 오늘의 질문에 지목됐는데 글을 올린 지 하루가 지나도 댓글로 답하지 않았다면,
//    하루에 한 번씩 일주일(REMIND_DAYS 번) «아직 답이 없어요» 알림을 보낸다. 중간에 답하면 그 즉시 멈춘다(답 = 그 글에 지목된 사람의 댓글이 하나라도 있음).
//  · 일곱 번을 다 보낸 뒤 하루가 더 지나도 답이 없으면 그 글을 지운다(댓글·좋아요·사진·동영상 포함, 되돌릴 수 없음).
//  · 알림을 안 켠 사람은 알림도 삭제도 없다 — 경고를 한 번도 못 받은 사람의 글을 지우지 않는다. 알림이 하루 빠져도(꺼 둠·전달 실패) 그 횟수는 세지 않고 다음 날 이어 보낸다.
//  · 이 기능이 시작된 날(REMIND_FROM) 이후에 올라온 글에만 적용한다 — 그 전의 옛 글은 건드리지 않는다.
// 5분마다 도는 크론(job=wrap)이 tick() 을 부른다. 같은 글에 두 번 보내지 않도록 remind_n 을 먼저 «선점»(UPDATE … WHERE remind_n = 기존값)한 뒤 보낸다.
const L = require("./_lib");
const Push = require("./_push");
const M = require("./_media");

const REMIND_DAYS = 7;
const REMIND_FROM = "2026-12-02";
const MIN_GAP_H = 20;     // 같은 글에 알림 사이 최소 간격(시간) — 5분 크론이 겹쳐 돌아도 하루 한 번
const DEL_AFTER_H = 24;   // 일곱 번째 알림 뒤 이만큼 더 기다렸다가 지운다
const DEL_ALSO_OTHERS = true;   // 지목된 사람이 안 답한 글은 다른 사람이 단 댓글까지 함께 지운다. false 면 다른 사람 댓글이 하나라도 있는 글은 지우지 않고 알림만 끝낸다.

const payload = (post, k) => ({
  title: "미드핑이 답을 기다리고 있어요",
  icon: "/assets/miding.jpg",
  body: `${post.title}${k >= REMIND_DAYS ? "\n마지막 알림이에요. 내일까지 답하지 않으면 이 글은 사라져요." : `\n답하지 않으면 ${REMIND_DAYS + 1 - k}일 뒤 이 글은 사라져요. (${k}/${REMIND_DAYS})`}`,
  url: `/article?id=${post.id}`, tag: `remind-${post.id}`, badge: "auto",
});

const answered = async (db, id, target) => (await db.query("SELECT 1 FROM comments WHERE post_id = ? AND deleted = 0 AND author_id = ? LIMIT 1", [id, target]))[0].length > 0;

// 글과 그에 달린 댓글·좋아요·사진·동영상을 지운다(api/posts.js 의 삭제와 같은 순서)
async function removePost(db, id) {
  const [files] = await db.query("SELECT id FROM post_media WHERE post_id = ? OR comment_id IN (SELECT id FROM comments WHERE post_id = ?)", [id, id]);
  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();
    await conn.query("DELETE FROM likes WHERE target_type = 'c' AND target_id IN (SELECT id FROM comments WHERE post_id = ?)", [id]);
    await conn.query("DELETE FROM post_media WHERE comment_id IN (SELECT id FROM comments WHERE post_id = ?)", [id]);
    await conn.query("DELETE FROM comments WHERE post_id = ?", [id]);
    await conn.query("DELETE FROM likes WHERE target_type = 'p' AND target_id = ?", [id]);
    await conn.query("DELETE FROM post_media WHERE post_id = ?", [id]);
    await conn.query("DELETE FROM posts WHERE id = ?", [id]);
    await conn.commit();
  } catch (e) { await conn.rollback().catch(() => {}); throw e; } finally { conn.release(); }
  await M.removeFiles(files.map((f) => f.id));
}

async function tick(db) {
  const out = { reminded: 0, deleted: 0, skipped: 0 };
  const [rows] = await db.query(
    `SELECT p.id, p.title, p.target_id, p.remind_n FROM posts p
      WHERE p.kind = 'daily' AND p.target_id IS NOT NULL AND p.qdate >= ?
        AND NOT EXISTS (SELECT 1 FROM comments c WHERE c.post_id = p.id AND c.deleted = 0 AND c.author_id = p.target_id)
        AND ((p.remind_n < ? AND p.created_at <= DATE_SUB(NOW(), INTERVAL (p.remind_n + 1) DAY) AND (p.remind_at IS NULL OR p.remind_at <= DATE_SUB(NOW(), INTERVAL ? HOUR)))
          OR (p.remind_n >= ? AND p.remind_at <= DATE_SUB(NOW(), INTERVAL ? HOUR)))
      ORDER BY p.id LIMIT 20`, [REMIND_FROM, REMIND_DAYS, MIN_GAP_H, REMIND_DAYS, DEL_AFTER_H]);
  for (const p of rows) {
    const [[s]] = await db.query("SELECT COUNT(*) AS n FROM push_subs WHERE user_id = ?", [p.target_id]);
    if (!Number(s.n)) { out.skipped++; continue; }   // 알림을 안 켠 사람: 알림도 삭제도 없다
    if (p.remind_n >= REMIND_DAYS) {   // 일곱 번 다 알렸고 하루가 지남 → 마지막으로 답했는지 한 번 더 보고 지운다
      if (await answered(db, p.id, p.target_id)) continue;
      if (!DEL_ALSO_OTHERS) { const [[o]] = await db.query("SELECT COUNT(*) AS n FROM comments WHERE post_id = ? AND deleted = 0", [p.id]); if (Number(o.n)) { out.skipped++; continue; } }
      await removePost(db, p.id); out.deleted++; continue;
    }
    const [c] = await db.query("UPDATE posts SET remind_n = remind_n + 1, remind_at = NOW() WHERE id = ? AND remind_n = ?", [p.id, p.remind_n]);
    if (!c.affectedRows) continue;   // 다른 실행이 먼저 보냈다
    const k = p.remind_n + 1;
    const r = await Push.notify([p.target_id], () => payload(p, k)).catch((e) => ({ error: e.message, sent: 0 }));
    if (r && r.sent > 0) out.reminded++;
    else { await db.query("UPDATE posts SET remind_n = ?, remind_at = ? WHERE id = ?", [p.remind_n, null, p.id]); out.skipped++; console.error("remind 전달 실패", p.id, r && r.error); }   // 한 건도 못 보냈으면 횟수를 되돌리고 다음 차례에 다시
  }
  return out;
}

module.exports = { tick, removePost, REMIND_DAYS, REMIND_FROM };
