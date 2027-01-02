import { describe, expect, it } from "vitest";
import { classifyReferrer, cleanPath, detectBot, visitorHash } from "./stats";

describe("detectBot", () => {
  it("recognises search engines and AI crawlers", () => {
    expect(detectBot("Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)")).toBe("Google");
    expect(detectBot("Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; GPTBot/1.2)")).toBe("ChatGPT");
    expect(detectBot("Mozilla/5.0 (compatible; bingbot/2.0)")).toBe("Bing");
    expect(detectBot("curl/8.5.0")).toBe("Diğer");
    expect(detectBot(undefined)).toBe("Diğer");
  });

  it("does not flag ordinary browsers", () => {
    expect(
      detectBot("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1")
    ).toBeNull();
    expect(detectBot("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36")).toBeNull();
  });
});

describe("classifyReferrer", () => {
  const own = "brandan.com.tr";
  it("names search engines and keeps other hosts", () => {
    expect(classifyReferrer("https://www.google.com.tr/", own)).toBe("Google");
    expect(classifyReferrer("https://chatgpt.com/", own)).toBe("ChatGPT");
    expect(classifyReferrer("https://l.instagram.com/?u=x", own)).toBe("Instagram / Facebook");
    expect(classifyReferrer("https://forum.example.org/konu/5", own)).toBe("forum.example.org");
  });
  it("treats missing or broken referrers as direct and own pages as internal", () => {
    expect(classifyReferrer("", own)).toBe("Doğrudan");
    expect(classifyReferrer("not a url", own)).toBe("Doğrudan");
    expect(classifyReferrer("https://www.brandan.com.tr/blog", own)).toBe("");
    expect(classifyReferrer("https://webmail.brandan.com.tr/", own)).toBe("");
  });
});

describe("cleanPath", () => {
  it("strips queries and trailing slashes", () => {
    expect(cleanPath("/blog/yazi/?a=1#b")).toBe("/blog/yazi");
    expect(cleanPath("/")).toBe("/");
  });
  it("rejects private, malformed or oversized paths", () => {
    expect(cleanPath("/yonetim/siparisler")).toBeNull();
    expect(cleanPath("/api/trpc/x")).toBeNull();
    expect(cleanPath("https://evil.example/")).toBeNull();
    expect(cleanPath(`/${"a".repeat(300)}`)).toBeNull();
    expect(cleanPath(42)).toBeNull();
  });
  it("removes characters that would break the log format", () => {
    expect(cleanPath("/a\tb\nc")).toBe("/abc");
  });
});

describe("visitorHash", () => {
  it("is stable within a day and changes the next day", () => {
    expect(visitorHash("1.2.3.4", "ua", "2027-01-02")).toBe(visitorHash("1.2.3.4", "ua", "2027-01-02"));
    expect(visitorHash("1.2.3.4", "ua", "2027-01-02")).not.toBe(visitorHash("1.2.3.4", "ua", "2027-01-03"));
    expect(visitorHash("1.2.3.4", "ua", "2027-01-02")).not.toContain("1.2.3.4");
  });
});
