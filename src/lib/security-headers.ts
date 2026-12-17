// Browser hardening headers for every page the server renders.
// The page handles recovery phrases and private keys, so scripts may only come
// from this site (plus the per-request nonce for the framework's inline
// bootstrap), and the page may only talk to this site and the Litecoin explorer.

const STATIC_PREVIEW = /^(?:id-preview|preview)(?:-[a-z0-9]+)?--.+$/;
const LIVE_PREVIEW = /^live--[0-9a-f-]{36}(?:-thr[_-][a-z0-9]+)?$/;
const PREVIEW_SUFFIXES = [".lovable.app", ".gpt-eng.com", ".gptengineer.run"];

/** Lovable editor previews are shown inside a frame and carry editor tooling. */
export function isPreviewHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  if (host === "localhost" || host === "127.0.0.1") return true;
  if (host.endsWith(".lovableproject.com") || host.endsWith(".lovableproject-dev.com")) return true;
  const suffix = PREVIEW_SUFFIXES.find((s) => host.endsWith(s));
  if (!suffix) return false;
  const labels = host.slice(0, -suffix.length).split(".");
  const first = labels[0] ?? "";
  if (/^project--[0-9a-f-]{36}-dev$/.test(first)) return labels.length === 1;
  if (STATIC_PREVIEW.test(first)) return labels.length <= 2;
  if (LIVE_PREVIEW.test(first)) return labels.length === 2;
  return false;
}

export function contentSecurityPolicy(nonce: string, opts: { allowFraming: boolean }): string {
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}'`,
    // Toasts and dialogs position themselves with inline styles.
    "style-src 'self' 'unsafe-inline'",
    "connect-src 'self' https://litecoinspace.org",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    "media-src 'self' blob:",
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    ...(opts.allowFraming ? [] : ["frame-ancestors 'none'"]),
  ].join("; ");
}

// Camera for QR scanning, USB (HID) and Bluetooth for Ledger. Everything else off.
export const PERMISSIONS_POLICY =
  "camera=(self), hid=(self), bluetooth=(self), microphone=(), geolocation=(), payment=(), usb=(), serial=(), display-capture=()";

/**
 * Published hosts get the enforced policy and may not be framed. Preview hosts
 * get the same policy in report-only mode so the editor preview keeps working
 * and violations still show in the console.
 */
export function securityHeaders(hostname: string, nonce: string): Record<string, string> {
  const preview = isPreviewHost(hostname);
  const headers: Record<string, string> = {
    "Referrer-Policy": "no-referrer",
    "X-Content-Type-Options": "nosniff",
    "Permissions-Policy": PERMISSIONS_POLICY,
  };
  if (preview) {
    headers["Content-Security-Policy-Report-Only"] = contentSecurityPolicy(nonce, { allowFraming: true });
  } else {
    headers["Content-Security-Policy"] = contentSecurityPolicy(nonce, { allowFraming: false });
    headers["X-Frame-Options"] = "DENY";
  }
  return headers;
}
