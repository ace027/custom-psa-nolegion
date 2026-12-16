// UI review capture. Skipped unless UI_REVIEW_GROUP is set.
// Usage: UI_REVIEW_GROUP=service-desk CHROMIUM_PATH=/opt/pw-browsers/chromium scripts/e2e.sh e2e/ui-review.spec.ts
// Output: <repo>/.triad/ui/review/<group>/<slug>-<width>.png, findings.json and findings.md
import { expect, test, type Page } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { GROUPS, type Capture } from "./ui-review-groups";

const groupName = process.env.UI_REVIEW_GROUP;
const WIDTHS = [1280, 390];
const HEIGHT: Record<number, number> = { 1280: 900, 390: 844 };
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

type Finding = {
  slug: string; width: number; url: string; error?: string;
  consoleErrors: string[]; consoleWarnings: string[]; pageErrors: string[]; failedRequests: string[];
  overflowPx: number; unnamedControls: string[];
};

// Controls (buttons, links, inputs) with no accessible name, as short descriptions.
function unnamedControls(): string[] {
  const out: string[] = [];
  const visible = (el: Element) => {
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== "hidden";
  };
  for (const el of Array.from(document.querySelectorAll<HTMLElement>("button, a[href], input, select, textarea, [role=button], [role=link]"))) {
    if (!visible(el) || (el as HTMLInputElement).type === "hidden") continue;
    const labelledby = (el.getAttribute("aria-labelledby") ?? "").split(/\s+/).map((id) => document.getElementById(id)?.textContent ?? "").join("").trim();
    const labels = Array.from((el as HTMLInputElement).labels ?? []).map((l) => l.textContent ?? "").join("").trim();
    const name = (el.getAttribute("aria-label") ?? "").trim() || labelledby || labels || (el.textContent ?? "").trim() ||
      (el.getAttribute("title") ?? "").trim() || (el.getAttribute("alt") ?? "").trim() ||
      (el.querySelector("img[alt]:not([alt=''])") ? "x" : "") || ((el as HTMLInputElement).type === "submit" ? (el as HTMLInputElement).value : "");
    if (!name) out.push(`${el.tagName.toLowerCase()}${el.id ? "#" + el.id : ""}${el.getAttribute("type") ? `[type=${el.getAttribute("type")}]` : ""}`);
  }
  return out;
}

async function settle(page: Page) {
  await page.waitForLoadState("networkidle").catch(() => {});
  await page.locator("h1, h2").first().waitFor({ timeout: 10_000 });
  // Screenshots wait for loaded content: no skeleton or "Loading…" placeholder may be left.
  await page.locator('[role="status"]:has-text("Loading")').first().waitFor({ state: "detached", timeout: 10_000 }).catch(() => {});
  await expect(page.getByText(/^Loading…?$/)).toHaveCount(0, { timeout: 10_000 }).catch(() => {});
}

async function run(page: Page, c: Capture, width: number, dir: string, f: Finding) {
  if (c.path) await page.goto(c.path);
  await settle(page);
  if (c.open) {
    await page.locator(c.open).first().click();
    await page.waitForURL((u) => u.pathname !== c.path);
    await settle(page);
  }
  const a = c.action;
  if (a?.fill) await page.locator(a.fill[0]).first().fill(a.fill[1]);
  if (a?.click) {
    const tab = page.getByRole("tab", { name: a.click, exact: true });
    const byRole = page.getByRole("button", { name: a.click }).or(page.getByRole("link", { name: a.click }));
    const target = (await tab.count()) > 0 ? tab.first() : (await byRole.count()) > 0 ? byRole.first() : page.getByLabel(a.click).first();
    await target.click({ timeout: 5_000 });
  }
  if (a?.press) await page.keyboard.press(a.press);
  if (a) {
    await page.waitForLoadState("networkidle").catch(() => {});
    await page.waitForTimeout(400);
  }
  f.url = page.url();
  f.overflowPx = await page.evaluate(() => Math.max(0, document.documentElement.scrollWidth - window.innerWidth));
  f.unnamedControls = await page.evaluate(unnamedControls);
  await page.screenshot({ path: path.join(dir, `${c.slug}-${width}.png`), fullPage: true });
}

function markdown(group: string, user: string, rows: Finding[]): string {
  const cell = (xs: string[]) => (xs.length ? xs.length + ": " + xs.slice(0, 3).join("; ").replace(/\|/g, "/").replace(/\s+/g, " ").slice(0, 200) : "0");
  const lines = [
    `# UI review findings: ${group} (${user})`, "",
    "| slug | width | url | console errors | warnings | page errors | failed requests | overflow px | unnamed controls | error |",
    "|---|---|---|---|---|---|---|---|---|---|",
    ...rows.map((r) => `| ${r.slug} | ${r.width} | ${r.url} | ${cell(r.consoleErrors)} | ${cell(r.consoleWarnings)} | ${cell(r.pageErrors)} | ${cell(r.failedRequests)} | ${r.overflowPx} | ${cell(r.unnamedControls)} | ${(r.error ?? "").replace(/\s+/g, " ").replace(/\|/g, "/").slice(0, 160)} |`),
  ];
  return lines.join("\n") + "\n";
}

test.describe("ui review capture", () => {
  test.skip(!groupName, "set UI_REVIEW_GROUP to run");

  test(`capture ${groupName}`, async ({ page }) => {
    test.setTimeout(600_000);
    const group = GROUPS[groupName ?? ""];
    expect(group, `unknown group ${groupName}; known: ${Object.keys(GROUPS).join(", ")}`).toBeTruthy();
    const dir = path.join(root, ".triad/ui/review", groupName!);
    fs.mkdirSync(dir, { recursive: true });
    for (const f of fs.readdirSync(dir)) if (/\.(png|json|md)$/.test(f)) fs.rmSync(path.join(dir, f));

    // Per-capture collectors, reset before each capture.
    let cur: Finding = { slug: "", width: 0, url: "", consoleErrors: [], consoleWarnings: [], pageErrors: [], failedRequests: [], overflowPx: 0, unnamedControls: [] };
    page.on("console", (m) => {
      if (m.type() === "error") cur.consoleErrors.push(m.text());
      else if (m.type() === "warning") cur.consoleWarnings.push(m.text());
    });
    page.on("pageerror", (e) => cur.pageErrors.push(e.message));
    page.on("response", (r) => { if (r.status() >= 400) cur.failedRequests.push(`${r.status()} ${r.request().method()} ${new URL(r.url()).pathname}`); });
    page.on("requestfailed", (r) => cur.failedRequests.push(`failed ${r.method()} ${new URL(r.url()).pathname} ${r.failure()?.errorText ?? ""}`));

    await page.setViewportSize({ width: WIDTHS[0], height: HEIGHT[WIDTHS[0]] });
    await page.goto("/");
    await page.getByLabel("Email").fill(group.user);
    await page.getByRole("button", { name: "Dev login" }).click();
    await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible();

    const rows: Finding[] = [];
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: HEIGHT[width] });
      for (const c of group.captures) {
        if (c.only && c.only !== width) continue;
        cur = { slug: c.slug, width, url: "", consoleErrors: [], consoleWarnings: [], pageErrors: [], failedRequests: [], overflowPx: 0, unnamedControls: [] };
        try {
          await run(page, c, width, dir, cur);
        } catch (e) {
          cur.error = (e as Error).message.split("\n")[0];
          cur.url ||= page.url();
        }
        rows.push(cur);
      }
    }
    fs.writeFileSync(path.join(dir, "findings.json"), JSON.stringify(rows, null, 2));
    fs.writeFileSync(path.join(dir, "findings.md"), markdown(groupName!, group.user, rows));
    expect(rows.some((r) => !r.error), "no capture succeeded").toBe(true);
  });
});
