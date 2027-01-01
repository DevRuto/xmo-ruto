import fs from "node:fs";
import path from "node:path";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import type { AppContext } from "./bootstrap";
import { registerAndroidRoutes } from "./routes/android";
import { registerAuthRoutes } from "./routes/auth";
import { registerKeyRoutes } from "./routes/keys";
import { registerLibraryRoutes } from "./routes/library";
import { registerMediaRoutes } from "./routes/media";
import { registerMisakaRoutes } from "./routes/misaka";
import { registerPendingRoutes } from "./routes/pending";
import { registerShowRoutes } from "./routes/shows";
import { registerSystemRoutes } from "./routes/system";
import { registerTaxonomyRoutes } from "./routes/taxonomy";
import { registerTrashRoutes } from "./routes/trash";
import { registerUploadRoutes } from "./routes/uploads";
import { registerVideoRoutes } from "./routes/videos";

const WEB_MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".map": "application/json",
  ".txt": "text/plain; charset=utf-8",
};

async function serveWeb(req: Request, webDir: string): Promise<Response> {
  if (req.method !== "GET" && req.method !== "HEAD") {
    return Response.json({ error: "Method not allowed" }, { status: 405 });
  }
  const indexFile = path.join(webDir, "index.html");
  if (!fs.existsSync(indexFile)) {
    return Response.json(
      {
        error:
          "Web UI is not built. Run `npm run build` for production or use the Vite dev server on port 5173.",
      },
      { status: 404 },
    );
  }
  let rel = "/";
  try {
    rel = decodeURIComponent(new URL(req.url).pathname);
  } catch {
    rel = "/";
  }
  if (rel === "/") rel = "/index.html";
  const candidate = path.resolve(webDir, `.${rel.startsWith("/") ? rel : `/${rel}`}`);
  const inside = candidate === webDir || candidate.startsWith(webDir + path.sep);
  let fileToServe = indexFile;
  if (inside) {
    try {
      const stat = await fs.promises.stat(candidate);
      if (stat.isFile()) fileToServe = candidate;
    } catch {
      // SPA fallback
    }
  }
  const ext = path.extname(fileToServe).toLowerCase();
  const headers: Record<string, string> = {
    "Content-Type": WEB_MIME[ext] ?? "application/octet-stream",
  };
  if (fileToServe.includes(`${path.sep}assets${path.sep}`)) {
    headers["Cache-Control"] = "public, max-age=31536000, immutable";
  } else {
    headers["Cache-Control"] = "no-cache";
  }
  if (req.method === "HEAD") return new Response(null, { status: 200, headers });
  const buf = await fs.promises.readFile(fileToServe);
  headers["Content-Length"] = String(buf.length);
  return new Response(new Uint8Array(buf), { status: 200, headers });
}

export function createApp(ctx: AppContext): Hono {
  const app = new Hono();

  app.onError((err, c) => {
    if (err instanceof HTTPException) {
      return c.json({ error: err.message || "Request failed" }, err.status as any);
    }
    ctx.log.error("unhandled error:", err);
    return c.json({ error: "Internal server error" }, 500);
  });

  registerAuthRoutes(app, ctx);
  registerKeyRoutes(app, ctx);
  registerSystemRoutes(app, ctx);
  registerLibraryRoutes(app, ctx);
  registerUploadRoutes(app, ctx);
  registerPendingRoutes(app, ctx);
  registerVideoRoutes(app, ctx);
  registerTrashRoutes(app, ctx);
  registerTaxonomyRoutes(app, ctx);
  registerShowRoutes(app, ctx);
  registerMediaRoutes(app, ctx);
  registerMisakaRoutes(app, ctx);
  registerAndroidRoutes(app, ctx);

  app.notFound(async (c) => {
    if (c.req.path.startsWith("/api/")) {
      return c.json({ error: "Not found" }, 404);
    }
    return serveWeb(c.req.raw, ctx.config.webDir);
  });

  return app;
}
