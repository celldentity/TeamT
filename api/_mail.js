// 메일 보내기 — Gmail SMTP(앱 비밀번호). 환경변수 MAIL_USERNAME·MAIL_PASSWORD (다른 서비스와 같은 이름·같은 Gmail 계정을 빌려 씀, 옛 이름 GMAIL_USER·GMAIL_APP_PASSWORD 도 받는다). Vercel 에만 두고 저장소에는 쓰지 않는다.
// 보내는 사람 «이름» 과 메일 모양은 서비스마다 따로(여기=미드핑·티니핑풍, 저쪽=자기 이름·자기 스타일) — 주소만 같다.
// 값이 없으면: 로컬 개발에선 터미널에 찍고(시험용), 배포 환경에선 던진다. ponytail: Gmail 하루 한도(약 500통) 안에서만 — 넘기면 전용 메일 서비스로.
const nodemailer = require("nodemailer");
const L = require("./_lib");

let tx;
const user = () => L.env.MAIL_USERNAME || L.env.GMAIL_USER, pass = () => L.env.MAIL_PASSWORD || L.env.GMAIL_APP_PASSWORD;
const transport = () => (tx ??= nodemailer.createTransport({ host: "smtp.gmail.com", port: 465, secure: true, auth: { user: user(), pass: pass() } }));

// 비밀번호 찾기 메일 — 앱과 같은 팔레트(핑크·라벤더·연핑크), 미드핑이 말해 준다. 메일 클라이언트용이라 표 + 인라인 스타일.
function codeMail(code, minutes) {
  const html = `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0;background:#fff1f6;font-family:'Malgun Gothic','Apple SD Gothic Neo','Noto Sans KR',sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#fff1f6"><tr><td align="center" style="padding:28px 12px">
<table role="presentation" width="420" cellpadding="0" cellspacing="0" style="max-width:420px;width:100%;background:#fff;border-radius:22px;overflow:hidden;border:1px solid #f3dce7">
<tr><td style="padding:0;line-height:0;background:#f9d3e2"><img src="https://tnieping.com/assets/og-v3.jpg" width="420" alt="미드핑 · HR 고민, 티 내도 괜찮아요" style="display:block;width:100%;height:auto;border:0"></td></tr>
<tr><td align="center" style="padding:24px 22px 4px">
<div style="font-size:12px;font-weight:700;letter-spacing:.04em;color:#d96aa0">HR T | 니핑 프로젝트</div>
<div style="font-size:21px;font-weight:800;color:#2b2540;margin-top:6px">미드핑이 인증번호를 가져왔어요 💌</div>
</td></tr>
<tr><td align="center" style="padding:12px 26px 8px;color:#2b2540;font-size:14px;line-height:1.75">
비밀번호가 기억 안 나도 괜찮아요, 티 내도 돼요!<br>미드핑이 슝— 달려와서 번호 6자리를 놓고 갈게요.<br>아래 번호를 사이트에 입력하면 새 비밀번호를 정할 수 있어요.
</td></tr>
<tr><td align="center" style="padding:12px 22px 4px"><div style="display:inline-block;padding:14px 22px 14px 30px;font-size:34px;font-weight:800;letter-spacing:.32em;color:#2b2540;background:#f1ecfd;border:2px solid #dcd2fa;border-radius:16px;-webkit-user-select:all;user-select:all">${code}</div>
<div style="margin-top:8px;color:#6b6480;font-size:12px">번호를 길게 누르거나 두 번 누르면 한 번에 선택돼요 → 복사</div></td></tr>
<tr><td align="center" style="padding:14px 22px 0"><a href="https://tnieping.com/join" style="display:inline-block;padding:12px 22px;font-size:14px;font-weight:800;color:#2b2540;background:#f9a8cd;border-radius:99px;text-decoration:none">사이트에서 입력하러 가기 →</a></td></tr>
<tr><td align="center" style="padding:14px 22px 6px;color:#6b6480;font-size:13px">⏰ ${minutes}분 안에 입력해 주세요</td></tr>
<tr><td style="padding:18px 22px 26px"><div style="background:#fff1f6;border-radius:12px;padding:12px 14px;color:#6b6480;font-size:12px;line-height:1.6">
혹시 내가 요청한 게 아니라면 이 메일은 그냥 지워 주세요. 번호를 알려 주지 않는 한 비밀번호는 그대로예요. 미드핑은 번호를 절대 먼저 물어보지 않아요 — 누구에게도 알려 주지 마세요.
</div></td></tr>
</table>
<div style="color:#a79fbe;font-size:11px;margin-top:14px">묻고, 모으고, 노는 HR 놀이터 · tnieping.com</div>
</td></tr></table></body></html>`;
  const text = `[HR T | 니핑] 비밀번호 찾기 인증번호: ${code}\n${minutes}분 안에 사이트에 입력해 주세요.\n내가 요청한 게 아니라면 이 메일은 지워 주세요. 번호는 누구에게도 알려 주지 마세요.`;
  return { subject: "[HR T | 니핑] 비밀번호 찾기 인증번호", html, text };
}

async function sendCode(to, code, minutes) {
  if (!user() || !pass()) {
    if (L.env.VERCEL) throw new Error("MAIL_USERNAME·MAIL_PASSWORD 가 설정되지 않았어요.");
    console.log(`[mail] to=${to} code=${code}`); return;
  }
  const m = codeMail(code, minutes);
  await transport().sendMail({ from: `"미드핑 · HR T | 니핑" <${user()}>`, to, subject: m.subject, html: m.html, text: m.text });
}

module.exports = { codeMail, sendCode };
