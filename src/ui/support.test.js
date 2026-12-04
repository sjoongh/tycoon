import { describe, expect, it } from "vitest";
import {
  FAQ, INQUIRY_MAX, INQUIRY_TYPES, SUPPORT_EMAIL,
  buildInquiry, deviceSummary, inquiryPlainText, inquiryType, mailtoUrl, validateInquiry,
} from "./support.js";

describe("고객센터 문의", () => {
  it("내용이 5자 미만이거나 최대 길이를 넘으면 보내지 않는다", () => {
    expect(validateInquiry("")).toMatch("5자");
    expect(validateInquiry("    짧음 ")).toMatch("5자");
    expect(validateInquiry("다섯글자임")).toBeNull();
    expect(validateInquiry("가".repeat(INQUIRY_MAX))).toBeNull();
    expect(validateInquiry("가".repeat(INQUIRY_MAX + 1))).toMatch(`${INQUIRY_MAX}자`);
  });

  it("모르는 유형은 오류 신고로 본다", () => {
    expect(inquiryType("nope").id).toBe("bug");
    expect(INQUIRY_TYPES.map((t) => t.id)).toEqual(["bug", "save", "idea", "etc"]);
  });

  it("제목에 유형, 본문 아래에 버전·진행·문의 코드·기기를 붙인다", () => {
    const m = buildInquiry({ type: "save", text: "  진행이 사라졌어요  ", version: "1.22.0", platform: "Android 앱", area: 3, bestArea: 12, runs: 4, code: "uid123", device: "Android 14" });
    expect(m.subject).toBe("[개표국 문의] 저장·진행");
    expect(m.body.startsWith("진행이 사라졌어요\n\n---\n함께 보내는 정보\n")).toBe(true);
    expect(m.info).toEqual(["버전: v1.22.0 (Android 앱)", "진행: 3구역 · 최고 12구역 · 감사 4회", "문의 코드: uid123", "기기: Android 14"]);
  });

  it("클라우드가 연결되지 않았으면 문의 코드 자리에 그 사실을 적는다", () => {
    const m = buildInquiry({ type: "bug", text: "화면이 멈춰요", version: "1", platform: "웹", area: 5, bestArea: 5, runs: 0, code: null, device: "" });
    expect(m.info).toEqual(["버전: v1 (웹)", "진행: 5구역 · 감사 0회", "문의 코드: 클라우드 미연결"]);
  });

  it("mailto는 제목·본문을 인코딩하고 디코딩하면 원문과 같다", () => {
    const m = buildInquiry({ type: "idea", text: "A&B=C?\n줄바꿈 #해시", version: "1", platform: "웹", area: 1, runs: 0 });
    const url = mailtoUrl(m);
    expect(url.startsWith(`mailto:${SUPPORT_EMAIL}?subject=`)).toBe(true);
    const q = new URLSearchParams(url.split("?")[1]);
    expect(q.get("subject")).toBe(m.subject);
    expect(q.get("body")).toBe(m.body.replace(/\n/g, "\r\n"));
    expect(url).toContain("%0D%0A");
    expect(url).not.toMatch(/[^D]%0A/);
  });

  it("복사용 내용에 받는 곳·제목·본문이 모두 들어간다", () => {
    const m = { subject: "S", body: "B" };
    expect(inquiryPlainText(m)).toBe(`받는 곳: ${SUPPORT_EMAIL}\n제목: S\n\nB`);
  });

  it("UA에서 OS·기종·브라우저만 뽑는다", () => {
    expect(deviceSummary("Mozilla/5.0 (Linux; Android 14; SM-S918N Build/UP1A.231005.007; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.6778.135 Mobile Safari/537.36", "393×851"))
      .toBe("Android 14 SM-S918N · Chrome 131 WebView · 393×851");
    expect(deviceSummary("Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36"))
      .toBe("Android 10 · Chrome 131");
    expect(deviceSummary("Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1"))
      .toBe("iOS 17.4 · Safari 17");
    expect(deviceSummary("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0"))
      .toBe("Windows · Edge 131");
    expect(deviceSummary("")).toBe("");
  });

  it("자주 묻는 질문은 질문·답이 모두 있다", () => {
    expect(FAQ.length).toBeGreaterThanOrEqual(6);
    FAQ.forEach((f) => { expect(f.q).toBeTruthy(); expect(f.a).toBeTruthy(); });
  });
});
