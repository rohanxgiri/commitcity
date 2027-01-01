import { readFile } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { dateSpan } from "../../../src/data.ts";
import { renderSvg } from "../../../src/render.ts";
import { decode as decodeGif } from "../../../test/support/gif-decoder.ts";

const UNCONFIGURED = "http://127.0.0.1:3213";

/** Answers the API in the browser. Each date's count is its day of the month, so results are checkable. */
async function mockApi(page: Page, respond?: (url: URL) => { status: number; json: unknown } | undefined) {
  const calls: URL[] = [];
  await page.route("**/api/commits?*", async (route) => {
    const url = new URL(route.request().url());
    calls.push(url);
    const custom = respond?.(url);
    if (custom) return route.fulfill(custom);
    const q = url.searchParams;
    const days = dateSpan(q.get("from")!, q.get("to")!).map((date) => ({ date, commits: Number(date.slice(8)) }));
    return route.fulfill({ json: { username: q.get("username"), note: "public repositories", days } });
  });
  return calls;
}
const city = (page: Page) => page.locator(".skyline > div[aria-hidden] > svg:not([data-leaving]):visible");
/** The finished city appears only once the page is interactive, which slower engines reach later. */
const finished = (page: Page) => expect.poll(() => city(page).evaluate((e) => e.querySelectorAll("path").length)).toBeGreaterThan(30);
const noOverflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

test("landing page leads into the Studio", async ({ page }) => {
  await mockApi(page);
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Your commits, drawn as a city");
  await expect(city(page)).toContainText("Demo data / @demo");
  await page.getByLabel("GitHub username").fill("octocat");
  await page.getByRole("button", { name: "Build my city" }).click();
  await expect(page).toHaveURL(/\/studio\?username=octocat/);
  await expect(city(page)).toContainText("@octocat");
});

test("landing city follows the page theme until one is chosen", async ({ browser }) => {
  const page = await browser.newPage({ colorScheme: "light", reducedMotion: "reduce" });
  await page.goto("http://127.0.0.1:3212/");
  await expect(page.getByRole("radio", { name: "Paper" })).toBeChecked();
  await expect(city(page).locator("title")).toContainText("Paper");
  await page.getByRole("button", { name: "Switch between light and dark" }).click();
  await expect(city(page).locator("title")).toContainText("Graphite");
  await page.getByText("Terminal", { exact: true }).click();
  await expect(city(page).locator("title")).toContainText("Terminal");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.close();
});

test("a shared link opens exactly that city, drawn by the engine", async ({ page }) => {
  await mockApi(page);
  await page.goto("/studio?username=octocat&theme=paper&from=2026-12-10&to=2026-12-25&scale=linear&stats=0");
  await expect(city(page)).toContainText("16 DAYS · LINEAR SCALE");
  await finished(page);
  const days = dateSpan("2026-12-10", "2026-12-25").map((date) => ({ date, commits: Number(date.slice(8)) }));
  const expected = renderSvg({ username: "octocat", source: "github", note: "public repositories", days }, "paper", "linear", 1, { showStats: false });
  const paths = (svg: string) => [...svg.matchAll(/ d="([^"]+)"/g)].map((m) => m[1]);
  expect(paths(await city(page).evaluate((e) => e.outerHTML))).toEqual(paths(expected));
});

test("controls update the city and the address, and a reload restores them", async ({ page }) => {
  const calls = await mockApi(page);
  await page.goto("/studio?username=octocat");
  await expect(city(page)).toContainText("30 DAYS");
  await page.getByRole("group", { name: "Theme", exact: true }).getByText("Terminal").click();
  await expect(city(page).locator("title")).toContainText("Terminal");
  await page.getByText("Linear", { exact: true }).click();
  await page.getByLabel("Commit counts").uncheck();
  await page.getByLabel("Construction animation").uncheck();
  await expect(page.getByRole("slider", { name: /Duration/ })).toBeDisabled();
  expect(calls.length).toBe(1); // restyling never refetches
  await page.getByText("Month", { exact: true }).click();
  await page.getByLabel("Year").selectOption("2024");
  await page.getByLabel("Month", { exact: true }).last().selectOption({ label: "February" });
  await expect(city(page)).toContainText("Feb 1 – Feb 29, 2024");
  await expect(page).toHaveURL(/theme=terminal&month=2024-02&scale=linear&animate=0&counts=0/);
  await page.reload();
  await expect(city(page)).toContainText("Feb 1 – Feb 29, 2024");
  await expect(city(page).locator("title")).toContainText("Terminal");
  await expect(page.getByLabel("Commit counts")).not.toBeChecked();
});

test("custom dates are validated and the last valid city stays", async ({ page }) => {
  await page.goto("/studio?from=2026-12-10&to=2026-12-25");
  await finished(page);
  await expect(city(page)).toContainText("Dec 10 – Dec 25, 2026");
  await page.getByLabel("Start").fill("2026-12-28");
  await expect(page.getByText("The start date must be on or before the end date.")).toBeVisible();
  await expect(city(page)).toContainText("Dec 10 – Dec 25, 2026");
  await page.getByLabel("Start").fill("2025-12-28");
  await expect(page.getByText(/covers at most 90/)).toBeVisible();
  await page.getByLabel("Start").fill("2026-12-20");
  await expect(city(page)).toContainText("Dec 20 – Dec 25, 2026");
});

test("days are readable by mouse and by keyboard", async ({ page }) => {
  await page.goto("/studio?from=2026-12-02&to=2026-12-31");
  await finished(page);
  const slider = page.getByRole("slider", { name: "Explore the city day by day" });
  await slider.focus();
  await page.keyboard.press("Home");
  await page.keyboard.press("ArrowRight");
  const details = page.getByTestId("day-details");
  await expect(details).toHaveText("6 commitsDecember 3, 2026");
  await expect(slider).toHaveAttribute("aria-valuetext", "December 3, 2026: 6 commits");
  await page.keyboard.press("Escape");
  await expect(details).toHaveCount(0);
  const box = (await slider.boundingBox())!;
  // December 7 is the sixth of 30 plots and holds the 50-commit peak.
  await page.mouse.move(box.x + box.width * (46 + 830 / 30 * 5.5) / 900, box.y + box.height * 0.5);
  await expect(details).toHaveText("50 commitsDecember 7, 2026");
});

test("rapid changes send one request, and stale answers never win", async ({ page }) => {
  const calls = await mockApi(page);
  await page.goto("/studio?username=octocat");
  await expect(city(page)).toContainText("30 DAYS");
  for (const days of ["14 days", "60 days", "90 days"]) await page.getByRole("group", { name: "Number of days" }).getByText(days).click();
  await expect(city(page)).toContainText("90 DAYS");
  expect(calls.length).toBe(2);
  await page.getByRole("group", { name: "Number of days" }).getByText("30 days").click();
  await expect(city(page)).toContainText("30 DAYS");
  expect(calls.length).toBe(2); // already loaded
});

for (const [code, status, title] of [
  ["not_found", 404, "No such GitHub user"], ["incomplete", 502, "GitHub returned an incomplete history"],
  ["rate_limited", 503, "GitHub’s hourly limit is reached"], ["too_many_requests", 429, "Too many lookups"],
] as const) {
  test(`${code} shows an explanation and no city`, async ({ page }) => {
    await mockApi(page, () => ({ status, json: { error: code } }));
    await page.goto("/studio?username=octocat");
    await expect(page.getByRole("heading", { name: title })).toBeVisible();
    await expect(city(page)).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Download SVG" })).toHaveCount(0);
    await page.getByRole("button", { name: "Show demo data" }).click();
    await expect(city(page)).toContainText("Demo data / @demo");
  });
}

test("a failed lookup can be retried; an empty history is not an error", async ({ page }) => {
  let broken = true;
  await mockApi(page, (url) => broken ? { status: 502, json: "garbage" } : {
    status: 200, json: { username: "quiet", note: "public repositories", days: dateSpan(url.searchParams.get("from")!, url.searchParams.get("to")!).map((date) => ({ date, commits: 0 })) },
  });
  await page.goto("/studio?username=quiet");
  await expect(page.getByRole("heading", { name: "GitHub’s data could not be loaded" })).toBeVisible();
  broken = false;
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByText("No public commits in this period.")).toBeVisible();
  await expect(city(page)).toContainText("0/30");
});

test("without credentials live mode explains itself and the API refuses", async ({ page, request }) => {
  await page.goto(UNCONFIGURED + "/studio?username=octocat");
  await expect(page.getByRole("heading", { name: "Live data is not connected" })).toBeVisible();
  const response = await request.get(UNCONFIGURED + "/api/commits?username=octocat&from=2026-12-30&to=2026-12-31");
  expect(response.status()).toBe(503);
  expect(await response.json()).toEqual({ error: "not_configured" });
});

test("invalid usernames and links are explained", async ({ page }) => {
  await page.goto("/studio?username=%3Cimg%20src=x%3E&theme=cat");
  await finished(page);
  await expect(page.getByText("invalid GitHub username, so demo data is shown")).toBeVisible();
  await expect(page.getByText("unknown theme")).toBeVisible();
  await page.getByLabel("GitHub username").fill("no spaces allowed");
  await page.getByRole("button", { name: "Load", exact: true }).click();
  await expect(page.getByText("Use letters, numbers and hyphens")).toBeVisible();
});

test("SVG and GIF downloads match the engine", async ({ page }) => {
  await page.goto("/studio?from=2026-12-02&to=2026-12-31&theme=graphite&duration=1");
  await finished(page);
  const save = async (name: string) => {
    const download = page.waitForEvent("download");
    await page.getByRole("button", { name }).click();
    const file = await download;
    return { name: file.suggestedFilename(), bytes: await readFile(await file.path()) };
  };
  const svg = await save("Download SVG");
  expect(svg.name).toBe("commitcity-demo-2026-12-02-to-2026-12-31-graphite.svg");
  const reference = await readFile(new URL("../../../examples/commitcity-graphite.svg", import.meta.url), "utf8");
  expect(svg.bytes.toString().replaceAll("\r\n", "\n")).toBe(reference.replaceAll("\r\n", "\n"));
  const gif = await save("Download GIF");
  const decoded = decodeGif(gif.bytes);
  expect([decoded.width, decoded.height]).toEqual([1350, 522]);
  expect(decoded.delays.length).toBeGreaterThan(10);
  await expect(page.getByText(/GIF saved/)).toBeVisible();
});

test("a GIF in progress can be cancelled", async ({ page }) => {
  await page.goto("/studio?days=90&duration=6");
  await finished(page);
  await page.getByRole("button", { name: "Download GIF" }).click();
  await expect(page.getByRole("progressbar")).toBeVisible();
  await page.getByRole("button", { name: "Cancel GIF" }).click();
  await expect(page.getByRole("button", { name: "Download GIF" })).toBeVisible();
});

test("installation code follows the settings and copies exactly", async ({ page, context, browserName }) => {
  test.skip(browserName !== "chromium", "only Chromium lets a test read the clipboard");
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await mockApi(page);
  await page.goto("/studio?username=octocat&days=60&duration=4");
  await expect(page.getByText("octocat/octocat")).toBeVisible();
  await page.getByRole("group", { name: "Profile theme" }).getByText("Terminal").click();
  const workflow = page.getByRole("region", { name: ".github/workflows/commitcity.yml" });
  await expect(workflow).toContainText("theme: terminal");
  await expect(workflow).toContainText("days: 60");
  await expect(workflow).toContainText("duration: 4");
  await page.getByRole("button", { name: "Copy workflow" }).click();
  await expect(page.getByText("Copied")).toBeVisible();
  expect((await page.evaluate(() => navigator.clipboard.readText())).replaceAll("\r\n", "\n")).toBe(await workflow.textContent());
  await page.getByRole("button", { name: "Copy README markup" }).click();
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toContain("assets/commitcity-terminal.gif");
  // No public address is configured, so no link to a site that does not exist.
  await expect(page.getByText("Link to your full history")).toHaveCount(0);
});

const DEMO = "http://127.0.0.1:3212/studio?from=2026-12-02&to=2026-12-31";
/** How much of the city is drawn. */
const size = (page: Page) => city(page).evaluate((e) => e.innerHTML.length);

test("construction waits until the city is on screen", async ({ browser }) => {
  const page = await browser.newPage({ reducedMotion: "no-preference", viewport: { width: 390, height: 300 } });
  await page.goto(DEMO + "&duration=1");
  await expect(page.getByRole("button", { name: "Pause" })).toBeAttached();
  await page.waitForTimeout(1500); // longer than the whole animation
  const empty = await size(page);
  await city(page).scrollIntoViewIfNeeded();
  await expect.poll(() => size(page)).toBeGreaterThan(empty * 2);
  await expect(page.getByRole("button", { name: "Play", exact: true })).toBeVisible(); // finished
  await page.close();
});

test("playback pauses, resumes, changes speed and replays", async ({ browser }) => {
  const page = await browser.newPage({ reducedMotion: "no-preference" });
  await page.goto(DEMO + "&duration=6");
  const pause = page.getByRole("button", { name: "Pause" }), play = page.getByRole("button", { name: "Play", exact: true });
  await expect.poll(() => size(page)).toBeGreaterThan(12_000);
  await pause.click();
  const held = await size(page);
  await page.waitForTimeout(400);
  expect(await size(page)).toBe(held);
  // A theme change in the middle keeps the place instead of jumping to the end.
  await page.getByRole("group", { name: "Theme", exact: true }).getByText("Paper").click();
  await expect(city(page).locator("title")).toContainText("Paper");
  await expect(page.locator("[data-leaving]")).toHaveCount(0); // the fade ends and cleans up
  const partial = await city(page).evaluate((e) => e.querySelectorAll("g[transform]").length);
  expect(partial).toBeGreaterThan(0);

  const time = async (speed: string) => {
    await page.getByRole("group", { name: "Playback speed" }).getByText(speed, { exact: true }).click();
    const start = Date.now();
    await page.getByRole("button", { name: "Replay" }).click();
    await expect(pause).toBeVisible();
    await expect(play).toBeVisible({ timeout: 15_000 });
    return Date.now() - start;
  };
  await page.getByRole("slider", { name: /Duration/ }).fill("2");
  const fast = await time("2×"), normal = await time("1×");
  expect(fast).toBeGreaterThan(900);
  expect(normal).toBeGreaterThan(1900);
  await play.click(); // after the end, Play starts over
  await expect(pause).toBeVisible();
  await page.close();
});

test("a rolling view moves on at the visitor's own midnight", async ({ browser }) => {
  // 23:59 on January 1 in Kolkata, where it is still January 1, 18:29, in UTC.
  const context = await browser.newContext({ reducedMotion: "reduce", timezoneId: "Asia/Kolkata" });
  const page = await context.newPage();
  await page.clock.install({ time: new Date("2027-01-01T18:29:00Z") });
  const calls = await mockApi(page);
  await page.goto("http://127.0.0.1:3212/studio?username=octocat&days=14");
  await expect(city(page)).toContainText("Dec 19, 2026 – Jan 1, 2027");
  await page.clock.runFor(90_000);
  await expect(city(page)).toContainText("Dec 20, 2026 – Jan 2, 2027");
  expect(calls.at(-1)!.search).toBe("?username=octocat&from=2026-12-20&to=2027-01-02");
  await expect(page.getByRole("region", { name: ".github/workflows/commitcity.yml" })).toContainText("timezone: Asia/Kolkata");
  await context.close();
});

test("today's count is refreshed quietly, and a failure keeps the last answer", async ({ browser }) => {
  const context = await browser.newContext({ reducedMotion: "reduce" });
  const page = await context.newPage();
  await page.clock.install({ time: new Date("2027-01-01T12:00:00Z") });
  let extra = 0, broken = false;
  const calls = await mockApi(page, (url) => broken ? { status: 502, json: { error: "unavailable" } } : {
    status: 200, json: { username: "octocat", note: "public repositories", days: dateSpan(url.searchParams.get("from")!, url.searchParams.get("to")!).map((date) => ({ date, commits: date === "2027-01-01" ? 3 + extra : 1 })) },
  });
  await page.goto("http://127.0.0.1:3212/studio?username=octocat&days=14");
  const total = page.getByRole("region", { name: "Commit statistics" });
  await expect(total).toContainText("16");
  await page.clock.runFor(300_000);
  expect(calls.length).toBe(1);
  extra = 5;
  // Small steps: one long jump would also pass the request's own 40-second limit and cancel it.
  const later = (count: number) => expect(async () => {
    await page.clock.runFor(15_000);
    expect(calls.length).toBe(count);
  }).toPass({ intervals: [20], timeout: 20_000 });
  await later(2);
  await expect(total).toContainText("21");
  broken = true;
  await later(3);
  await expect(total).toContainText("21");
  await expect(page.getByRole("alert").filter({ hasText: "GitHub" })).toHaveCount(0);
  await context.close();
});

test("construction animates, replays, and stays still for reduced motion", async ({ browser }) => {
  const page = await browser.newPage({ reducedMotion: "no-preference" });
  // The finished city's size, measured without animation.
  await page.goto("http://127.0.0.1:3212/studio?from=2026-12-02&to=2026-12-31&animate=0");
  await page.waitForLoadState("networkidle");
  const full = await size(page);
  await page.goto("http://127.0.0.1:3212/studio?from=2026-12-02&to=2026-12-31&duration=1");
  await expect.poll(() => size(page)).toBe(full);
  await page.getByRole("button", { name: "Replay" }).click();
  expect(await size(page)).toBeLessThan(full);
  await expect.poll(() => size(page)).toBe(full);
  await page.close();

  const still = await browser.newPage({ reducedMotion: "reduce" });
  await still.goto("http://127.0.0.1:3212/studio?from=2026-12-02&to=2026-12-31&duration=6");
  await expect.poll(() => city(still).evaluate((e) => e.innerHTML.length), { timeout: 2000 }).toBe(full);
  await still.close();
});

for (const [name, width, height] of [["phone", 360, 740], ["tablet", 820, 1180], ["desktop", 1440, 900]] as const) {
  for (const colorScheme of ["dark", "light"] as const) {
    test(`${name} ${colorScheme}: fits and has no accessibility violations`, async ({ browser }) => {
      const context = await browser.newContext({ viewport: { width, height }, colorScheme, reducedMotion: "reduce" });
      const page = await context.newPage();
      await mockApi(page);
      for (const path of ["/", "/studio?username=octocat&days=90", "/studio?from=2026-12-10&to=2026-12-25"]) {
        await page.goto("http://127.0.0.1:3212" + path);
        await expect(city(page)).toBeVisible();
        expect(await noOverflow(page), path).toBe(true);
        expect(await city(page).getAttribute("viewBox")).toMatch(width === 360 ? /^0 0 400 / : /^0 0 900 /);
        const { violations } = await new AxeBuilder({ page }).analyze();
        expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(", ")}`), path).toEqual([]);
      }
      await context.close();
    });
  }
}

test("nothing shifts while loading, nothing is fetched from other sites, no console errors", async ({ page, browserName }) => {
  const outside: string[] = [], errors: string[] = [];
  page.on("request", (r) => { if (!/^(http:\/\/127\.0\.0\.1:3212|data:|blob:)/.test(r.url())) outside.push(r.url()); });
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  page.on("pageerror", (e) => errors.push(e.message));
  await mockApi(page);
  for (const path of ["/", "/studio?username=octocat"]) {
    await page.goto(path);
    await expect(city(page)).toBeVisible();
    await page.waitForLoadState("networkidle");
    if (browserName !== "chromium") continue; // the others cannot report layout shifts
    const shift = await page.evaluate(() => new Promise<number>((done) => {
      let total = 0;
      new PerformanceObserver((list) => { for (const e of list.getEntries()) total += (e as unknown as { value: number }).value; })
        .observe({ type: "layout-shift", buffered: true });
      setTimeout(() => done(total), 200);
    }));
    expect(shift, path).toBeLessThan(0.02);
  }
  expect(outside).toEqual([]);
  expect(errors).toEqual([]);
});
