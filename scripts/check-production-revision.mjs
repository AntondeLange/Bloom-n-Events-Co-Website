import { setTimeout as delay } from "node:timers/promises";

const expected = process.env.GITHUB_SHA;
const urls = (process.env.LIGHTHOUSE_URLS ?? "").trim().split(/\s+/).filter(Boolean);

if (!/^[a-f0-9]{40}$/.test(expected ?? "") || urls.length === 0) {
  throw new Error("Set GITHUB_SHA to a full commit SHA and LIGHTHOUSE_URLS to the audit routes.");
}

const attempts = process.argv.includes("--wait") ? 40 : 1;
for (let attempt = 1; attempt <= attempts; attempt++) {
  const mismatches = (await Promise.all(urls.map(async (url) => {
    try {
      const response = await fetch(url, {
        headers: { "Cache-Control": "no-cache" },
        redirect: "manual",
        signal: AbortSignal.timeout(10000),
      });
      if (!response.ok) return `${url} returned HTTP ${response.status}`;

      const html = await response.text();
      const revision = html.match(/<meta name="deployment-revision" content="([a-f0-9]{40})">/)?.[1];
      return revision === expected ? null : `${url} serves ${revision ?? "no revision marker"}`;
    } catch (error) {
      return `${url} failed: ${error.message}`;
    }
  }))).filter(Boolean);

  if (mismatches.length === 0) {
    console.log(`All audit URLs serve ${expected}.`);
    break;
  }
  const message = `Expected ${expected}. ${mismatches.join(". ")}`;
  if (attempt === attempts) throw new Error(message);
  console.log(message);
  await delay(10000);
}
