// HR 일력 시트 연동 — 예진님이 쓰는 구글 시트(링크가 있는 누구나 보기)를 CSV 로 읽어 daily_cards 에 날짜별로 반영한다. 파일명이 _ 로 시작해 라우트로 노출되지 않는다.
//   sync(db, { apply, sheetId }) → 시트를 읽어 «새 날짜 추가 / 바뀐 날짜 수정 / 같음 / 건너뜀(미확정·오류)» 을 센다. apply 가 거짓이면 아무것도 쓰지 않는다(미리보기).
// 규칙: 상태가 «확정» 인 행만 올라간다(작성 중인 글이 노출되지 않게). 시트에 없는 날짜의 카드는 건드리지 않고, 지우지도 않는다. 시트 주소는 환경변수 ILRYEOK_SHEET_ID 에만 둔다(공개 저장소라 코드에 박지 않는다).
// 시트 열: 날짜, 요일, 공휴일, 분야, 메인 문장, 해설, 오늘의 한 걸음, 법정 마감 뱃지, 확인 필요, 작성자, 상태, 피드백, 피드백 메모
const L = require("./_lib");

const NEED = ["날짜", "분야", "메인 문장", "상태"];
const LIVE = "확정";
const MAX = { category: 8, quote: 200, note: 600, action: 160, deadline: 400, holiday: 20, memo: 200 };

// 따옴표·줄바꿈이 들어 있는 CSV 를 읽는다(외부 라이브러리 없이)
function parseCsv(text) {
  const rows = []; let row = [], f = "", q = false;
  const s = String(text).replace(/^﻿/, "");
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) { if (c === '"') { if (s[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
    else if (c === '"') q = true;
    else if (c === ",") { row.push(f); f = ""; }
    else if (c === "\n" || c === "\r") { if (c === "\r" && s[i + 1] === "\n") i++; row.push(f); f = ""; rows.push(row); row = []; }
    else f += c;
  }
  if (f !== "" || row.length) { row.push(f); rows.push(row); }
  return rows.filter((r) => r.some((x) => String(x).trim() !== ""));
}

const clean = (v) => String(v == null ? "" : v).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "").replace(/\r\n?/g, "\n").trim();
const isDate = (d) => { if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return false; const t = new Date(d + "T00:00:00Z"); return !isNaN(t) && t.toISOString().slice(0, 10) === d; };   // 2026-13-02 같은 없는 날짜는 오류 행으로(예외로 전체가 멈추지 않게)

// CSV 표 → 카드 목록. 오류가 있는 행은 이유와 함께 errors 에 담고 올리지 않는다.
function toCards(table) {
  if (!table.length) throw new Error("시트가 비어 있어요.");
  const head = table[0].map(clean), col = Object.fromEntries(head.map((h, i) => [h, i]));
  const miss = NEED.filter((h) => !(h in col));
  if (miss.length) throw new Error("시트 첫 줄(열 이름)이 달라요. 없는 열: " + miss.join(", "));
  const get = (r, h) => (h in col ? clean(r[col[h]]) : "");
  const cards = new Map(), errors = [], pending = [];
  for (const r of table.slice(1)) {
    const date = get(r, "날짜");
    if (!date) continue;
    if (!isDate(date)) { errors.push({ date, why: "날짜 형식이 YYYY-MM-DD 가 아니에요" }); continue; }
    if (get(r, "상태") !== LIVE) { pending.push(date); continue; }
    const c = { date, category: get(r, "분야"), quote: get(r, "메인 문장"), note: get(r, "해설"), action: get(r, "오늘의 한 걸음"), deadline: get(r, "법정 마감 뱃지"), holiday: get(r, "공휴일"), memo: get(r, "확인 필요") };
    let why = "";
    if (!c.category) why = "분야가 비었어요"; else if (!c.quote) why = "메인 문장이 비었어요";
    else for (const k of Object.keys(MAX)) if (L.len(c[k]) > MAX[k]) { why = `${k === "category" ? "분야" : k === "quote" ? "메인 문장" : k === "note" ? "해설" : k === "action" ? "오늘의 한 걸음" : k === "deadline" ? "법정 마감" : k === "holiday" ? "공휴일" : "확인 필요"} 칸이 너무 길어요(${L.len(c[k])}자, 최대 ${MAX[k]}자)`; }
    if (why) { errors.push({ date, why }); continue; }
    if (cards.has(date)) errors.push({ date, why: "같은 날짜가 두 줄이에요(아래쪽 줄을 씁니다)" });
    cards.set(date, c);
  }
  return { cards: [...cards.values()].sort((a, b) => (a.date < b.date ? -1 : 1)), errors, pending };
}

async function fetchCsv(sheetId, gid) {
  const url = `https://docs.google.com/spreadsheets/d/${encodeURIComponent(sheetId)}/export?format=csv${gid ? "&gid=" + encodeURIComponent(gid) : ""}`;
  const once = async () => {
    const r = await fetch(url, { redirect: "follow", signal: AbortSignal.timeout(20000) });
    const type = r.headers.get("content-type") || "";
    if (!r.ok || !/csv|text\/plain/i.test(type)) throw new Error(`시트를 읽지 못했어요(${r.status}). 공유 설정이 «링크가 있는 모든 사용자 — 뷰어» 인지 확인해 주세요.`);
    return await r.text();
  };
  return once().catch(once);   // 구글이 가끔 제때 답하지 않는다 — 한 번만 더 시도하고, 그래도 안 되면 알림
}

const FIELDS = ["category", "quote", "note", "action", "deadline", "holiday", "memo"];
const iso = (d) => new Date(d).toISOString().slice(0, 10);

async function sync(db, { apply = false, sheetId = process.env.ILRYEOK_SHEET_ID, gid = process.env.ILRYEOK_SHEET_GID, csv } = {}) {
  if (!sheetId && csv == null) return { skip: "ILRYEOK_SHEET_ID 가 없어요" };
  const { cards, errors, pending } = toCards(parseCsv(csv != null ? csv : await fetchCsv(sheetId, gid)));
  if (!cards.length) throw new Error("올릴 수 있는 «확정» 행이 하나도 없어요. 시트가 바뀌었는지 확인해 주세요(아무것도 바꾸지 않았어요).");
  const [have] = await db.query("SELECT qdate, category, quote, note, action, deadline, holiday, memo, source FROM daily_cards WHERE qdate IN (?)", [cards.map((c) => c.date)]);
  const was = new Map(have.map((r) => [iso(r.qdate), r]));
  const add = [], upd = [];
  let same = 0;
  for (const c of cards) {
    const o = was.get(c.date);
    if (!o) add.push(c);
    else if (o.source !== "sheet" || FIELDS.some((k) => (o[k] || "") !== c[k])) upd.push(c); else same++;
  }
  const out = { sheet: cards.length, added: add.length, updated: upd.length, same, pending: pending.length, errors: errors.slice(0, 10), applied: false };
  if (add.length) out.addedDates = add.map((c) => c.date).slice(0, 5);
  if (upd.length) out.updatedDates = upd.map((c) => c.date).slice(0, 10);
  if (apply && (add.length || upd.length)) {
    const rows = [...add, ...upd].map((c) => [c.date, c.category, c.quote, c.note, "", c.action, c.deadline, c.holiday, c.memo, "sheet"]);
    await db.query("INSERT INTO daily_cards (qdate, category, quote, note, question, action, deadline, holiday, memo, source) VALUES ? ON DUPLICATE KEY UPDATE category = VALUES(category), quote = VALUES(quote), note = VALUES(note), question = VALUES(question), action = VALUES(action), deadline = VALUES(deadline), holiday = VALUES(holiday), memo = VALUES(memo), source = VALUES(source)", [rows]);
    out.applied = true;
  }
  return out;
}

module.exports = { parseCsv, toCards, sync };
