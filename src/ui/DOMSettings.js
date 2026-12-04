import { iconHtml } from "./icon.js";
import pkg from "../../package.json";
import { cloudEnabled } from "../firebaseConfig.js";
import { mirrorNativeSave, clearNativeSave } from "../state/persistence.js";
import { a11yPrefs, setA11yPref } from "./a11y.js";
import { devicePrefs, setDevicePref } from "./devicePrefs.js";
import { loadPrefs } from "../audio/audioPrefs.js";
import { clock } from "../state/clock.js";
import { Capacitor } from "@capacitor/core";
import { cloudUid } from "../cloud.js";
import {
  FAQ, INQUIRY_MAX, INQUIRY_TYPES, SUPPORT_EMAIL, DEVELOPER_NAME,
  buildInquiry, deviceSummary, inquiryPlainText, inquiryType, mailtoUrl, validateInquiry,
} from "./support.js";

const SAVE_KEY = "trust-office-phaser-v2";
const INQ_DRAFT_KEY = "gp-inquiry-draft"; // 메일 앱으로 넘어간 사이 앱이 다시 켜져도 작성 중 문의를 잃지 않게
const PRIVACY_URL = "https://gaepyo-tycoon.web.app/privacy.html";

const esc = (t) => String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

// 클립보드 복사 — Android WebView는 Async Clipboard가 없을 수 있어 textarea 폴백
async function copyText(txt) {
  if (navigator.clipboard?.writeText) {
    try { await navigator.clipboard.writeText(txt); return; } catch {}
  }
  const ta = document.createElement("textarea");
  ta.value = txt; ta.setAttribute("readonly", ""); ta.style.cssText = "position:fixed;opacity:0";
  document.body.appendChild(ta); ta.select();
  const ok = document.execCommand("copy");
  ta.remove();
  if (!ok) throw new Error("copy failed");
}

// 세이브 가져오기 검증 — 이 게임 세이브 모양(stage 객체 + 숫자 구역)이 아니면 null
export function parseImportedSave(txt) {
  try {
    const parsed = JSON.parse(String(txt || "").trim());
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    const area = Number(parsed.stage?.area);
    if (!parsed.stage || typeof parsed.stage !== "object" || !Number.isFinite(area) || area < 1) return null;
    return parsed;
  } catch { return null; }
}

function platformLabel() {
  try { if (Capacitor.isNativePlatform?.()) return "Android 앱"; } catch {}
  try { if (window.matchMedia?.("(display-mode: standalone)").matches) return "웹 앱(설치)"; } catch {}
  return "웹";
}

const toggle = (act, label, on) =>
  `<div class="gp-set__row"><span>${label}</span><button class="gp-btn gp-btn--sm" data-set="${act}" aria-pressed="${on}">${on ? "켜짐" : "꺼짐"}</button></div>`;

// 설정 모달 — HUD ⚙️ 버튼("gp:open-settings")으로 열림.
// 배경음·효과음(음량)·진동, 알림, 절전·화면 켜두기, 세이브 백업/복원, 데이터 초기화, 버전·크레딧·개인정보·면책 고지를 한곳에.
export class DOMSettings {
  constructor(gameState, notifications) {
    this.gameState = gameState;
    this.notifications = notifications;
    this._audio = loadPrefs();
    // 슬라이더를 끄는 중 다시 그리면 드래그가 끊기므로 값만 받아 둔다
    this._onAudio = (e) => { this._audio = e.detail; };
    document.addEventListener("gp:audio-changed", this._onAudio);

    this._page = "main"; // main | support(고객센터)
    this._supportTab = "faq"; // faq | inquiry
    this._inq = { type: "bug", text: "" };
    try {
      const d = JSON.parse(localStorage.getItem(INQ_DRAFT_KEY) || "null");
      if (d && typeof d.text === "string") this._inq = { type: inquiryType(d.type).id, text: d.text.slice(0, INQUIRY_MAX) };
    } catch {}
    this.root = document.createElement("div");
    this.root.className = "gp-map-ov gp-settings-ov";
    this.root.hidden = true;
    this.root.addEventListener("click", (e) => this._onClick(e));
    this.root.addEventListener("input", (e) => { this._onVol(e, "input"); this._onInqInput(e); });
    this.root.addEventListener("change", (e) => this._onVol(e, "change"));
    this._open = () => this.open();
    document.addEventListener("gp:open-settings", this._open);
  }

  mount(parent) { parent.appendChild(this.root); }

  open(page = "main") {
    this._page = page;
    this._render();
    this.root.hidden = false;
  }

  close() { this.root.hidden = true; this._resetArmed = false; this._importArmed = null; this._page = "main"; this._supportTab = "faq"; }

  _render() {
    if (this._page === "support") { this._renderSupport(); return; }
    this._renderMain();
  }

  _renderMain() {
    const n = this.notifications;
    const bellLabel = `<span>${iconHtml("ui-bell", { size: 32 })}알림</span>`;
    const bellRow = n && n.supported && n.supported() && n.granted()
      ? `<div class="gp-set__row">${bellLabel}<button class="gp-btn gp-btn--sm" data-set="bell">${n.muted() ? "꺼짐" : "켜짐"}</button></div>`
      : n && n.canAsk && n.canAsk()
        ? `<div class="gp-set__row">${bellLabel}<button class="gp-btn gp-btn--sm" data-set="bell-ask">켜기</button></div>`
        : "";
    const a11y = a11yPrefs();
    const dev = devicePrefs();
    const vibrateRow = typeof navigator !== "undefined" && navigator.vibrate ? toggle("vibrate", "진동", this._audio.vibrate) : "";
    const keepRow = globalThis.GaepyoScreenBridge || (typeof navigator !== "undefined" && navigator.wakeLock)
      ? toggle("keepawake", "화면 켜두기", dev.keepAwake) : "";
    const cloudRow = cloudEnabled()
      ? `<div class="gp-set__row"><span>클라우드 저장</span><b class="gp-set__ok">자동 동기화 중</b></div>`
      : "";
    this.root.innerHTML = `<div class="gp-map gp-settings">
      <div class="gp-map__hd"><span>${iconHtml("ui-gear", { size: 32 })}설정</span><button class="gp-map__x" aria-label="닫기">✕</button></div>
      <div class="gp-map__list gp-set__list">
        <div class="gp-map__era">소리</div>
        ${this._audioRow("bgm", "배경음")}
        ${this._audioRow("sfx", "효과음")}
        ${vibrateRow}
        ${bellRow}
        ${cloudRow}
        <div class="gp-map__era">기기</div>
        ${toggle("saver", "절전 모드 (30fps)", dev.saver)}
        ${keepRow}
        <div class="gp-map__era">보기</div>
        ${toggle("bigtext", "큰 글씨", a11y.bigText)}
        ${toggle("reducemotion", "움직임 줄이기", a11y.reduceMotion)}
        <div class="gp-map__era">데이터</div>
        <div class="gp-set__row"><span>세이브 내보내기</span><button class="gp-btn gp-btn--sm" data-set="export">복사</button></div>
        <div class="gp-set__row"><span>세이브 가져오기</span><button class="gp-btn gp-btn--sm${this._importArmed ? " gp-set__danger" : ""}" data-set="import">${this._importArmed ? `${this._importArmed.area}구역 세이브로 덮어쓰기` : "붙여넣기"}</button></div>
        <div class="gp-set__row"><span>처음부터 다시 시작</span><button class="gp-btn gp-btn--sm gp-set__danger" data-set="reset">${this._resetArmed ? "정말 삭제!" : "초기화"}</button></div>
        <div class="gp-map__era">정보</div>
        <div class="gp-set__row"><span>고객센터 · 문의</span><button class="gp-btn gp-btn--sm" data-set="support">열기</button></div>
        <div class="gp-set__row"><span>버전</span><b>v${pkg.version}</b></div>
        <div class="gp-set__row"><span>개인정보처리방침</span><button class="gp-btn gp-btn--sm" data-set="privacy">보기</button></div>
        <div class="gp-set__note">폰트: Jua·Do Hyeon(우아한형제들), Galmuri(quiple) — SIL OFL · 아트 출처: /art/CREDITS.md · 엔진: Phaser 3</div>
        <div class="gp-set__note">※ 본 게임은 창작 픽션입니다. 등장하는 기관·사건·인물은 실존과 무관하며 특정 대상을 비방할 의도가 없습니다.</div>
      </div>
    </div>`;
  }

  async _onClick(e) {
    if (e.target === this.root || e.target.closest(".gp-map__x")) { this.close(); return; }
    if (e.target.closest("[data-back]")) { this._page = "main"; this._resetArmed = false; this._importArmed = null; this._render(); this.root.querySelector('[data-set="support"]')?.focus(); return; }
    const tab = e.target.closest("[data-sup-tab]");
    if (tab) { this._supportTab = tab.dataset.supTab; this._render(); this.root.querySelector(`[data-sup-tab="${this._supportTab}"]`)?.focus(); return; }
    const inq = e.target.closest("[data-inq], [data-inq-type]");
    if (inq) { this._onInqClick(inq); return; }
    const btn = e.target.closest("[data-set]");
    if (!btn) return;
    const act = btn.dataset.set;
    if (act !== "import" && this._importArmed) this._importArmed = null; // 다른 동작을 하면 가져오기 확인은 풀린다
    if (act === "bgm" || act === "sfx" || act === "vibrate") {
      this._audio = { ...this._audio, [act]: !this._audio[act] };
      document.dispatchEvent(new CustomEvent("gp:audio-set", { detail: { [act]: this._audio[act] } }));
      this._render();
    } else if (act === "saver") {
      setDevicePref("saver", !devicePrefs().saver);
      this._render();
    } else if (act === "keepawake") {
      setDevicePref("keepAwake", !devicePrefs().keepAwake);
      this._render();
    } else if (act === "bell") {
      const n = this.notifications;
      if (n) { n.setMuted(!n.muted()); this._render(); }
    } else if (act === "bell-ask") {
      const n = this.notifications;
      if (n) n.requestPermission().catch(() => {}).finally(() => { if (!this.root.hidden) this._render(); });
    } else if (act === "bigtext") {
      setA11yPref("bigText", !a11yPrefs().bigText);
      this._render();
    } else if (act === "reducemotion") {
      setA11yPref("reduceMotion", !a11yPrefs().reduceMotion);
      this._render();
    } else if (act === "support") {
      this._page = "support";
      this._resetArmed = false; // 초기화·가져오기 2단 확인은 화면을 떠나면 풀린다
      this._importArmed = null;
      this._render();
      this.root.querySelector(".gp-map__list")?.scrollTo?.(0, 0);
    } else if (act === "export") {
      try {
        this.gameState.save(false);
        await copyText(localStorage.getItem(SAVE_KEY) || "");
        btn.textContent = "복사됨!";
      } catch { btn.textContent = "실패"; }
    } else if (act === "import") {
      if (this._importArmed) {
        // 2단계: 확인한 세이브로 덮어쓴다
        const { parsed } = this._importArmed;
        this._importArmed = null;
        // 가져온 세이브를 '지금 저장한 것'으로 찍는다. 이 기기에서 먼저 켠 새 게임이 클라우드에 더 늦은 시각으로
        // 올라가 있어도, 재시작 때 최신 저장 우선 규칙이 가져온 진행을 되돌리지 않게 한다.
        parsed.lastSavedAt = clock.now();
        const txt = JSON.stringify(parsed);
        try { localStorage.setItem(SAVE_KEY, txt); } catch { btn.textContent = "저장 실패"; return; }
        // 저장에 성공한 뒤에만 멈춘다 — 실패하면 지금 진행이 계속 저장돼야 한다
        this.gameState._suspendPersist = true; // pagehide 저장·클라우드 업로드가 가져온 세이브를 덮지 않게
        mirrorNativeSave(txt); // 네이티브 미러가 예전 세이브를 되살리지 않게 함께 갱신
        btn.textContent = "적용됨! 재시작…";
        setTimeout(() => location.reload(), 600);
        return;
      }
      // 1단계: 읽고 검사한 뒤 무엇으로 바뀌는지 보여 준다
      let txt = "";
      try { if (navigator.clipboard?.readText) txt = await navigator.clipboard.readText(); } catch {} // 권한 거부 → 입력창
      if (!String(txt).trim()) txt = window.prompt("세이브 데이터를 붙여넣으세요") || ""; // WebView·권한 거부 폴백
      if (!String(txt).trim()) { btn.textContent = "취소됨"; return; }
      const parsed = parseImportedSave(txt);
      if (!parsed) { btn.textContent = "세이브가 아니에요"; return; }
      this._importArmed = { parsed, area: Math.floor(Number(parsed.stage.area)) };
      this._render();
    } else if (act === "reset") {
      if (!this._resetArmed) {
        // 2단 확인 — 한 번 더 눌러야 실제 삭제
        this._resetArmed = true;
        this._render();
      } else {
        this.gameState._suspendPersist = true; // pagehide 저장이 세이브를 되살리지 않게
        try { localStorage.removeItem(SAVE_KEY); } catch {}
        clearNativeSave(); // 네이티브 미러도 함께 삭제 — 리셋 후 복원 방지
        location.reload();
      }
    } else if (act === "privacy") {
      window.open(PRIVACY_URL, "_blank", "noopener");
    } else if (act === "delete") {
      window.open(`${PRIVACY_URL}#delete`, "_blank", "noopener");
    }
  }

  // ── 고객센터 ──
  _renderSupport() {
    const onFaq = this._supportTab !== "inquiry";
    const tabBtn = (id, label) => `<button class="gp-rank__tab${this._supportTab === id || (id === "faq" && onFaq) ? " gp-rank__tab--on" : ""}" role="tab" aria-selected="${id === "faq" ? onFaq : !onFaq}" data-sup-tab="${id}">${label}</button>`;
    this.root.innerHTML = `<div class="gp-map gp-settings gp-support">
      <div class="gp-map__hd"><span><button class="gp-set__back" data-back aria-label="설정으로">‹</button>고객센터</span><button class="gp-map__x" aria-label="닫기">✕</button></div>
      <div class="gp-rank__tabs" role="tablist">${tabBtn("faq", "자주 묻는 질문")}${tabBtn("inquiry", "문의하기")}</div>
      <div class="gp-map__list gp-set__list" role="tabpanel">${onFaq ? this._faqHtml() : this._inquiryHtml()}</div>
    </div>`;
  }

  _faqHtml() {
    const faq = FAQ.map((f) => `<details class="gp-faq"><summary>${esc(f.q)}</summary><p>${esc(f.a)}</p></details>`).join("");
    return `<div class="gp-faq__list">${faq}</div>
      <button class="gp-btn gp-btn--sm gp-btn--gold gp-faq__ask" data-sup-tab="inquiry">문의하기</button>
      <div class="gp-map__era">운영 정보</div>
      <div class="gp-set__row"><span>개발자</span><b>${DEVELOPER_NAME}</b></div>
      <div class="gp-set__row"><span>이메일</span><b class="gp-inq__addr">${SUPPORT_EMAIL}</b></div>
      <div class="gp-set__row"><span>개인정보처리방침</span><button class="gp-btn gp-btn--sm" data-set="privacy">보기</button></div>
      <div class="gp-set__row"><span>데이터 삭제 요청</span><button class="gp-btn gp-btn--sm" data-set="delete">방법 보기</button></div>`;
  }

  _inquiryHtml() {
    const t = inquiryType(this._inq.type);
    const types = INQUIRY_TYPES.map((it) => `<button class="gp-inq__type" role="radio" aria-checked="${it.id === t.id}" data-inq-type="${it.id}">${it.label}</button>`).join("");
    const info = this._inquiryDraft().info.map((l) => `<li>${esc(l)}</li>`).join("");
    return `<div class="gp-inq__types" role="radiogroup" aria-label="문의 유형">${types}</div>
      <textarea class="gp-inq__text" maxlength="${INQUIRY_MAX}" rows="6" aria-label="문의 내용" placeholder="${esc(t.hint)}">${esc(this._inq.text)}</textarea>
      <div class="gp-inq__meta"><span class="gp-inq__err" role="alert"></span><span class="gp-inq__count">${this._inq.text.length}/${INQUIRY_MAX}</span></div>
      <div class="gp-inq__attach"><b>함께 보내는 정보</b><ul>${info}</ul></div>
      <div class="gp-set__row"><span>받는 곳</span><b class="gp-inq__addr">${SUPPORT_EMAIL}</b></div>
      <div class="gp-confirm-row gp-inq__send">
        <button class="gp-btn gp-btn--sm" data-inq="copy">내용 복사</button>
        <button class="gp-btn gp-btn--sm gp-btn--gold" data-inq="mail">메일로 보내기</button>
      </div>
      <div class="gp-inq__status" aria-live="polite"></div>`;
  }

  _inquiryDraft() {
    const d = this.gameState?.data || {};
    const vp = typeof window !== "undefined" ? `${window.innerWidth}×${window.innerHeight}` : "";
    return buildInquiry({
      type: this._inq.type,
      text: this._inq.text,
      version: pkg.version,
      platform: platformLabel(),
      area: d.stage?.area || 1,
      bestArea: d.prestige?.bestArea || 1,
      runs: d.prestige?.runs || 0,
      code: cloudUid(),
      device: deviceSummary(typeof navigator !== "undefined" ? navigator.userAgent : "", vp),
    });
  }

  _saveDraft() {
    try {
      if (this._inq.text.trim()) localStorage.setItem(INQ_DRAFT_KEY, JSON.stringify(this._inq));
      else localStorage.removeItem(INQ_DRAFT_KEY);
    } catch {}
  }

  _onInqInput(e) {
    const ta = e.target.closest?.(".gp-inq__text");
    if (!ta) return;
    this._inq.text = ta.value;
    this._saveDraft();
    const c = this.root.querySelector(".gp-inq__count");
    if (c) c.textContent = `${ta.value.length}/${INQUIRY_MAX}`;
    const err = this.root.querySelector(".gp-inq__err");
    if (err && err.textContent && !validateInquiry(ta.value)) { err.textContent = ""; ta.removeAttribute("aria-invalid"); }
  }

  async _onInqClick(el) {
    if (el.dataset.inqType) {
      // 다시 그리지 않고 선택·안내만 바꾼다(입력 중인 내용·키보드 유지)
      this._inq.type = el.dataset.inqType;
      this._saveDraft();
      this.root.querySelectorAll("[data-inq-type]").forEach((b) => b.setAttribute("aria-checked", String(b === el)));
      const ta = this.root.querySelector(".gp-inq__text");
      if (ta) ta.placeholder = inquiryType(this._inq.type).hint;
      return;
    }
    const act = el.dataset.inq;
    const status = this.root.querySelector(".gp-inq__status");
    const ta = this.root.querySelector(".gp-inq__text");
    const bad = validateInquiry(this._inq.text);
    if (bad) {
      if (status) status.textContent = "";
      const err = this.root.querySelector(".gp-inq__err");
      if (err) err.textContent = bad;
      ta?.setAttribute("aria-invalid", "true");
      ta?.focus();
      return;
    }
    const draft = this._inquiryDraft();
    if (act === "mail") {
      // <a> 클릭으로 연다 — 웹은 메일 앱, Android는 Capacitor가 mailto를 외부 앱 인텐트로 넘긴다
      const a = document.createElement("a");
      a.href = mailtoUrl(draft);
      a.rel = "noopener";
      document.body.appendChild(a); a.click(); a.remove();
      if (status) status.textContent = "메일 앱이 열리지 않으면 '내용 복사' 후 위 주소로 보내 주세요.";
    } else if (act === "copy") {
      try {
        await copyText(inquiryPlainText(draft));
        if (status) status.textContent = "복사했어요. 위 주소로 메일을 보내 주세요.";
      } catch {
        if (status) status.textContent = `복사하지 못했어요. ${SUPPORT_EMAIL} 주소로 직접 보내 주세요.`;
      }
    }
  }

  _audioRow(key, label) {
    const on = this._audio[key];
    const vol = Math.round((this._audio[`${key}Vol`] ?? 0) * 100);
    return `<div class="gp-set__row gp-set__row--vol"><span>${label}</span>
      <input class="gp-set__vol" type="range" min="0" max="100" step="5" value="${vol}" data-vol="${key}Vol" aria-label="${label} 음량"${on ? "" : " disabled"}>
      <button class="gp-btn gp-btn--sm" data-set="${key}" aria-pressed="${on}">${on ? "켜짐" : "꺼짐"}</button></div>`;
  }

  // 배경음은 끄는 동안 바로 반영, 효과음은 손을 뗄 때 한 번 미리 들려준다
  _onVol(e, type) {
    const el = e.target.closest?.("[data-vol]");
    if (!el) return;
    const key = el.dataset.vol;
    if (key === "sfxVol" && type === "input") return;
    const v = Math.min(1, Math.max(0, Number(el.value) / 100));
    this._audio = { ...this._audio, [key]: v };
    document.dispatchEvent(new CustomEvent("gp:audio-set", { detail: { [key]: v } }));
  }

  destroy() {
    document.removeEventListener("gp:open-settings", this._open);
    document.removeEventListener("gp:audio-changed", this._onAudio);
    this.root.remove();
  }
}
