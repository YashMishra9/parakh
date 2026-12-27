import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import { APP_NAME } from "../shared/config.js";
import { buildTargetPlan } from "./analysis.js";
import { getRating, getSubmissions, getUser, initCache } from "./cache.js";
import { renderCardPng } from "./card.js";
import { buildDigest } from "./digest.js";
import {
  getFreshCachedAnalysis,
  getJob,
  mapAnalysisError,
  startOrGetJob,
  waitForJob,
} from "./jobs.js";

const SYNC_ANALYZE_TIMEOUT_MS = 60_000;

const app = express();
app.use(express.json());

app.get("/healthz", (_req, res) => {
  res.json({ ok: true });
});

app.post("/api/analyze", (req, res) => {
  const rawHandle =
    req.body && typeof req.body === "object"
      ? (req.body as { handle?: unknown }).handle
      : undefined;
  const handle = typeof rawHandle === "string" ? rawHandle.trim() : "";

  if (!handle) {
    res.status(400).json({ error: { code: "INVALID_HANDLE" } });
    return;
  }

  const warm = getFreshCachedAnalysis(handle);
  if (warm) {
    res.json({ jobId: "cached", result: warm });
    return;
  }

  const { jobId } = startOrGetJob(handle);
  res.json({ jobId });
});

app.get("/api/jobs/:id", (req, res) => {
  const job = getJob(req.params.id);
  if (!job) {
    res.status(404).json({ error: { code: "JOB_NOT_FOUND" } });
    return;
  }
  res.json(job);
});

app.get("/api/analyze/:handle", async (req, res) => {
  const handle = req.params.handle.trim();
  if (!handle) {
    res.status(400).json({ error: { code: "INVALID_HANDLE" } });
    return;
  }

  try {
    const { jobId } = startOrGetJob(handle);
    const outcome = await waitForJob(jobId, SYNC_ANALYZE_TIMEOUT_MS);
    if (outcome.kind === "done") {
      res.json(outcome.result);
      return;
    }
    if (outcome.kind === "error") {
      res.status(outcome.mapped.status).json(outcome.mapped.body);
      return;
    }
    res.status(503).json({ code: "FETCH_FAILED" });
  } catch (err) {
    const mapped = mapAnalysisError(err);
    res.status(mapped.status).json(mapped.body);
  }
});

app.get("/api/target/:handle", async (req, res) => {
  const handle = req.params.handle.trim();
  const ratingParam = typeof req.query.rating === "string" ? req.query.rating.trim() : "";
  const targetRating = Number(ratingParam);

  if (!handle) {
    res.status(400).json({ error: { code: "INVALID_HANDLE" } });
    return;
  }
  if (!Number.isInteger(targetRating) || targetRating < 800) {
    res.status(400).json({ error: { code: "INVALID_RATING" } });
    return;
  }
  if (targetRating > 4000) {
    res.status(400).json({ error: { code: "ABOVE_MAX_RATING" } });
    return;
  }

  try {
    const [userRes, subsRes, ratingRes] = await Promise.all([
      getUser(handle),
      getSubmissions(handle),
      getRating(handle),
    ]);
    const digest = buildDigest(subsRes.payload, userRes.payload.rating ?? null);
    const plan = buildTargetPlan(
      digest,
      userRes.payload,
      targetRating,
      ratingRes.payload,
    );
    res.json(plan);
  } catch (err) {
    const mapped = mapAnalysisError(err);
    res.status(mapped.status).json(mapped.body);
  }
});

app.get("/api/card/:handle.png", async (req, res) => {
  const handle = req.params.handle.trim();
  const format = req.query.format === "og" ? "og" : "card";

  if (!handle) {
    res.status(400).json({ error: { code: "INVALID_HANDLE" } });
    return;
  }

  try {
    const { jobId } = startOrGetJob(handle);
    const outcome = await waitForJob(jobId, SYNC_ANALYZE_TIMEOUT_MS);
    if (outcome.kind === "error") {
      res.status(outcome.mapped.status).json(outcome.mapped.body);
      return;
    }
    if (outcome.kind === "timeout") {
      res.status(503).json({ code: "FETCH_FAILED" });
      return;
    }

    const host = req.get("host");
    const encodedHandle = encodeURIComponent(outcome.result.user.handle);
    const shareLink = host
      ? `${host}/?handle=${encodedHandle}`
      : `${APP_NAME.toLowerCase()} \u00b7 ?handle=${encodedHandle}`;
    const png = await renderCardPng(outcome.result, format, shareLink);
    res.setHeader("Content-Type", "image/png");
    res.setHeader("Cache-Control", "public, max-age=1800");
    res.send(png);
  } catch (err) {
    const mapped = mapAnalysisError(err);
    res.status(mapped.status).json(mapped.body);
  }
});

function escapeAttr(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

const isProduction = process.env.NODE_ENV === "production";
const port = Number(process.env.PORT ?? (isProduction ? 8080 : 3000));

if (isProduction) {
  const currentDir = path.dirname(fileURLToPath(import.meta.url));
  const webDist = path.resolve(currentDir, "../../web/dist");
  const indexPath = path.join(webDist, "index.html");
  if (fs.existsSync(webDist) && fs.existsSync(indexPath)) {
    const baseHtml = fs.readFileSync(indexPath, "utf8");
    app.use(express.static(webDist, { index: false }));
    const injectOg = (handle: string): string => {
      const safeHandle = escapeAttr(handle);
      const ogImage = `/api/card/${encodeURIComponent(handle)}.png?format=og`;
      const meta = [
        `<meta property="og:title" content="${safeHandle} \u2014 ${escapeAttr(APP_NAME)}" />`,
        `<meta property="og:image" content="${escapeAttr(ogImage)}" />`,
        `<meta property="og:image:width" content="1200" />`,
        `<meta property="og:image:height" content="630" />`,
        `<meta name="twitter:card" content="summary_large_image" />`,
        `<meta name="twitter:image" content="${escapeAttr(ogImage)}" />`,
      ].join("\n    ");
      return baseHtml.replace("</head>", `    ${meta}\n  </head>`);
    };

    app.get("/", (req, res) => {
      const handle = typeof req.query.handle === "string" ? req.query.handle.trim() : "";
      if (handle) {
        res.setHeader("Content-Type", "text/html; charset=utf-8");
        res.send(injectOg(handle));
        return;
      }
      res.sendFile(indexPath);
    });
    app.get("/h/:handle", (req, res) => {
      const handle = req.params.handle.trim();
      res.setHeader("Content-Type", "text/html; charset=utf-8");
      res.send(injectOg(handle));
    });
    app.get("*", (_req, res) => {
      res.sendFile(indexPath);
    });
  }
}

const cachePath = initCache();
console.log(`cache ready at ${cachePath}`);

app.listen(port, "0.0.0.0", () => {
  console.log(`server listening on 0.0.0.0:${port}`);
});
