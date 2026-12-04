// 고객센터 — 자주 묻는 질문과 문의 메일 작성.
// 받는 곳은 개인정보처리방침의 문의처와 같은 주소다. 앱이 문의 내용을 서버에 따로 모으지 않고,
// 이용자의 메일 앱(또는 복사한 내용)으로 보낸다.
export const SUPPORT_EMAIL = "briefingkorea@gmail.com";
export const DEVELOPER_NAME = "helloworld!";
export const INQUIRY_MIN = 5;
export const INQUIRY_MAX = 1000;

export const INQUIRY_TYPES = [
  { id: "bug", label: "오류 신고", hint: "언제, 어느 화면에서 무엇을 눌렀을 때 생겼는지" },
  { id: "save", label: "저장·진행", hint: "마지막으로 플레이한 날짜와 구역" },
  { id: "idea", label: "제안", hint: "바라는 점" },
  { id: "etc", label: "기타", hint: "문의 내용" },
];

// 답은 현재 동작 기준(코드 근거: GameState.offlineCapMsFor, prestige vault, dexSets crisis,
// reminders WEEKLY_NOTIF_CAP·QUIET 시간, cloud 닉네임 12자, DOMUpdatePrompt).
export const FAQ = [
  {
    q: "다른 기기로 진행을 옮기려면?",
    a: "지금 기기의 설정 > 세이브 내보내기로 복사한 뒤, 새 기기의 설정 > 세이브 가져오기에서 붙여넣습니다. 앱을 지우기 전에도 먼저 복사해 두세요.",
  },
  {
    q: "꺼 둔 동안에도 표가 쌓이나요?",
    a: "기본 8시간까지 쌓입니다. 감사 탭의 기록 보관소(레벨당 +1시간)와 도감 세트 '위기 대응'(+1시간)으로 늘어납니다.",
  },
  {
    q: "랭킹 닉네임을 바꾸려면?",
    a: "랭킹 화면 위쪽의 '내 닉네임' 줄을 누릅니다. 최대 12자입니다.",
  },
  {
    q: "알림이 오지 않아요",
    a: "알림은 Android 앱에서만 보냅니다. 설정의 알림과 휴대전화의 앱 알림 허용을 확인해 주세요. 주 3회까지 보내며 밤 11시~아침 8시에는 보내지 않습니다.",
  },
  {
    q: "'새 공문 도착'이 떠요",
    a: "새 버전 안내입니다. '지금 갱신'을 누르면 진행을 저장한 뒤 새 버전으로 바뀝니다.",
  },
  {
    q: "게임이 느리거나 배터리가 빨리 닳아요",
    a: "설정 > 절전 모드(30fps)를 켜 보세요.",
  },
  {
    q: "광고나 유료 결제가 있나요?",
    a: "없습니다.",
  },
  {
    q: "진행이 사라졌어요",
    a: "문의하기에서 '저장·진행'을 골라 보내 주세요. 메일에 함께 가는 문의 코드로 클라우드 저장 기록을 찾아봅니다.",
  },
  {
    q: "내 데이터를 지우려면?",
    a: "기기 안의 진행은 설정 > 처음부터 다시 시작으로 지웁니다. 클라우드 세이브·랭킹 기록 삭제는 개인정보처리방침의 '삭제 요청 방법'을 따릅니다.",
  },
];

export function inquiryType(id) {
  return INQUIRY_TYPES.find((t) => t.id === id) || INQUIRY_TYPES[0];
}

// 비어 있거나 너무 짧으면 오류 문구, 보낼 수 있으면 null
export function validateInquiry(text) {
  const n = String(text || "").trim().length;
  if (n < INQUIRY_MIN) return `${INQUIRY_MIN}자 이상 적어 주세요`;
  if (n > INQUIRY_MAX) return `${INQUIRY_MAX}자까지 보낼 수 있어요`;
  return null;
}

// UA에서 OS·기종·브라우저만 짧게 — 답변·재현에 필요한 만큼만
export function deviceSummary(ua = "", viewport = "") {
  const parts = [];
  const android = ua.match(/Android ([\d.]+)(?:; ([^;)]+?))?(?: Build|[;)])/);
  const ios = ua.match(/(?:iPhone|iPad|iPod).*? OS (\d+(?:_\d+)*)/);
  if (android) parts.push(`Android ${android[1]}${android[2] && android[2] !== "K" && android[2] !== "wv" ? ` ${android[2].trim()}` : ""}`);
  else if (ios) parts.push(`iOS ${ios[1].replace(/_/g, ".")}`);
  else if (/Windows NT/.test(ua)) parts.push("Windows");
  else if (/Mac OS X/.test(ua)) parts.push("macOS");
  else if (/Linux/.test(ua)) parts.push("Linux");
  // Edge·삼성 인터넷 UA에도 Chrome/이 들어 있으므로 앞에서부터 우선순위대로 찾는다
  const browser = [["Edg", "Edge"], ["SamsungBrowser", "Samsung Internet"], ["Firefox", "Firefox"], ["CriOS", "Chrome"], ["Chrome", "Chrome"]]
    .map(([key, name]) => { const m = ua.match(new RegExp(`${key}/(\\d+)`)); return m && `${name} ${m[1]}`; })
    .find(Boolean);
  if (browser) {
    parts.push(`${browser}${/; wv\)/.test(ua) ? " WebView" : ""}`);
  } else if (/Safari\//.test(ua) && /Version\/(\d+)/.test(ua)) {
    parts.push(`Safari ${ua.match(/Version\/(\d+)/)[1]}`);
  }
  if (viewport) parts.push(viewport);
  return parts.join(" · ");
}

// 메일 제목·본문. 본문 아래에 답변·재현에 필요한 정보를 붙인다(이용자가 보내기 전에 그대로 보고 고칠 수 있다).
export function buildInquiry({ type, text, version, platform, area, bestArea, runs, code, device }) {
  const t = inquiryType(type);
  const best = Math.max(area || 1, bestArea || 1);
  const info = [
    `버전: v${version} (${platform})`,
    `진행: ${area || 1}구역${best > (area || 1) ? ` · 최고 ${best}구역` : ""} · 감사 ${runs || 0}회`,
    `문의 코드: ${code || "클라우드 미연결"}`,
  ];
  if (device) info.push(`기기: ${device}`);
  const subject = `[개표국 문의] ${t.label}`;
  const body = `${String(text || "").trim()}\n\n---\n함께 보내는 정보\n${info.join("\n")}`;
  return { subject, body, info };
}

// 본문 줄바꿈은 RFC 6068 권장대로 CRLF(%0D%0A)
export function mailtoUrl({ subject, body }, to = SUPPORT_EMAIL) {
  const crlf = String(body).replace(/\r?\n/g, "\r\n");
  return `mailto:${to}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(crlf)}`;
}

// 메일 앱이 없을 때 붙여넣어 보낼 전체 내용
export function inquiryPlainText({ subject, body }, to = SUPPORT_EMAIL) {
  return `받는 곳: ${to}\n제목: ${subject}\n\n${body}`;
}
