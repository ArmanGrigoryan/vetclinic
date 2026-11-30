import { expect, test, type Browser, type Page } from "@playwright/test";
import { appointmentDay, cleanup, insertAppointment, timeOffDay } from "./db";

const stamp = String(Date.now()).slice(-6);
test.describe.configure({ mode: "serial" });
test.afterAll(async () => {
  await cleanup();
});

const login = async (page: Page, who: string) => {
  await page.goto("/en/login");
  await page.getByLabel("Email").fill(`${who}@vetclinic.demo`);
  await page.getByLabel("Password").fill("demo1234");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/en\/admin$/);
};
const newPage = async (browser: Browser) => (await browser.newContext()).newPage();

const FIXED = ["1-1", "5-1", "7-21", "8-15", "11-1", "11-11", "12-25"];
/** A day 7 to 28 days ahead with the given weekday (0 = Sunday), no fixed holiday, not the seeded time-off day. */
async function nextDay(weekday: number): Promise<string> {
  const off = await timeOffDay();
  const base = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Brussels" }).format(new Date());
  for (let n = 7; n <= 28; n++) {
    const d = new Date(`${base}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + n);
    const md = `${d.getUTCMonth() + 1}-${d.getUTCDate()}`;
    const iso = d.toISOString().slice(0, 10);
    if (d.getUTCDay() === weekday && iso !== off && !FIXED.includes(md)) return iso;
  }
  throw new Error("no day");
}

/** Opens the booking page for a visit type (by its label), species label and day. */
async function openTimes(page: Page, visit: string, species: string, day: string, expectTimes = true) {
  await page.goto("/en/book");
  await page.getByTestId("pick-type").selectOption({ label: visit });
  await page.getByTestId("pick-species").selectOption({ label: species });
  await page.getByTestId("pick-day").fill(day);
  await page.getByTestId("show-times").click();
  if (expectTimes) await expect(page.getByTestId("slots")).toBeVisible();
}
const fill = async (page: Page, pet: string, name: string, email: string) => {
  await page.locator("#petName").fill(pet);
  await page.locator("#name").fill(name);
  await page.locator("#email").fill(email);
};

test("public site: languages, SEO files, structured data; private appointment pages are noindex", async ({ page, request }) => {
  await page.goto("/nl");
  await expect(page.getByTestId("hero-book")).toBeVisible();
  await page.goto("/en/services");
  await expect(page.getByTestId("type")).toHaveCount(5);
  await page.goto("/fr/team");
  await expect(page.getByTestId("vet")).toHaveCount(2);
  await expect(page.locator('[data-testid=vet][data-name="Dr. Peeters"]')).toContainText("Lapin");
  const robots = await (await request.get("/robots.txt")).text();
  expect(robots).toContain("Disallow: /*/appointment/");
  const sitemap = await (await request.get("/sitemap.xml")).text();
  expect(sitemap).toContain("/en/team");
  expect(sitemap).not.toContain("/appointment/");
  await page.goto("/en");
  expect(await page.locator('script[type="application/ld+json"]').first().textContent()).toContain("VeterinaryCare");
  expect(await (await request.get("/en/appointment/demo-appointment-token")).text()).toContain("noindex");
  expect((await request.get("/en/appointment/does-not-exist")).status()).toBe(404);
});

test("booking keeps typed values on an error, then books and cancels", async ({ page }) => {
  const day = await nextDay(3);
  const email = `owner${stamp}@e2e.example`;
  await openTimes(page, "Consultation", "Dog", day);
  await expect(page.getByTestId("visit-total")).toContainText("20 min");
  await page.locator(".slot").last().click();
  await fill(page, "Rex", "E2E Owner", email);
  await page.getByTestId("book-submit").click();
  await expect(page).toHaveURL(/\/en\/appointment\//);
  await expect(page.getByTestId("appt-pet")).toContainText("Rex · Dog");
  await page.getByTestId("cancel-appt").click();
  await expect(page.getByTestId("cancelled-note")).toBeVisible();
  await expect(page.getByTestId("appt-status")).toHaveAttribute("data-status", "CANCELLED");
  // the same owner now claims "Rex" is a cat: refused, and what was typed stays
  await openTimes(page, "Consultation", "Cat", day);
  await page.locator(".slot").last().click();
  await fill(page, "Rex", "E2E Owner", email);
  await page.getByTestId("book-submit").click();
  await expect(page.getByTestId("book-error")).toBeVisible();
  await expect(page.locator("#petName")).toHaveValue("Rex");
  await expect(page.locator("#email")).toHaveValue(email);
});

test("the species picks the vet; dental care takes the surgery room; emergencies are for today only", async ({ page }) => {
  const day = await nextDay(3);
  await openTimes(page, "Consultation", "Bird", day); // only Dr. Janssens treats birds
  await page.locator(".slot").last().click();
  await fill(page, "Tweety", "E2E Bird Owner", `bird${stamp}@e2e.example`);
  await page.getByTestId("book-submit").click();
  await expect(page.getByText("Dr. Janssens")).toBeVisible();
  await openTimes(page, "Consultation", "Rabbit", day); // only Dr. Peeters treats rabbits
  await page.locator(".slot").last().click();
  await fill(page, "Thumper", "E2E Rabbit Owner", `rabbit${stamp}@e2e.example`);
  await page.getByTestId("book-submit").click();
  await expect(page.getByText("Dr. Peeters")).toBeVisible();
  await openTimes(page, "Dental cleaning", "Dog", day);
  await page.locator(".slot").last().click();
  await fill(page, "Fang", "E2E Dental Owner", `dental${stamp}@e2e.example`);
  await page.getByTestId("book-submit").click();
  await expect(page.getByText("Surgery")).toBeVisible();
  await openTimes(page, "Emergency visit", "Dog", day, false);
  await expect(page.getByTestId("emergency-today")).toBeVisible();
});

test("three visitors, one time: two vets take the first two, the third is told it was just taken", async ({ page, browser }) => {
  const day = await nextDay(3);
  const second = await newPage(browser);
  const third = await newPage(browser);
  const all = [page, second, third];
  for (const p of all) await openTimes(p, "Consultation", "Dog", day);
  for (const p of all) await p.locator(".slot", { hasText: /^15:00$/ }).click(); // both vets work then
  for (const [i, p] of all.entries()) await fill(p, `Dog${i}`, `E2E Visitor ${i}`, `v${i}-${stamp}@e2e.example`);
  await page.getByTestId("book-submit").click();
  await expect(page).toHaveURL(/\/en\/appointment\//);
  await second.getByTestId("book-submit").click();
  await expect(second).toHaveURL(/\/en\/appointment\//);
  await third.getByTestId("book-submit").click();
  await expect(third.getByTestId("book-error")).toContainText("just taken");
});

test("cancelling closes 12 hours before and never applies to emergencies; staff close only after the start", async ({ page, browser }) => {
  const soon = await insertAppointment(`soon${stamp}@e2e.example`, 11 * 60, "soon");
  await page.goto(`/en/appointment/${soon}`);
  await expect(page.getByTestId("too-late")).toBeVisible();
  await expect(page.getByTestId("cancel-appt")).toHaveCount(0);
  const later = await insertAppointment(`later${stamp}@e2e.example`, 13 * 60, "later");
  await page.goto(`/en/appointment/${later}`);
  await expect(page.getByTestId("cancel-appt")).toBeVisible();
  const urgent = await insertAppointment(`urgent${stamp}@e2e.example`, 48 * 60, "urgent", { type: "emergency", emergency: true });
  await page.goto(`/en/appointment/${urgent}`);
  await expect(page.getByTestId("appt-emergency")).toBeVisible();
  await expect(page.getByTestId("too-late")).toContainText("Emergency");
  const gone = await insertAppointment(`gone${stamp}@e2e.example`, -300, "gone");
  const admin = await newPage(browser);
  await login(admin, "staff");
  await admin.goto(`/en/admin/appointments?day=${await appointmentDay(gone)}`);
  await admin.locator("[data-testid=appt-row]", { hasText: `gone${stamp}@e2e.example` }).getByTestId("noshow").click();
  await expect(admin.locator("[data-testid=appt-row]", { hasText: `gone${stamp}@e2e.example` })).toHaveAttribute("data-status", "NO_SHOW");
  await admin.goto(`/en/admin/appointments?day=${await appointmentDay(soon)}`);
  await expect(admin.locator("[data-testid=appt-row]", { hasText: `soon${stamp}@e2e.example` }).getByTestId("complete")).toHaveCount(0);
});

test("completing a vaccination updates the recall list; roles and admin guards hold", async ({ browser }) => {
  const email = `vacc${stamp}@e2e.example`;
  const vacc = await insertAppointment(email, -120, "vacc", { type: "vaccination", petName: "E2E Pup" });
  const staff = await newPage(browser);
  await login(staff, "staff");
  await staff.goto("/en/admin/pets");
  await expect(staff.locator('[data-testid=pet-row][data-name="E2E Pup"]')).toHaveAttribute("data-state", "NONE");
  await expect(staff.locator('[data-testid=pet-row][data-name="Mia"]')).toHaveAttribute("data-state", "OVERDUE"); // seeded: vaccinated 380 days ago
  await expect(staff.locator('[data-testid=pet-row][data-name="Bram"]')).toHaveAttribute("data-state", "DUE_SOON");
  await staff.goto(`/en/admin/appointments?day=${await appointmentDay(vacc)}`);
  await staff.locator("[data-testid=appt-row]", { hasText: email }).getByTestId("complete").click();
  await expect(staff.locator("[data-testid=appt-row]", { hasText: email })).toHaveAttribute("data-status", "COMPLETED");
  await staff.goto("/en/admin/pets");
  await expect(staff.locator('[data-testid=pet-row][data-name="E2E Pup"]')).toHaveAttribute("data-state", "VALID");
  await staff.goto("/en/admin/team");
  await expect(staff).toHaveURL(/forbidden/);

  const owner = await newPage(browser);
  await login(owner, "owner");
  await owner.goto("/en/admin/team");
  // Dr. Peeters has the demo dog coming: he can neither be hidden nor stop treating dogs
  await owner.locator('[data-testid=vet-row][data-name="Dr. Peeters"]').getByTestId("toggle-vet").click();
  await expect(owner.getByTestId("flash-error")).toContainText("clash");
  await owner.goto("/en/admin/team");
  const peeters = owner.locator('[data-testid=vet-row][data-name="Dr. Peeters"]');
  await peeters.locator('input[data-species="DOG"]').uncheck();
  await peeters.getByTestId("save-species").click();
  await expect(owner.getByTestId("flash-error")).toContainText("clash");
  // a new vet and a new room
  await owner.goto("/en/admin/team");
  await owner.locator("#new-vet").fill(`E2E Vet ${stamp}`);
  await owner.locator('form:has(#new-vet) input[data-species="RABBIT"]').check();
  await owner.getByTestId("create-vet").click();
  await expect(owner.locator(`[data-testid=vet-row][data-name="E2E Vet ${stamp}"]`)).toBeVisible();
  await owner.goto("/en/admin/team");
  await owner.locator("#new-room").fill(`E2E Room ${stamp}`);
  await owner.getByTestId("create-room").click();
  await expect(owner.locator(`[data-testid=room-row][data-name="E2E Room ${stamp}"]`)).toBeVisible();
  // a wrong time changes nothing
  await owner.goto("/en/admin/team");
  const row = owner.locator(`[data-testid=vet-row][data-name="E2E Vet ${stamp}"]`);
  await row.getByTestId("s1").fill("9am");
  await row.getByTestId("e1").fill("17:00");
  await row.getByTestId("save-hours").click();
  await expect(owner.getByTestId("flash-error")).toBeVisible();
  // a visit type
  await owner.goto("/en/admin/types");
  const f = owner.locator("form", { has: owner.getByTestId("type-create") });
  await f.locator("[name=nameEn]").fill(`E2E Visit ${stamp}`);
  await f.locator("[name=nameNl]").fill("E2E Bezoek");
  await f.locator("[name=nameFr]").fill("E2E Visite");
  await f.locator("[name=minutes]").fill("25");
  await f.locator("[name=price]").fill("30");
  await f.getByTestId("type-create").click();
  await expect(owner.getByTestId("flash-ok")).toBeVisible();
  await owner.goto("/en/services");
  await expect(owner.getByRole("heading", { name: `E2E Visit ${stamp}` })).toBeVisible();
});
