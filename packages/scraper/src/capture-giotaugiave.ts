// Captures the Vietnam Railways "giờ tàu giá vé" North-South timetable.
// The Blazor SPA loads GET /api/banggiotau/{L|C} (L = Hà Nội→Sài Gòn odd trains, C = Sài Gòn→Hà Nội even trains).
// Raw responses are saved verbatim; per-train files are pure filters of those responses.
import { chromium } from "playwright";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

// Relative paths (including $OUT) anchor at the repo root, never at cwd.
const ROOT = fileURLToPath(new URL("../../../", import.meta.url));
const OUT = resolve(ROOT, process.env.OUT ?? "data/raw/giotaugiave");
const BASE = "https://giotaugiave.dsvn.vn";
mkdirSync(OUT, { recursive: true });
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

type Row = { maGa: string; tenGa: string; km: number; gioTaus: Record<string, unknown> };
type Resp = { chieu: string; macTaus: string[]; rows: Row[] };

const browser = await chromium.launch();
const page = await browser.newPage();
const seen: { url: string; method: string; status: number }[] = [];
page.on("response", (res) => {
  const t = res.request().resourceType();
  if (t === "xhr" || t === "fetch") seen.push({ url: res.url(), method: res.request().method(), status: res.status() });
});
await page.goto(BASE + "/", { waitUntil: "networkidle" });
await sleep(2000);
writeFileSync(`${OUT}/_page-text.txt`, await page.innerText("body"));
writeFileSync(`${OUT}/_observed-requests.json`, JSON.stringify(seen.filter((s) => s.url.includes("/api/") || s.url.endsWith("appsettings.json")), null, 2));

for (const dir of ["L", "C"]) {
  const r = await page.request.get(`${BASE}/api/banggiotau/${dir}`);
  const text = await r.text();
  writeFileSync(`${OUT}/banggiotau-${dir}.json`, text);
  const j = JSON.parse(text) as Resp;
  for (const train of j.macTaus) {
    const stops = j.rows
      .filter((row) => row.gioTaus[train])
      .map((row) => ({ maGa: row.maGa, tenGa: row.tenGa, km: row.km, ...(row.gioTaus[train] as object) }));
    writeFileSync(`${OUT}/${train}.json`, JSON.stringify({ source: `${BASE}/api/banggiotau/${dir}`, train, chieu: j.chieu, stops }, null, 2));
  }
  await sleep(1000);
}
const s = await page.request.get(`${BASE}/appsettings.json`);
writeFileSync(`${OUT}/_appsettings.json`, await s.text());
await browser.close();
