import { spawn } from "node:child_process";
import { mkdir, readFile, rm } from "node:fs/promises";
import { resolve } from "node:path";
import { chromium } from "@playwright/test";

const port = 3210;
const url = `http://127.0.0.1:${port}/`;
const outputDirectory = resolve("lighthouse-results");
const outputPath = resolve(outputDirectory, "mobile-home.json");

const budgets = {
  performance: 0.7,
  accessibility: 0.95,
  "best-practices": 0.9,
  seo: 0.95,
  "largest-contentful-paint": 3500,
  "total-blocking-time": 900,
  "cumulative-layout-shift": 0.1,
  "total-byte-weight": 700 * 1024,
};

async function waitForServer() {
  const deadline = Date.now() + 60_000;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(url);
      if (response.ok) return;
    } catch {
      // The production server is still starting.
    }
    await new Promise((resolveDelay) => setTimeout(resolveDelay, 500));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

function run(command, args, options = {}) {
  return new Promise((resolveRun, rejectRun) => {
    const child = spawn(command, args, { stdio: "inherit", ...options });
    child.on("error", rejectRun);
    child.on("exit", (code) => resolveRun(code ?? 1));
  });
}

function formatMilliseconds(value) {
  return `${Math.round(value)}ms`;
}

await mkdir(outputDirectory, { recursive: true });
await rm(outputPath, { force: true });
const server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(port)], {
  env: { ...process.env, NODE_ENV: "production" },
  stdio: ["ignore", "pipe", "pipe"],
});
server.stdout.on("data", (chunk) => process.stdout.write(`[next] ${chunk}`));
server.stderr.on("data", (chunk) => process.stderr.write(`[next] ${chunk}`));

try {
  await waitForServer();
  const lighthouseExitCode = await run(process.execPath, [
    "node_modules/lighthouse/cli/index.js",
    url,
    "--output=json",
    `--output-path=${outputPath}`,
    "--only-categories=performance,accessibility,best-practices,seo",
    "--chrome-flags=--headless=new --no-sandbox --disable-dev-shm-usage",
    "--quiet",
  ], {
    env: { ...process.env, CHROME_PATH: chromium.executablePath() },
  });

  let report;
  try {
    report = JSON.parse(await readFile(outputPath, "utf8"));
  } catch (error) {
    throw new Error(`Lighthouse exited with code ${lighthouseExitCode} without producing a report.`, { cause: error });
  }
  if (lighthouseExitCode !== 0) {
    console.warn(`Lighthouse exited with code ${lighthouseExitCode} after writing its report; continuing because Windows can temporarily lock Chrome's cleanup directory.`);
  }
  const scores = Object.fromEntries(Object.entries(report.categories).map(([name, category]) => [name, category.score]));
  const metrics = Object.fromEntries([
    "largest-contentful-paint",
    "total-blocking-time",
    "cumulative-layout-shift",
    "total-byte-weight",
  ].map((name) => [name, report.audits[name].numericValue]));

  console.log("\nLighthouse mobile budget");
  console.log(`Performance ${Math.round(scores.performance * 100)} · Accessibility ${Math.round(scores.accessibility * 100)} · Best Practices ${Math.round(scores["best-practices"] * 100)} · SEO ${Math.round(scores.seo * 100)}`);
  console.log(`LCP ${formatMilliseconds(metrics["largest-contentful-paint"])} · TBT ${formatMilliseconds(metrics["total-blocking-time"])} · CLS ${metrics["cumulative-layout-shift"].toFixed(3)} · Transfer ${Math.round(metrics["total-byte-weight"] / 1024)}KiB`);

  const failures = [];
  for (const category of ["performance", "accessibility", "best-practices", "seo"]) {
    if (scores[category] < budgets[category]) failures.push(`${category} score ${scores[category]} is below ${budgets[category]}`);
  }
  for (const audit of ["largest-contentful-paint", "total-blocking-time", "cumulative-layout-shift", "total-byte-weight"]) {
    if (metrics[audit] > budgets[audit]) failures.push(`${audit} ${metrics[audit]} exceeds ${budgets[audit]}`);
  }

  if (failures.length) throw new Error(`Performance budget failed:\n- ${failures.join("\n- ")}`);
  console.log("All Lighthouse budgets passed.");
} finally {
  server.kill();
}
