/** @type {import('next').NextConfig} */
// Security headers (release 3, audit T4). The content security policy allows only this site, the YouTube (no-cookie) and Google Maps embeds,
// and Google Analytics 4 (LNH Measurement ID, 18 Nov 2026).
const csp = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' https://www.googletagmanager.com" + (process.env.NODE_ENV === "development" ? " 'unsafe-eval'" : ""),
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data:",
  "connect-src 'self' https://*.google-analytics.com https://*.analytics.google.com https://www.googletagmanager.com",
  "frame-src 'self' blob: https://www.youtube-nocookie.com https://www.google.com https://maps.google.com",
  "frame-ancestors 'self'",
  "base-uri 'self'",
  "object-src 'none'",
].join("; ");
const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=(), payment=(self)" },
  { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
];
const nextConfig = {
  experimental: { instrumentationHook: true, serverActions: { bodySizeLimit: "6mb" }, serverComponentsExternalPackages: ["pg", "@electric-sql/pglite", "pdf-lib", "nodemailer", "qrcode", "pdfjs-dist", "@napi-rs/canvas"],
    // flyer JPG (4 Dec 2026): make sure Vercel ships the pdf.js build and the canvas binary with the flyer routes
    outputFileTracingIncludes: { "/api/workshops/[slug]/flyer": ["./node_modules/pdfjs-dist/legacy/build/*.mjs", "./node_modules/@napi-rs/canvas*/**"], "/api/sessions/[slug]/flyer": ["./node_modules/pdfjs-dist/legacy/build/*.mjs", "./node_modules/@napi-rs/canvas*/**"], "/workshops/[slug]/flyer": ["./node_modules/pdfjs-dist/legacy/build/*.mjs", "./node_modules/@napi-rs/canvas*/**"], "/sessions/[slug]/flyer": ["./node_modules/pdfjs-dist/legacy/build/*.mjs", "./node_modules/@napi-rs/canvas*/**"], "/admin/content": ["./node_modules/@napi-rs/canvas*/**"], "/api/certificates/workshop/[id]": ["./assets/certificates/**", "./assets/flyer/DMSans_*.ttf"] } },
  poweredByHeader: false,
  async headers() { return [{ source: "/:path*", headers: securityHeaders }]; },
};
export default nextConfig;
