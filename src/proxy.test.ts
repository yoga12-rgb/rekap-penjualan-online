import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { config } from "./proxy";

function collectRouteFiles(dir: string): string[] {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...collectRouteFiles(fullPath));
    } else if (entry.name === "route.ts") {
      files.push(fullPath);
    }
  }
  return files;
}

describe("proxy matcher & API auth invariants", () => {
  const matcherSource = config.matcher[0];
  const matcherRegex = new RegExp(`^${matcherSource}$`);

  it("excludes API routes and static PWA assets from proxy middleware", () => {
    const excluded = [
      "/api/presence",
      "/.well-known/vercel/flags",
      "/api/reports/matrix",
      "/api/transactions/orders",
      "/api/dashboard/export",
      "/api/product-statements/evidence/123",
      "/api/product-statements/123/signatures",
      "/api/product-statements/google-review-preview",
      "/_next/static/chunk.js",
      "/manifest.json",
      "/sw.js",
      "/icons/icon-192.png",
    ];

    for (const route of excluded) {
      expect(matcherRegex.test(route), `expected excluded: ${route}`).toBe(false);
    }
  });

  it("keeps app and auth pages protected by proxy middleware", () => {
    const included = [
      "/",
      "/login",
      "/dashboard",
      "/transactions",
      "/statements",
      "/masters/users",
    ];

    for (const route of included) {
      expect(matcherRegex.test(route), `expected included: ${route}`).toBe(true);
    }
  });

  it("ensures every API route handler enforces auth independently", () => {
    const apiDir = path.resolve(process.cwd(), "src/app/api");
    const routeFiles = collectRouteFiles(apiDir);

    expect(routeFiles.length).toBeGreaterThan(0);

    for (const file of routeFiles) {
      const content = fs.readFileSync(file, "utf8");
      const hasImport =
        /import\s+\{[^}]*\b(getProfile|getVerifiedUserId)\b[^}]*\}\s+from\s+["']@\/lib\/auth["']/.test(
          content,
        );
      const hasCall = /\bawait\s+(getProfile|getVerifiedUserId)\s*\(\s*\)/.test(
        content,
      );
      expect(hasImport, `missing auth import in ${file}`).toBe(true);
      expect(hasCall, `missing auth call in ${file}`).toBe(true);
    }
  });
});
