// GET /api/teamcards            → 발표 «팀원 카드» 목록(이름·회사·팀·한 줄 소개·키워드), 로그인한 사람만
// GET /api/teamcards?k=<id>&v=N → 카드의 캐릭터 그림(JPEG)
// 실명·회사·그림은 공개 저장소에 두지 않고 비공개 R2(teamcards/cards.json, teamcards/<id>.jpg)에만 둔다. 올리기: scripts/upload_teamcards.js
const { GetObjectCommand } = require("@aws-sdk/client-s3");
const L = require("./_lib");

const get = (Key) => L.r2().send(new GetObjectCommand({ Bucket: L.env.R2_BUCKET, Key }));

module.exports = async (req, res) => {
  try {
    const me = await L.currentUser(req);
    if (!me) return L.json(res, 401, { error: "로그인이 필요합니다." });
    if (req.method !== "GET") return L.json(res, 405, { error: "허용되지 않는 요청입니다." });
    try {
      if (req.query.k !== undefined) {
        if (!/^[a-z0-9]{2,20}$/.test(String(req.query.k))) return L.json(res, 400, { error: "잘못된 요청입니다." });
        const o = await get(`teamcards/${req.query.k}.jpg`);
        res.statusCode = 200;
        res.setHeader("Content-Type", "image/jpeg");
        res.setHeader("Cache-Control", "private, max-age=86400"); // 바뀌면 v 가 바뀐다
        return res.end(Buffer.from(await o.Body.transformToByteArray()));
      }
      const o = await get("teamcards/cards.json");
      const cards = JSON.parse(Buffer.from(await o.Body.transformToByteArray()).toString("utf8"));
      return L.json(res, 200, { cards: (cards.cards || []).map((c) => ({ id: c.id, name: c.name, company: c.company, team: c.team, intro: c.intro, tags: c.tags || [], img: `/api/teamcards?k=${c.id}&v=${cards.v || 1}` })) });
    } catch (e) {
      if (e.name === "NoSuchKey") return L.json(res, 404, { error: "카드가 아직 없습니다." });
      throw e;
    }
  } catch (e) {
    console.error("teamcards", e);
    return L.json(res, 500, { error: "서버에 문제가 생겼습니다. 잠시 뒤 다시 시도해 주세요." });
  }
};
