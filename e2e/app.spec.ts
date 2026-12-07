import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

const WCAG = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

async function axe(page: Page, label: string) {
  const { violations } = await new AxeBuilder({ page }).withTags(WCAG).analyze();
  const summary = violations.map((v) => `${v.id}: ${v.nodes.length} node(s), ${v.help}`);
  expect(summary, `axe violations (${label})`).toEqual([]);
}

async function addApp(page: Page, company: string, role: string, status = "Applied") {
  await page.getByRole("textbox", { name: "Company", exact: true }).fill(company);
  await page.getByRole("textbox", { name: "Role", exact: true }).fill(role);
  await page.getByRole("combobox", { name: "Status", exact: true }).selectOption({ label: status });
  await page.getByRole("button", { name: "Add application" }).click();
  await expect(page.getByRole("heading", { name: `${role} at ${company}` })).toBeVisible();
}

test.beforeEach(async ({ page, request }) => {
  // Start every test from an empty store.
  const { items } = await (await request.get("/api/applications")).json();
  for (const it of items) await request.delete(`/api/applications/${it.id}`);
  await page.goto("/");
});

test("empty state has no WCAG 2.2 AA violations", async ({ page }) => {
  await expect(page.getByRole("heading", { level: 1, name: "Job applications" })).toBeVisible();
  await axe(page, "empty");
});

test("populated list, error summary and dialog have no violations", async ({ page }) => {
  await addApp(page, "Acme", "Software Engineer I", "Interview");
  await addApp(page, "Globex", "Backend Engineer", "Offer");
  await axe(page, "populated");

  await page.getByRole("button", { name: "Add application" }).click(); // empty form -> errors
  await expect(page.locator(".error-summary")).toBeVisible();
  await axe(page, "errors");

  await page.getByRole("button", { name: "Delete Backend Engineer at Globex" }).click();
  await expect(page.getByRole("dialog", { name: "Delete application?" })).toBeVisible();
  await axe(page, "dialog");
});

test("invalid submit moves focus to an error summary that links to fields", async ({ page }) => {
  await page.getByLabel("Job posting link").fill("not a url");
  await page.getByRole("button", { name: "Add application" }).click();
  const summary = page.locator(".error-summary");
  await expect(summary).toBeFocused();
  await expect(summary).toContainText("Company is required");
  await expect(page.getByRole("textbox", { name: "Company", exact: true })).toHaveAttribute("aria-invalid", "true");
  await summary.getByRole("link", { name: "Company is required" }).click();
  await expect(page).toHaveURL(/#.*company$/);
});

test("full flow works with the keyboard only", async ({ page }) => {
  await page.keyboard.press("Tab");
  const skip = page.getByRole("link", { name: "Skip to main content" });
  await expect(skip).toBeFocused();
  await page.keyboard.press("Enter");

  await page.getByRole("textbox", { name: "Company", exact: true }).focus();
  await page.keyboard.type("Initech");
  await page.keyboard.press("Tab");
  await page.keyboard.type("Platform Engineer");
  await page.keyboard.press("Enter"); // submit from text field
  await expect(page.getByRole("heading", { name: "Platform Engineer at Initech" })).toBeVisible();
  await expect(page.getByRole("status")).toHaveText("Added Platform Engineer at Initech.");
  await expect(page.getByRole("textbox", { name: "Company", exact: true })).toBeFocused();

  const status = page.getByLabel("Status for Platform Engineer at Initech");
  await status.focus();
  await status.selectOption("screening");
  await expect(page.getByRole("status")).toHaveText("Initech moved to Screening.");

  await page.getByRole("button", { name: "Delete Platform Engineer at Initech" }).focus();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("button", { name: "Cancel" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();

  await page.getByRole("button", { name: "Delete Platform Engineer at Initech" }).focus();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "Platform Engineer at Initech" })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Your applications" })).toBeFocused();
});

test("filters and search announce result counts", async ({ page }) => {
  await addApp(page, "Acme", "Frontend Dev", "Applied");
  await addApp(page, "Globex", "Backend Dev", "Rejected");
  await page.getByRole("button", { name: "Rejected", pressed: false }).click();
  await expect(page.getByRole("button", { name: "Rejected" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("status")).toHaveText("1 application shown");
  await expect(page.getByRole("heading", { name: "Backend Dev at Globex" })).toBeVisible();
  await page.getByRole("button", { name: "All" }).click();
  await page.getByLabel("Search company or role").fill("front");
  await expect(page.getByRole("heading", { name: "Frontend Dev at Acme" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Backend Dev at Globex" })).toHaveCount(0);
});

test("layout fits the viewport and touch targets are at least 44px", async ({ page }) => {
  await addApp(page, "Umbrella", "Mobile Engineer");
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  const small = await page.$$eval("button, select, input, a.btn", (els) =>
    els
      .filter((e) => (e as HTMLElement).offsetParent !== null)
      .map((e) => ({ t: e.textContent?.trim() || e.getAttribute("name") || e.tagName, h: e.getBoundingClientRect().height }))
      .filter((r) => r.h < 44),
  );
  expect(small).toEqual([]);
});

test("data created via the API is server-rendered after a reload", async ({ page, request }) => {
  const res = await request.post("/api/applications", { data: { company: "Hooli", role: "SRE I", status: "offer" } });
  expect(res.status()).toBe(201);
  await page.reload();
  await expect(page.getByRole("heading", { name: "SRE I at Hooli" })).toBeVisible();
  await expect(page.locator('[data-status="offer"] dd')).toHaveText("1");
});
