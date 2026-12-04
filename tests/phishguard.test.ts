import { it, expect, vi, afterEach } from "vitest";
import {
  analyzePhishguard,
  defangPhishguard,
} from "../src/services/phishguard";
import {
  phishguardExample,
  phishguardInput,
  phishguardResult,
} from "../src/lib/phishguard";
const input = (
  body = "Routine plain text.",
  headers = "From: desk@harbor-lantern.example",
) => ({ body, headers, sanitized: true as const });
const ids = (v: ReturnType<typeof analyzePhishguard>) =>
  v.indicators.map((i) => i.id);
afterEach(() => vi.unstubAllGlobals());
it("produces deterministic evidence-linked review cues without network calls, probability scores or safety verdicts", () => {
  const fetcher = vi.fn();
  vi.stubGlobal("fetch", fetcher);
  const value = { ...phishguardExample, sanitized: true };
  const a = analyzePhishguard(value);
  expect(analyzePhishguard(value)).toEqual(a);
  expect(a.policy).toBe("phishguard-heuristics-v1");
  expect(a.summary).toBe("Review indicators found");
  expect(ids(a)).toEqual(
    expect.arrayContaining([
      "reply-domain",
      "reported-auth-concern",
      "urgency",
      "credentials",
      "authority",
      "url-userinfo",
      "sender-link-host",
    ]),
  );
  expect(a.urls[0].host).toBe("review-login[.]example");
  expect(a.urls[0].display).toContain("harbor-lantern[.]example@");
  expect(a.indicators.every((i) => i.evidence && i.explanation)).toBe(true);
  expect(JSON.stringify(a)).not.toContain("https://");
  expect(a).not.toHaveProperty("score");
  expect(a).not.toHaveProperty("probability");
  expect(fetcher).not.toHaveBeenCalled();
});
it("keeps no-match and missing evidence explicit rather than interpreting it as safety or authentication success", () => {
  const a = analyzePhishguard(input("Hello, the meeting starts tomorrow.", ""));
  expect(a.indicators).toEqual([]);
  expect(a.summary).toBe("No configured indicators matched");
  expect(a.identities).toEqual({ fromDomain: null, replyToDomain: null });
  expect(a.authentication).toEqual([]);
  expect(a.limitations.join(" ")).toContain(
    "Authentication status is unknown, not pass or fail",
  );
  expect(a.limitations.join(" ")).toContain("not a safety verdict");
  expect(a.limitations.join(" ")).toContain("No supported literal");
  expect(a.limitations.join(" ")).toContain("English phrase rules are limited");
});
it("handles folding and exact hostname comparisons without organizational-domain or DMARC alignment claims", () => {
  const same = analyzePhishguard(
    input(
      "See https://harbor-lantern.example/news",
      "From: Account Desk\r\n <desk@Harbor-Lantern.Example>\r\nReply-To: desk@harbor-lantern.example",
    ),
  );
  expect(ids(same)).not.toContain("reply-domain");
  expect(ids(same)).not.toContain("sender-link-host");
  expect(same.identities.fromDomain).toBe("harbor-lantern[.]example");
  const different = analyzePhishguard(
    input(
      "https://mail.harbor-lantern.example/news",
      "From: desk@harbor-lantern.example\nReply-To: desk@mail.harbor-lantern.example",
    ),
  );
  expect(ids(different)).toContain("reply-domain");
  expect(ids(different)).toContain("sender-link-host");
  expect(
    different.indicators.find((i) => i.id === "reply-domain")!.explanation,
  ).toContain("may be legitimate");
  expect(different.limitations.join(" ")).toContain(
    "not organizational-domain or DMARC alignment checks",
  );
});
it("does not choose a trusted identity from duplicates, comments, groups, malformed lines or header/body separator confusion", () => {
  for (const headers of [
    "From: one@harbor-lantern.example\nFrom: two@other.example",
    "From: Staff: one@harbor-lantern.example;",
    "From: one@harbor-lantern.example (comment)",
    "From: a@bad..example",
    "not a field\n\tcontinued",
    "\tmissing-parent",
  ]) {
    const a = analyzePhishguard(input("Text", headers));
    expect(a.identities.fromDomain).toBeNull();
    expect(a.limitations.join(" ")).toContain(
      "Sender-domain comparison is unavailable",
    );
  }
  const duplicated = analyzePhishguard(
    input(
      "Text",
      "From: a@harbor-lantern.example\nReply-To: b@other.example\nReply-To: c@third.example",
    ),
  );
  expect(ids(duplicated)).toContain("duplicate-identity");
  expect(ids(duplicated)).not.toContain("reply-domain");
  const separated = analyzePhishguard(
    input(
      "Text",
      "From: a@harbor-lantern.example\n\nReply-To: b@other.example",
    ),
  );
  expect(separated.identities.replyToDomain).toBeNull();
  expect(separated.limitations.join(" ")).toContain("after a blank separator");
});
it("quotes multiple authentication claims without treating reported pass as verified or reducing concerns", () => {
  const a = analyzePhishguard(
    input(
      "Verify your password.",
      "From: a@harbor-lantern.example\nAuthentication-Results: sender.example; spf=pass; dkim=pass; dmarc=pass\nAuthentication-Results: other.example; spf=fail\nReceived-SPF: softfail (claimed)",
    ),
  );
  expect(a.authentication).toHaveLength(3);
  expect(ids(a)).toContain("reported-auth-concern");
  expect(ids(a)).toContain("credentials");
  expect(a.limitations.join(" ")).toContain(
    "no result is selected as authoritative",
  );
  expect(a.limitations.join(" ")).toContain("not independently verified");
  const pass = analyzePhishguard(
    input(
      "hello",
      "Authentication-Results: forged.example; spf=pass; dkim=pass; dmarc=pass",
    ),
  );
  expect(ids(pass)).not.toContain("reported-auth-concern");
  expect(pass.limitations.join(" ")).toContain("not independently verified");
  const more = analyzePhishguard(
    input(
      "Text",
      Array.from(
        { length: 6 },
        (_, i) => `Authentication-Results: server-${i}.example; spf=pass`,
      ).join("\n"),
    ),
  );
  expect(more.authentication).toHaveLength(4);
  expect(more.limitations.join(" ")).toContain(
    "Additional claims were omitted",
  );
});
it("handles URL user-info, numeric normalization, IDNs, defanged input and exact host differences without fetching", () => {
  const a = analyzePhishguard(
    input(
      "http://127.1/login https://[2001:db8::1]/ hxxps://help[.]example/login www[.]desk[.]example/x https://bücher.example/a https://trusted.example@other.example/ https://harbor-lantern.example/path@text",
    ),
  );
  expect(a.urls).toHaveLength(7);
  expect(a.urls.map((u) => u.host)).toEqual([
    "127[.]0[.]0[.]1",
    "[2001:db8::1]",
    "help[.]example",
    "www[.]desk[.]example",
    "xn--bcher-kva[.]example",
    "other[.]example",
    "harbor-lantern[.]example",
  ]);
  expect(ids(a)).toEqual(
    expect.arrayContaining([
      "url-userinfo",
      "url-ip",
      "url-http",
      "url-unicode",
    ]),
  );
  expect(a.urls[6].notes).not.toContain(
    "User-info before @ can disguise the actual hostname.",
  );
  expect(JSON.stringify(a)).not.toMatch(/https?:\/\//i);
});
it("treats hostile HTML, scripts, entities and markup as inert text and discloses unsupported content", () => {
  const a = analyzePhishguard(
    input(
      '<a href="https://other.example/x">https://harbor-lantern.example</a><img src="https://pixel.example/a"><script>globalThis.phishExecuted=true</script><a href="&#104;ttps://encoded.example/">Go</a> javascript:alert(1)',
      "Content-Type: multipart/mixed\nContent-Transfer-Encoding: base64",
    ),
  );
  expect(ids(a)).toContain("label-target");
  expect(a.urls.map((u) => u.host)).toContain("pixel[.]example");
  expect(a.limitations.join(" ")).toContain(
    "not decoded, rendered or executed",
  );
  expect(a.limitations.join(" ")).toContain(
    "HTML-looking text was not rendered",
  );
  expect((globalThis as Record<string, unknown>).phishExecuted).toBeUndefined();
  expect(a.urls.some((u) => u.host === "encoded[.]example")).toBe(false);
});
it("discloses URL/claim/excerpt omissions, deduplicates candidates and keeps Unicode/defanged output within contracts", () => {
  const a = analyzePhishguard(
    input(
      Array.from({ length: 25 }, (_, i) => `https://host-${i}.example/x`).join(
        " ",
      ),
    ),
  );
  expect(a.urls).toHaveLength(20);
  expect(a.limitations.join(" ")).toContain("incomplete URL inventory");
  expect(
    analyzePhishguard(input("https://same.example https://same.example")).urls,
  ).toHaveLength(1);
  const long = analyzePhishguard(
    input("https://host.example/" + "a".repeat(2050)),
  );
  expect(long.urls[0].host).toBeNull();
  expect(long.limitations.join(" ")).toContain(
    "overlong URL was not inspected",
  );
  const dots = analyzePhishguard(
    input("https://host.example/" + ".".repeat(1400) + "x"),
  );
  expect(dots.urls[0].notes.join(" ")).toContain("display is shortened");
  const bidi = analyzePhishguard(
    input("https://host.example/" + "\u202e".repeat(800) + "x"),
  );
  expect(ids(bidi)).toContain("invisible-text");
  expect(JSON.stringify(bidi)).not.toContain("\u202e");
  expect(phishguardResult.safeParse(bidi).success).toBe(true);
  const safe = defangPhishguard(
    "HTTPS://one.example/a. hxxps://two[.]example/ \u202e",
  );
  expect(defangPhishguard(safe)).toBe(safe);
  expect(safe).toContain("\\u202e");
  expect(Buffer.byteLength(JSON.stringify(bidi))).toBeLessThan(65536);
});
it("enforces strict sanitization, characters, UTF-8, header line/unfolded and field limits before analysis", () => {
  for (const value of [
    { ...input(), sanitized: false },
    { ...input(), extra: 1 },
    { ...input(), body: "x".repeat(12001) },
    { ...input(), headers: "x".repeat(6001) },
    { ...input(), headers: "", body: " " },
    { ...input(), body: "bad\u0000" },
  ])
    expect(phishguardInput.safeParse(value).success).toBe(false);
  expect(() => analyzePhishguard(input("界".repeat(9000)))).toThrow(
    "24,000-byte",
  );
  expect(() => analyzePhishguard(input("Text", "X: a\n".repeat(81)))).toThrow(
    "80 lines",
  );
  expect(() =>
    analyzePhishguard(input("Text", "X: " + "a".repeat(2048))),
  ).toThrow("2,048-character line");
  expect(() =>
    analyzePhishguard(
      input("Text", "X: " + "a".repeat(1400) + "\n " + "b".repeat(900)),
    ),
  ).toThrow("unfolded header");
});
