import { describe, expect, it } from "vitest";
import { contentSecurityPolicy, isPreviewHost, PERMISSIONS_POLICY, securityHeaders } from "./security-headers";

describe("security headers", () => {
  it("enforces the policy and forbids framing on the published sites", () => {
    for (const host of ["ltc.honest.money", "ltc-hd.lovable.app"]) {
      const h = securityHeaders(host, "abc");
      expect(h["Content-Security-Policy"]).toContain("script-src 'self' 'nonce-abc'");
      expect(h["Content-Security-Policy"]).toContain("frame-ancestors 'none'");
      expect(h["Content-Security-Policy-Report-Only"]).toBeUndefined();
      expect(h["X-Frame-Options"]).toBe("DENY");
      expect(h["Referrer-Policy"]).toBe("no-referrer");
    }
  });
  it("never allows inline or eval scripts, and only talks to this site and the explorer", () => {
    const csp = contentSecurityPolicy("n", { allowFraming: false });
    const script = csp.split("; ").find((d) => d.startsWith("script-src"));
    expect(script).toBe("script-src 'self' 'nonce-n'");
    expect(csp).toContain("connect-src 'self' https://litecoinspace.org;");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("base-uri 'none'");
  });
  it("keeps camera, USB and Bluetooth available for QR scanning and Ledger", () => {
    expect(PERMISSIONS_POLICY).toContain("camera=(self)");
    expect(PERMISSIONS_POLICY).toContain("hid=(self)");
    expect(PERMISSIONS_POLICY).toContain("bluetooth=(self)");
  });
  it("only reports on editor previews so the framed preview keeps working", () => {
    const h = securityHeaders("id-preview--0ae669fe-cb52-4958-9ddc-bc0c1861d1da.lovable.app", "abc");
    expect(h["Content-Security-Policy"]).toBeUndefined();
    expect(h["X-Frame-Options"]).toBeUndefined();
    expect(h["Content-Security-Policy-Report-Only"]).not.toContain("frame-ancestors");
  });
  it("does not treat look-alike hosts as previews", () => {
    expect(isPreviewHost("id-preview-6--0ae669fe-cb52-4958-9ddc-bc0c1861d1da.lovable.app")).toBe(true);
    expect(isPreviewHost("ltc-hd.lovable.app")).toBe(false);
    expect(isPreviewHost("ltc.honest.money")).toBe(false);
    expect(isPreviewHost("id-preview--x.lovable.app.evil.com")).toBe(false);
    expect(isPreviewHost("id-preview--x.evil.com")).toBe(false);
  });
});
