/**
 * HTTP security headers for every page (wired up in next.config.ts).
 *
 * The Content-Security-Policy ships in REPORT-ONLY mode first: browsers log what it would block
 * (DevTools console) without breaking anything. Once the pages run clean, set CSP_ENFORCE=true to
 * enforce it. Next.js injects inline scripts, so 'unsafe-inline' stays until nonces are introduced.
 */

export interface HeaderOptions {
  apiUrl?: string;
  supabaseUrl?: string;
  enforceCsp?: boolean;
  dev?: boolean;
}

function originOf(url: string | undefined): string | null {
  if (!url) return null;
  try {
    return new URL(url).origin;
  } catch {
    return null;
  }
}

/** ws(s):// twin of an http(s) origin, for the live chat socket. */
function wsOriginOf(origin: string | null): string | null {
  if (!origin) return null;
  return origin.replace(/^http/, "ws");
}

export function contentSecurityPolicy(opts: HeaderOptions = {}): string {
  const api = originOf(opts.apiUrl);
  const supabase = originOf(opts.supabaseUrl);
  const connect = [
    "'self'",
    api,
    wsOriginOf(api),
    supabase,
    // Razorpay Checkout talks to its own APIs from the browser.
    "https://*.razorpay.com",
    // Contact form (Google Apps Script webhook and FormSubmit).
    "https://script.google.com",
    "https://script.googleusercontent.com",
    "https://formsubmit.co",
  ];
  if (opts.dev) connect.push("ws://localhost:*", "http://localhost:*");

  const directives: Record<string, (string | null)[]> = {
    "default-src": ["'self'"],
    "base-uri": ["'self'"],
    "object-src": ["'none'"],
    "frame-ancestors": ["'none'"],
    "form-action": ["'self'"],
    "script-src": ["'self'", "'unsafe-inline'", opts.dev ? "'unsafe-eval'" : null, "https://checkout.razorpay.com"],
    "style-src": ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
    "font-src": ["'self'", "data:", "https://fonts.gstatic.com"],
    "img-src": ["'self'", "data:", "blob:", "https:"],
    "connect-src": connect,
    // Razorpay Checkout, and the video players used on /media and /results (YouTube privacy mode, Vimeo, Cloudflare Stream).
    "frame-src": [
      "https://api.razorpay.com",
      "https://checkout.razorpay.com",
      "https://www.youtube-nocookie.com",
      "https://player.vimeo.com",
      "https://*.cloudflarestream.com",
      "https://iframe.videodelivery.net",
    ],
    // Uploaded video clips are served from the file storage (R2); blob: is the preview of a video before it is shared.
    "media-src": ["'self'", "https:", "blob:"],
    "worker-src": ["'self'", "blob:"],
  };
  return Object.entries(directives)
    .map(([name, values]) => `${name} ${[...new Set(values.filter(Boolean))].join(" ")}`)
    .join("; ");
}

export function securityHeaders(opts: HeaderOptions = {}): { key: string; value: string }[] {
  return [
    { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
    { key: "X-Frame-Options", value: "DENY" },
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    // Geolocation: volunteers share their position when reporting an incident.
    { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=(self), payment=(self \"https://checkout.razorpay.com\")" },
    {
      key: opts.enforceCsp ? "Content-Security-Policy" : "Content-Security-Policy-Report-Only",
      value: contentSecurityPolicy(opts),
    },
  ];
}
