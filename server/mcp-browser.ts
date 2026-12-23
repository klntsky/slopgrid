import type { Request, Response } from "express";

export const mcpBrowserCss = `
:root { color-scheme: light dark; font-family: system-ui, sans-serif; line-height: 1.6; }
body { margin: 0; background: light-dark(#f8fafc, #111827); color: light-dark(#172033, #e5e7eb); }
header, main { max-width: 44rem; margin: auto; padding: 1.5rem; }
header { padding-bottom: 0; font-weight: 700; }
a { color: light-dark(#4338ca, #a5b4fc); }
header a { text-decoration: none; }
h1, h2 { line-height: 1.2; }
section { border-top: 1px solid light-dark(#cbd5e1, #374151); padding: 1.5rem 0; }
form { margin: 1rem 0; }
label { display: block; margin-bottom: .75rem; }
input[type=password] { display: block; box-sizing: border-box; width: 100%; max-width: 36rem; margin-top: .5rem; padding: .7rem; border: 1px solid #64748b; border-radius: .4rem; }
button { font: inherit; cursor: pointer; padding: .6rem 1rem; border: 1px solid #64748b; border-radius: .4rem; }
button[value=approve], button:only-child { background: light-dark(#4338ca, #6366f1); color: white; }
p, li { overflow-wrap: anywhere; }
`;

export function escapeMcpHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[character]!);
}

export function mcpPage(res: Response, title: string, body: string, destinations: string[] = []) {
  res.set({
    "Cache-Control": "no-store",
    "Content-Security-Policy": `default-src 'none'; style-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self' ${destinations.join(" ")}`,
    "Referrer-Policy": "same-origin",
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
  });
  res.type("html").send(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${escapeMcpHtml(title)}</title><link rel="stylesheet" href="/mcp/styles.css"></head><body><header><a href="/">slopgrid</a></header><main><h1>${escapeMcpHtml(title)}</h1>${body}</main></body></html>`);
}

export function validMcpBrowserPost(req: Request, origin: URL, csrf: string | undefined) {
  return req.get("origin") === origin.origin &&
    !["cross-site", "same-site"].includes(req.get("sec-fetch-site") ?? "") &&
    typeof req.body?.csrf === "string" && !!csrf && req.body.csrf === csrf;
}

export function mcpCsrfField(value: string) {
  return `<input type="hidden" name="csrf" value="${escapeMcpHtml(value)}">`;
}
