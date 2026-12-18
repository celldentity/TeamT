// 딥 HR 질문 추가 — node scripts/qimg/add_hr_questions.js <out_*.json 폴더> [--apply]
// 폴더의 out_*.json 의 questions[{category,title,hint,scene}] 를 검사해 api/_qbank.json(daily, type HR) 과 scripts/qimg/scenes.json 에 «뒤에만» 덧붙인다(새 id 는 d 번호 다음부터,
// 이미 쓴·은퇴한 id 는 재사용하지 않는다). 기존 질문·서로와 제목이 비슷하면(2글자 조각 겹침 0.5↑)·민감어·길이·분류가 어긋나면 건너뛴다. 기본은 검사만, --apply 로 쓴다.
const fs = require("fs"), path = require("path");
const dir = process.argv[2], APPLY = process.argv.includes("--apply");
if (!dir) { console.log("사용: node scripts/qimg/add_hr_questions.js <폴더> [--apply]"); process.exit(1); }
const QB = path.join(__dirname, "../../api/_qbank.json"), SC = path.join(__dirname, "scenes.json");
const bank = JSON.parse(fs.readFileSync(QB, "utf8")), scenes = JSON.parse(fs.readFileSync(SC, "utf8")), retired = JSON.parse(fs.readFileSync(path.join(__dirname, "retired.json"), "utf8"));
const CATS = require("../../api/_lib").CATS;
const SENS = ["몇 살", "나이", "결혼", "이혼", "종교", "정당", "대통령", "임신", "질병", "우울", "가족", "부모님"];
const len = (s) => [...String(s)].length, key = (s) => s.replace(/[\s«»"'?？.,]/g, "");
const bi = (s) => { const k = key(s), o = new Set(); for (let i = 0; i < k.length - 1; i++) o.add(k.slice(i, i + 2)); return o; };
const sim = (a, b) => { let n = 0; for (const x of a) if (b.has(x)) n++; return n / (a.size + b.size - n); };
const nums = [...bank.daily.map((q) => q.id), ...Object.keys(retired)].filter((i) => /^d\d+$/.test(i)).map((i) => +i.slice(1));
let next = Math.max(...nums) + 1;
const pool = [...bank.daily, ...bank.weekly].map((q) => ({ t: q.title, b: bi(q.title) }));
const added = [], skipped = [];
for (const f of fs.readdirSync(dir).filter((f) => /^out_.*\.json$/.test(f)).sort()) {
  for (const r of JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")).questions || []) {
    const title = String(r.title || "").trim(), hint = String(r.hint || "").trim(), scene = String(r.scene || "").trim(), why = [];
    if (!CATS.includes(r.category)) why.push("분류");
    if (len(title) < 15 || len(title) > 75 || !/[?？]$/.test(title)) why.push("제목");
    if (len(hint) < 60 || len(hint) > 480) why.push("hint 길이");
    if (len(scene) < 40 || /\b(text|sign|logo|animal|mascot|doll|crying)\b/i.test(scene)) why.push("scene");
    if (SENS.some((w) => (title + hint).replace(/정당(한|성|화)/g, "").includes(w))) why.push("민감어");
    const b = bi(title); if (pool.some((p) => sim(p.b, b) >= 0.5)) why.push("비슷한 질문");
    if (why.length) { skipped.push(`${f} «${title.slice(0, 30)}» ${why.join(",")}`); continue; }
    const id = "d" + String(next++).padStart(4, "0");
    added.push({ id, type: "HR", category: r.category, title, hint }); scenes[id] = scene; pool.push({ t: title, b });
  }
}
const by = {}; for (const q of added) by[q.category] = (by[q.category] || 0) + 1;
console.log(`추가 ${added.length}개`, by, `· 건너뜀 ${skipped.length}개`); skipped.slice(0, 25).forEach((s) => console.log("  -", s));
if (!APPLY) return console.log("검사만 했어요(--apply 로 쓰기).");
bank.daily.push(...added);
fs.writeFileSync(QB, JSON.stringify(bank, null, 1)); fs.writeFileSync(SC, JSON.stringify(scenes, null, 1));
console.log("api/_qbank.json·scenes.json 에 덧붙였어요.");
