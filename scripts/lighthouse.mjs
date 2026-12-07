// Runs Lighthouse (mobile + desktop) against a running server and prints category scores.
// Usage: BASE_URL=http://127.0.0.1:3100 CHROME_PATH=/usr/bin/google-chrome node scripts/lighthouse.mjs
import lighthouse from "lighthouse";
import * as chromeLauncher from "chrome-launcher";

const url = process.env.BASE_URL ?? "http://127.0.0.1:3100/";
const chrome = await chromeLauncher.launch({
  chromePath: process.env.CHROME_PATH,
  chromeFlags: ["--headless=new", "--no-sandbox", "--disable-gpu"],
});
const results = {};
for (const formFactor of ["mobile", "desktop"]) {
  const config = formFactor === "desktop"
    ? { extends: "lighthouse:default", settings: { formFactor: "desktop", screenEmulation: { mobile: false, width: 1350, height: 940, deviceScaleFactor: 1, disabled: false }, throttlingMethod: "simulate" } }
    : { extends: "lighthouse:default" };
  const r = await lighthouse(url, { port: chrome.port, output: "json", logLevel: "error" }, config);
  const c = r.lhr.categories;
  results[formFactor] = Object.fromEntries(Object.entries(c).map(([k, v]) => [k, Math.round(v.score * 100)]));
  const a = r.lhr.audits;
  results[formFactor].LCP = a["largest-contentful-paint"].displayValue;
  results[formFactor].TBT = a["total-blocking-time"].displayValue;
  results[formFactor].CLS = a["cumulative-layout-shift"].displayValue;
}
await chrome.kill();
console.log(JSON.stringify(results, null, 2));
