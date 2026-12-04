// 고객센터(설정 > 고객센터 · 문의) E2E — 로컬 dev 전용. Firebase 요청은 막는다(운영 Auth·랭킹 오염 방지).
// QA_BASE_URL(기본 5191), OUT(캡처 디렉터리), W/H(뷰포트)
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";

const baseUrl = process.env.QA_BASE_URL || "http://127.0.0.1:5191";
if (!["localhost", "127.0.0.1"].includes(new URL(baseUrl).hostname)) throw new Error("local only");
const out = process.env.OUT || "/tmp/alpha/support";
const W = Number(process.env.W || 390), H = Number(process.env.H || 844);
await mkdir(out, { recursive: true });
const browser = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 2, hasTouch: true, permissions: ["clipboard-read", "clipboard-write"] });
await ctx.route(/googleapis\.com|firebaseio|firebaseinstallations|identitytoolkit|google-analytics|googletagmanager/, (r) => r.abort());
const page = await ctx.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(`PAGEERR ${e.message}`));
let failed = 0;
const check = (ok, msg) => { console.log(`${ok ? "PASS" : "FAIL"} ${msg}`); if (!ok) failed += 1; };

await page.goto(baseUrl, { waitUntil: "domcontentloaded" });
await page.waitForFunction(() => window.__game?.registry.get("gameState"));
await page.evaluate(() => {
  const gs = window.__game.registry.get("gameState");
  const d = gs.data;
  d.tutorial = { step: 5, done: true, openingSeen: true };
  d.stage.area = 7; d.prestige.bestArea = 12; d.prestige.runs = 3;
  gs.save(false);
});
await page.reload({ waitUntil: "domcontentloaded" });
await page.waitForFunction(() => window.__game?.registry.get("gameState"));
await page.waitForTimeout(1500);
for (let k = 0; k < 6; k += 1) {
  const l = page.locator(".gp-modal [data-next], .gp-modal [data-close], .gp-modal [data-confirm]");
  if (!(await l.count())) break;
  await l.first().click().catch(() => {});
  await page.waitForTimeout(200);
}

await page.evaluate(() => document.dispatchEvent(new CustomEvent("gp:open-settings")));
await page.waitForTimeout(300);
const row = page.locator('[data-set="support"]');
await row.scrollIntoViewIfNeeded();
check(await row.isVisible(), "설정 정보 칸에 고객센터 · 문의 버튼");
await page.screenshot({ path: `${out}/1-settings.png` });
// 초기화 1회 → 고객센터 → 뒤로: 2단 확인이 풀린다
await page.locator('[data-set="reset"]').click();
check((await page.locator('[data-set="reset"]').textContent()) === "정말 삭제!", "초기화 1회 → 정말 삭제!");
await page.locator('[data-set="support"]').click();
await page.locator("[data-back]").click();
check((await page.locator('[data-set="reset"]').textContent()) === "초기화", "고객센터를 다녀오면 초기화 확인이 풀림");
check(await page.locator('[data-set="reset"]').evaluate((b) => getComputedStyle(b).backgroundImage.includes("255, 141, 156") || getComputedStyle(b).backgroundImage.includes("228, 69, 90")), "초기화 버튼은 위험 색(빨강)");
await row.click();
await page.waitForTimeout(250);
check(await page.locator(".gp-support").isVisible(), "고객센터 화면 열림");
check((await page.locator(".gp-faq").count()) >= 6, "자주 묻는 질문 6개 이상");
await page.screenshot({ path: `${out}/2-support-top.png` });

await page.locator(".gp-faq summary").first().click();
check(await page.locator(".gp-faq").first().evaluate((d) => d.open), "질문을 누르면 답이 펼쳐진다");

check(await page.locator(".gp-faq__ask").isVisible() || (await page.locator(".gp-faq__ask").count()) === 1, "질문 목록 아래 문의하기 버튼");
check((await page.locator('[data-sup-tab="faq"]').getAttribute("aria-selected")) === "true", "처음엔 자주 묻는 질문 탭");
await page.locator('.gp-rank__tab[data-sup-tab="inquiry"]').click();
await page.waitForTimeout(150);
check((await page.locator('[data-sup-tab="inquiry"]').first().getAttribute("aria-selected")) === "true", "문의하기 탭 선택");
await page.screenshot({ path: `${out}/2b-inquiry-empty.png` });
// 빈 내용 → 오류
await page.locator('[data-inq="mail"]').scrollIntoViewIfNeeded();
await page.locator('[data-inq="mail"]').click();
check((await page.locator(".gp-inq__err").textContent()).includes("5자"), "빈 내용이면 5자 안내");
check((await page.locator(".gp-inq__text").getAttribute("aria-invalid")) === "true", "입력칸 aria-invalid");

// 유형 선택은 입력을 지우지 않는다
await page.locator(".gp-inq__text").fill("사건 버튼을 눌렀는데 반응이 없어요");
await page.locator('[data-inq-type="save"]').click();
check((await page.locator(".gp-inq__text").inputValue()) === "사건 버튼을 눌렀는데 반응이 없어요", "유형을 바꿔도 입력 유지");
check((await page.locator('[data-inq-type="save"]').getAttribute("aria-checked")) === "true", "선택 유형 aria-checked");
check((await page.locator(".gp-inq__err").textContent()) === "", "입력하면 오류 문구가 사라진다");
check((await page.locator(".gp-inq__count").textContent()) === `${"사건 버튼을 눌렀는데 반응이 없어요".length}/1000`, "글자 수 표시");
const attach = await page.locator(".gp-inq__attach").textContent();
check(/7구역 · 최고 12구역 · 감사 3회/.test(attach), `함께 보내는 정보에 진행 표시 (${attach.replace(/\s+/g, " ").slice(0, 120)})`);

// 메일: mailto 링크 클릭을 가로채 확인
await page.evaluate(() => {
  window.__mailto = null;
  document.addEventListener("click", (e) => { const a = e.target.closest?.("a[href^='mailto:']"); if (a) { window.__mailto = a.href; e.preventDefault(); } }, true);
});
await page.locator('[data-inq="mail"]').click();
const href = await page.evaluate(() => window.__mailto);
check(!!href && href.startsWith("mailto:briefingkorea@gmail.com?subject="), "메일로 보내기 → mailto");
if (href) {
  const q = new URLSearchParams(href.split("?")[1]);
  check(q.get("subject") === "[개표국 문의] 저장·진행", `제목 ${q.get("subject")}`);
  check(q.get("body").startsWith("사건 버튼을 눌렀는데 반응이 없어요\r\n\r\n---\r\n함께 보내는 정보\r\n버전: v"), "본문 = 내용 + 함께 보내는 정보(CRLF)");
}
check((await page.locator(".gp-inq__status").textContent()).includes("내용 복사"), "메일 앱이 안 열릴 때 안내");

await page.locator('[data-inq="copy"]').click();
await page.waitForTimeout(200);
const clip = await page.evaluate(() => navigator.clipboard.readText());
check(clip.startsWith("받는 곳: briefingkorea@gmail.com\n제목: [개표국 문의] 저장·진행"), "내용 복사 → 받는 곳·제목·본문");
await page.screenshot({ path: `${out}/3-support-form.png` });
await page.locator('[data-sup-tab="faq"]').click();
await page.locator(".gp-support .gp-map__list").evaluate((el) => el.scrollTo(0, el.scrollHeight));
await page.screenshot({ path: `${out}/4-support-bottom.png` });
await page.locator(".gp-faq__ask").click();
check((await page.locator(".gp-inq__text").inputValue()).startsWith("사건 버튼"), "탭을 오가도 작성 중 내용 유지");

// 뒤로 → 설정, 다시 들어가면 입력 유지, X → 닫힘
await page.locator("[data-back]").click();
check(await page.locator('[data-set="support"]').isVisible(), "뒤로 → 설정 화면");
await page.locator('[data-set="support"]').click();
await page.locator('.gp-rank__tab[data-sup-tab="inquiry"]').click();
check((await page.locator(".gp-inq__text").inputValue()).startsWith("사건 버튼"), "다시 열면 작성 중 내용 유지");
await page.locator(".gp-settings-ov .gp-map__x").click();
check(await page.locator(".gp-settings-ov").evaluate((el) => el.hidden), "X → 설정 닫힘");
await page.evaluate(() => document.dispatchEvent(new CustomEvent("gp:open-settings")));
check(!(await page.locator(".gp-support").count()), "다시 열면 설정 첫 화면");
// 새로고침해도 작성 중 문의가 남는다(메일 앱으로 넘어간 사이 앱이 다시 켜지는 경우)
await page.reload({ waitUntil: "domcontentloaded" });
await page.waitForFunction(() => window.__game?.registry.get("gameState"));
await page.waitForTimeout(800);
await page.evaluate(() => document.dispatchEvent(new CustomEvent("gp:open-settings")));
await page.locator('[data-set="support"]').click();
await page.locator('.gp-rank__tab[data-sup-tab="inquiry"]').click();
check((await page.locator(".gp-inq__text").inputValue()).startsWith("사건 버튼") && (await page.locator('[data-inq-type="save"]').getAttribute("aria-checked")) === "true", "새로고침 뒤에도 작성 중 내용·유형 유지");
// 오류가 나면 이전 상태 문구는 지운다
await page.locator('[data-inq="copy"]').click();
await page.locator(".gp-inq__text").fill("");
await page.locator('[data-inq="copy"]').click();
check((await page.locator(".gp-inq__status").textContent()) === "", "검증 오류 때 이전 성공 문구를 지움");

check(errors.length === 0, `페이지 오류 없음 ${errors.join(" | ")}`);
await browser.close();
console.log(failed ? `FAILED ${failed}` : "ALL PASS");
process.exit(failed ? 1 : 0);
