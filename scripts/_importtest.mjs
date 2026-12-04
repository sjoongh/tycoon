// 세이브 가져오기 회귀 — 로컬 dev 전용, Firebase 요청은 막는다.
// 기기 이전: 옛 기기 내보내기 → 새 기기에서 새 게임을 먼저 켬(클라우드에 더 늦은 시각으로 올라갔다고 가정) → 가져오기.
// 재시작 뒤 가져온 진행이 유지되고, 새 게임 스냅샷(클라우드 대역)이 '최신 저장 우선' 규칙에서 이기지 못해야 한다.
import { chromium } from "playwright";

const baseUrl = process.env.QA_BASE_URL || "http://127.0.0.1:5191";
if (!["localhost", "127.0.0.1"].includes(new URL(baseUrl).hostname)) throw new Error("local only");
const browser = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
const BLOCK = /googleapis\.com|firebaseio|firebaseinstallations|identitytoolkit|securetoken|google-analytics|googletagmanager/;
let failed = 0;
const check = (ok, msg) => { console.log(`${ok ? "PASS" : "FAIL"} ${msg}`); if (!ok) failed += 1; };
const SAVE_KEY = "trust-office-phaser-v2";

async function device({ clipboard = true } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, hasTouch: true, permissions: clipboard ? ["clipboard-read", "clipboard-write"] : [] });
  await ctx.route(BLOCK, (r) => r.abort());
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const ready = async () => { await page.waitForFunction(() => window.__game?.registry.get("gameState")); await page.waitForTimeout(800); };
  await page.goto(baseUrl, { waitUntil: "domcontentloaded" });
  await ready();
  return { ctx, page, errors, ready };
}
const openSettings = (page) => page.evaluate(() => document.dispatchEvent(new CustomEvent("gp:open-settings")));
const btn = (page, act) => page.locator(`.gp-settings-ov [data-set="${act}"]`);

// 옛 기기: 7구역 진행
const A = await device();
await A.page.evaluate(() => {
  const gs = window.__game.registry.get("gameState");
  const d = gs.data;
  d.tutorial = { step: 5, done: true, openingSeen: true };
  d.stage.area = 7; d.stage.target = gs.stageTarget(7); d.stage.progress = 100;
  d.votes = 5e9; d.prestige.runs = 2; d.prestige.bestArea = 8;
  gs.save(false);
});
const exported = await A.page.evaluate((k) => { window.__game.registry.get("gameState").save(false); return localStorage.getItem(k); }, SAVE_KEY);
await A.ctx.close();
await new Promise((r) => setTimeout(r, 1500)); // 새 기기의 새 게임이 더 늦게 저장되도록

// 새 기기: 새 게임을 먼저 켜고 저장(=메신저 전환 때 클라우드 업로드 대역)
const B = await device();
const cloudStandIn = await B.page.evaluate(() => { const gs = window.__game.registry.get("gameState"); gs.save(false); return JSON.parse(JSON.stringify(gs.data)); });
check(cloudStandIn.stage.area === 1 && cloudStandIn.lastSavedAt > JSON.parse(exported).lastSavedAt, "새 게임 스냅샷이 내보낸 세이브보다 늦게 저장됨(재현 조건)");

// 잘못된 데이터: 다른 게임 JSON → 거절, 진행 유지
await B.page.evaluate((t) => navigator.clipboard.writeText(t), JSON.stringify({ stage: "x", player: "other-game" }));
await openSettings(B.page);
await btn(B.page, "import").click();
await B.page.waitForTimeout(300);
check((await btn(B.page, "import").textContent()) === "세이브가 아니에요", "다른 게임 JSON은 '세이브가 아니에요'로 거절");
check(await B.page.evaluate(() => !window.__game.registry.get("gameState")._suspendPersist), "거절 시 저장이 멈추지 않음");

// 올바른 세이브: 1단계는 확인만, 2단계에서 덮어쓰기
await B.page.evaluate((t) => navigator.clipboard.writeText(t), exported);
await btn(B.page, "import").click();
await B.page.waitForFunction(() => /구역/.test(document.querySelector('.gp-settings-ov [data-set="import"]')?.textContent || ""), null, { timeout: 3000 }).catch(() => {});
const armed = (await btn(B.page, "import").textContent()).trim();
check(armed === "7구역 세이브로 덮어쓰기", `1단계: 덮어쓰기 확인 표시 (${armed})`);
check(await B.page.evaluate((k) => JSON.parse(localStorage.getItem(k)).stage.area === 1, SAVE_KEY), "1단계에서는 아직 덮어쓰지 않음");
await btn(B.page, "bigtext").click(); // 다른 동작 → 확인 해제
check((await btn(B.page, "import").textContent()).trim() === "붙여넣기", "다른 설정을 누르면 덮어쓰기 확인이 풀림");
await btn(B.page, "bigtext").click();
await btn(B.page, "import").click();
await B.page.waitForFunction(() => /구역/.test(document.querySelector('.gp-settings-ov [data-set="import"]')?.textContent || ""), null, { timeout: 3000 });
const before = Date.now();
await Promise.all([B.page.waitForEvent("load"), btn(B.page, "import").click()]);
await B.ready();
const after = await B.page.evaluate(() => { const gs = window.__game.registry.get("gameState"); return { area: gs.data.stage.area, runs: gs.data.prestige.runs, lastSavedAt: gs.data.lastSavedAt }; });
check(after.area === 7 && after.runs === 2, `재시작 뒤 가져온 진행 유지 (구역 ${after.area}, 감사 ${after.runs})`);
check(after.lastSavedAt >= before - 2000, "가져온 세이브의 저장 시각이 가져온 시점으로 찍힘");
const adopt = await B.page.evaluate((c) => window.__game.registry.get("gameState").shouldAdopt(c), cloudStandIn);
check(adopt === false, "클라우드의 새 게임(대역)이 가져온 진행을 덮지 않음");
check(B.errors.length === 0, `페이지 오류 없음 ${B.errors.join(" | ")}`);
await B.ctx.close();

// 클립보드 권한이 없으면 붙여넣기 입력창으로
const C = await device({ clipboard: false });
let prompted = false;
C.page.on("dialog", async (d) => { prompted = d.type() === "prompt"; await d.dismiss(); });
await openSettings(C.page);
await btn(C.page, "import").click();
await C.page.waitForTimeout(300);
check(prompted, "클립보드 읽기 실패 시 붙여넣기 입력창");
check((await btn(C.page, "import").textContent()) === "취소됨", "입력창을 취소하면 '취소됨'");
await C.ctx.close();

await browser.close();
console.log(failed ? `FAILED ${failed}` : "ALL PASS");
process.exit(failed ? 1 : 0);
