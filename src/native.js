// 안드로이드(Capacitor) 네이티브 통합 — 웹에서는 전부 no-op(Capacitor.isNativePlatform()==false).
// 상태바·스플래시·뒤로가기 버튼 처리. 게임 코드와 분리해 웹 빌드에 영향 없게.
import { Capacitor } from "@capacitor/core";

export async function initNative() {
  if (!Capacitor.isNativePlatform || !Capacitor.isNativePlatform()) return;

  // 상태바: 다크 테마, 게임 배경색에 맞춤(웹뷰 위에 안 겹치게)
  try {
    const { StatusBar, Style } = await import("@capacitor/status-bar");
    await StatusBar.setStyle({ style: Style.Dark });
    await StatusBar.setBackgroundColor({ color: "#14121c" });
    await StatusBar.setOverlaysWebView({ overlay: false });
  } catch {}

  // 스플래시: 게임 준비됐으니 숨김
  try {
    const { SplashScreen } = await import("@capacitor/splash-screen");
    await SplashScreen.hide();
  } catch {}

  // 안드로이드 뒤로가기: 모달 열려 있으면 닫고, 아니면 앱을 백그라운드로(홈처럼) — 실수 종료/데이터 손실 방지
  try {
    const { App } = await import("@capacitor/app");
    App.addListener("backButton", () => {
      // 지도·설정 오버레이는 숨긴 채(hidden) 항상 DOM에 있으므로 '보이는' 것만 대상으로 한다
      const ov = [...document.querySelectorAll(".gp-modal-ov, .gp-map-ov")].find((el) => !el.hidden && el.getClientRects().length > 0);
      if (ov) {
        // 하위 화면(고객센터 등)은 닫지 않고 한 단계 뒤로
        const x = ov.querySelector("[data-back]") || ov.querySelector("[data-close], .gp-map__x, .gp-dexdt__x, [data-confirm]");
        if (x) x.click(); else ov.remove();
        return;
      }
      const dt = document.querySelector(".gp-dexdt");
      if (dt) { const x = dt.querySelector(".gp-dexdt__x"); if (x) x.click(); else dt.remove(); return; }
      // 하단 시트가 펼쳐져 있으면 한 단계 접는다(전체→반→접힘). 접힘이면 백그라운드.
      const sheet = document.querySelector(".gp-bottom:not(.gp-bottom--peek)");
      if (sheet) { document.dispatchEvent(new CustomEvent("gp:sheet-collapse")); return; }
      App.minimizeApp(); // 모달 없으면 백그라운드(종료 대신)
    });
    // 앱이 백그라운드↔포그라운드 전환 시 세이브 보장(데이터 손실 방지)
    App.addListener("pause", () => {
      try { window.__gpSave && window.__gpSave(); } catch {}
      document.dispatchEvent(new CustomEvent("gp:app-pause")); // 소리 즉시 멈춤
    });
    App.addListener("resume", () => document.dispatchEvent(new CustomEvent("gp:app-resume")));
  } catch {}
}
