import { test, expect, type Page } from "@playwright/test";
import Database from "better-sqlite3";
import { execSync } from "child_process";
import path from "path";

const PASSWORD = process.env.BLOOD_BOWL_KEY ?? "";
const TEST_DB = path.join(process.cwd(), "data", "test.db");

test.beforeEach(() => {
  const db = new Database(TEST_DB);
  db.prepare("DELETE FROM games").run();
  db.close();
  execSync("node scripts/seed-test.js", { env: { ...process.env, DB_PATH: TEST_DB } });
});

// --- UI helper ---

async function addGame(page: Page, opponentName: string) {
  await page.goto("/blood-bowl/add");
  await page.getByLabel("Date").fill("2026-03-21");
  await page.getByLabel("Opponent name").fill(opponentName);
  await page.getByLabel("My race").selectOption({ label: "Orc" });
  await page.getByLabel("Opponent race").selectOption({ label: "Human" });
  await page.getByLabel("Result").selectOption("W");
  await page.getByLabel("Score for").fill("2");
  await page.getByLabel("Score against").fill("1");
  await page.getByLabel("Platform").selectOption({ label: "Blood Bowl 3" });
  await page.getByLabel("Format").selectOption({ label: "league" });
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Add game" }).click();
  await expect(page).toHaveURL("/blood-bowl/");
}

// --- CRUD ---

test("add a game", async ({ page }) => {
  const name = `Add-Test-${Date.now()}`;
  await addGame(page, name);
  await expect(page.getByRole("table", { name: "Games" })).toContainText(name);
});

test("edit a game", async ({ page }) => {
  const name = `Edit-Test-${Date.now()}`;
  const editedName = `Edited-${Date.now()}`;
  await addGame(page, name);

  const row = page.getByRole("table", { name: "Games" }).getByRole("row").filter({ hasText: name });
  await row.getByRole("link", { name: "Edit", exact: true }).click();
  await expect(page).toHaveURL(/\/blood-bowl\/edit/);

  await page.getByLabel("Opponent name").fill(editedName);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Save changes" }).click();

  await expect(page).toHaveURL("/blood-bowl/");
  await expect(page.getByRole("table", { name: "Games" })).toContainText(editedName);
  await expect(page.getByRole("table", { name: "Games" })).not.toContainText(name);
});

test("delete a game", async ({ page }) => {
  const name = `Delete-Test-${Date.now()}`;
  await addGame(page, name);

  const row = page.getByRole("table", { name: "Games" }).getByRole("row").filter({ hasText: name });
  await row.getByRole("link", { name: "Delete", exact: true }).click();
  await expect(page).toHaveURL(/\/blood-bowl\/delete/);

  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Delete" }).click();

  await expect(page).toHaveURL("/blood-bowl/");
  await expect(page.getByRole("main")).not.toContainText(name);
});

// --- W/D/L ordering ---

test("stats card shows results in W/D/L order", async ({ page }) => {
  // Seed contains Seed W Game, Seed D Game, Seed L Game
  await page.goto("/blood-bowl");
  const text = (await page.locator(".overall").textContent()) ?? "";
  expect(text.indexOf("W")).toBeLessThan(text.indexOf("D"));
  expect(text.indexOf("D")).toBeLessThan(text.indexOf("L"));
});

// --- Add game link position ---

test("add game link appears above the game table", async ({ page }) => {
  await page.goto("/blood-bowl");
  const linkY = (await page.getByRole("link", { name: "+ Add game" }).boundingBox())!.y;
  const tableY = (await page.getByRole("table", { name: "Games" }).boundingBox())!.y;
  expect(linkY).toBeLessThan(tableY);
});

// --- Pagination (13 seeded games: 10 on page 1, 3 on page 2) ---

test("shows 10 games per page", async ({ page }) => {
  await page.goto("/blood-bowl");
  const rows = page.getByRole("table", { name: "Games" }).getByRole("row");
  await expect(rows).toHaveCount(11); // 1 header + 10 data rows
});

test("next link navigates to page 2", async ({ page }) => {
  await page.goto("/blood-bowl");
  await page.getByRole("link", { name: /Next/ }).click();
  await expect(page).toHaveURL(/page=2/);
  const rows = page.getByRole("table", { name: "Games" }).getByRole("row");
  await expect(rows).toHaveCount(4); // 1 header + 3 games
});

test("prev link navigates back to page 1", async ({ page }) => {
  await page.goto("/blood-bowl?page=2");
  await page.getByRole("link", { name: /Prev/ }).click();
  await expect(page).toHaveURL(/page=1/);
  const rows = page.getByRole("table", { name: "Games" }).getByRole("row");
  await expect(rows).toHaveCount(11); // 1 header + 10 data rows
});

test("prev is disabled on page 1", async ({ page }) => {
  await page.goto("/blood-bowl");
  await expect(page.getByRole("link", { name: /Prev/ })).not.toBeVisible();
  await expect(page.locator(".disabled", { hasText: "Prev" })).toBeVisible();
});

test("next is disabled on the last page", async ({ page }) => {
  await page.goto("/blood-bowl?page=2");
  await expect(page.getByRole("link", { name: /Next/ })).not.toBeVisible();
  await expect(page.locator(".disabled", { hasText: "Next" })).toBeVisible();
});

// --- Filters (use seed data directly) ---

test("platform filter narrows results", async ({ page }) => {
  await page.goto("/blood-bowl");
  await page.getByLabel("Platform").selectOption("Blood Bowl 3");
  await page.getByRole("button", { name: "Filter" }).click();
  const table = page.getByRole("table", { name: "Games" });
  await expect(table).toContainText("BB3 Extra 5");
  await expect(table).not.toContainText("Fumbbl Game");
});

test("format filter narrows results", async ({ page }) => {
  await page.goto("/blood-bowl");
  await page.getByLabel("Format").selectOption("league");
  await page.getByRole("button", { name: "Filter" }).click();
  const table = page.getByRole("table", { name: "Games" });
  await expect(table).toContainText("BB3 Extra 5");
  await expect(table).not.toContainText("Ladder Game");
});

test("my race filter narrows results", async ({ page }) => {
  await page.goto("/blood-bowl");
  await page.getByLabel("My Race").selectOption("Orc");
  await page.getByRole("button", { name: "Filter" }).click();
  const table = page.getByRole("table", { name: "Games" });
  await expect(table).toContainText("BB3 Extra 5");
  await expect(table).not.toContainText("Dwarf Game");
});

test("opponent race filter narrows results", async ({ page }) => {
  await page.goto("/blood-bowl");
  await page.getByLabel("Opponent Race").selectOption("Human");
  await page.getByRole("button", { name: "Filter" }).click();
  const table = page.getByRole("table", { name: "Games" });
  await expect(table).toContainText("BB3 Extra 5");
  await expect(table).not.toContainText("Skaven Game");
});

test("clear link resets all filters", async ({ page }) => {
  await page.goto("/blood-bowl");
  await page.getByLabel("Platform").selectOption("Blood Bowl 3");
  await page.getByRole("button", { name: "Filter" }).click();
  await page.getByRole("link", { name: "Clear" }).click();
  await expect(page).toHaveURL("/blood-bowl");
});

test("filters are preserved in pagination links", async ({ page }) => {
  // 11 seeded BB3 games trigger a second page when filtering by platform
  await page.goto("/blood-bowl");
  await page.getByLabel("Platform").selectOption("Blood Bowl 3");
  await page.getByRole("button", { name: "Filter" }).click();
  const nextHref = await page.getByRole("link", { name: /Next/ }).getAttribute("href");
  expect(nextHref).toContain("platform=Blood+Bowl+3");
});

// --- Coach filter ---

test("coach search box narrows results to that coach", async ({ page }) => {
  await page.goto("/blood-bowl");
  await page.getByLabel("Coach").fill("Dwarf Game");
  await page.getByRole("button", { name: "Filter" }).click();
  const table = page.getByRole("table", { name: "Games" });
  await expect(table).toContainText("Dwarf Game");
  await expect(table).not.toContainText("Skaven Game");
});

test("partial coach search matches every coach containing the text", async ({ page }) => {
  await page.goto("/blood-bowl");
  await page.getByLabel("Coach").fill("BB3 Extra");
  await page.getByRole("button", { name: "Filter" }).click();
  const rows = page.getByRole("table", { name: "Games" }).getByRole("row");
  await expect(rows).toHaveCount(6); // 1 header + BB3 Extra 1-5
});

test("coach names are offered as autocomplete options", async ({ page }) => {
  await page.goto("/blood-bowl");
  const values = await page
    .locator("#coach-options option")
    .evaluateAll((opts) => opts.map((o) => (o as HTMLOptionElement).value));
  expect(values).toContain("Dwarf Game");
  expect(values).toContain("Skaven Game");
});

test("clicking a coach in the table filters down to that coach only", async ({ page }) => {
  await page.goto("/blood-bowl");
  await page
    .getByRole("table", { name: "Games" })
    .getByRole("link", { name: "Skaven Game" })
    .click();
  await expect(page).toHaveURL(/coach=Skaven%20Game/);
  const rows = page.getByRole("table", { name: "Games" }).getByRole("row");
  await expect(rows).toHaveCount(2); // 1 header + 1 game
});

test("clicking a coach drops the other active filters", async ({ page }) => {
  await page.goto("/blood-bowl?platform=Fumbbl");
  await page
    .getByRole("table", { name: "Games" })
    .getByRole("link", { name: "Fumbbl Game" })
    .click();
  await expect(page).not.toHaveURL(/platform=/);
  await expect(page.getByLabel("Platform")).toHaveValue("");
});

test("record heading names the coach when one coach is in view", async ({ page }) => {
  await page.goto("/blood-bowl?coach=Skaven%20Game");
  await expect(page.getByRole("heading", { name: "Record vs Skaven Game" })).toBeVisible();
});

test("coach filter is preserved in pagination links", async ({ page }) => {
  // Every seeded coach name contains "a", so the partial match spans both pages
  await page.goto("/blood-bowl");
  await page.getByLabel("Coach").fill("a");
  await page.getByRole("button", { name: "Filter" }).click();
  const nextHref = await page.getByRole("link", { name: /Next/ }).getAttribute("href");
  expect(nextHref).toContain("coach=a");
});

// --- Format options scoped to platform ---

test("selecting a platform updates format options to match", async ({ page }) => {
  await page.goto("/blood-bowl");
  await page.getByLabel("Platform").selectOption("tabletop");
  const labels = await page.getByLabel("Format").locator("option").allTextContents();
  expect(labels).toContain("tournament");
  expect(labels).not.toContain("ladder"); // ladder is BB3/Fumbbl/WHBB only
});

test("add form: WHBB offers the BB3 formats plus rumble", async ({ page }) => {
  await page.goto("/blood-bowl/add");
  await page.getByLabel("Platform").selectOption({ label: "WHBB" });
  const labels = await page.getByLabel("Format").locator("option").allTextContents();
  for (const f of ["league", "ladder", "resurrection", "community event", "friendly", "rumble"]) {
    expect(labels).toContain(f);
  }
  expect(labels).not.toContain("tournament");
});

test("add form: rumble is only offered for WHBB", async ({ page }) => {
  await page.goto("/blood-bowl/add");
  await page.getByLabel("Platform").selectOption({ label: "Blood Bowl 3" });
  const labels = await page.getByLabel("Format").locator("option").allTextContents();
  expect(labels).not.toContain("rumble");
});

test("format dropdown shows all options when no platform is selected", async ({ page }) => {
  await page.goto("/blood-bowl");
  const labels = await page.getByLabel("Format").locator("option").allTextContents();
  expect(labels).toContain("league");
  expect(labels).toContain("tournament");
});
