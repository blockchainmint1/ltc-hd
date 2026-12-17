import { createStart, createMiddleware } from "@tanstack/react-start";

import { renderErrorPage } from "./lib/error-page";
import { securityHeaders } from "./lib/security-headers";

// Outermost: stamps the browser hardening headers on every server response and
// hands the per-request script nonce to the router (see src/router.tsx).
const securityHeadersMiddleware = createMiddleware().server(async ({ next, request }) => {
  const nonce = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(18))));
  const result = await next({ context: { nonce } });
  // The dev server injects its own inline live-reload scripts; the policy is for built sites.
  if (import.meta.env.DEV) return result;
  const headers = securityHeaders(new URL(request.url).hostname, nonce);
  for (const [name, value] of Object.entries(headers)) result.response.headers.set(name, value);
  return result;
});

const errorMiddleware = createMiddleware().server(async ({ next }) => {
  try {
    return await next();
  } catch (error) {
    if (error != null && typeof error === "object" && "statusCode" in error) {
      throw error;
    }
    console.error(error);
    return new Response(renderErrorPage(), {
      status: 500,
      headers: { "content-type": "text/html; charset=utf-8" },
    });
  }
});

export const startInstance = createStart(() => ({
  requestMiddleware: [securityHeadersMiddleware, errorMiddleware],
}));
