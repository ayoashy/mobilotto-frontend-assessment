import { expect, test, type Page } from "@playwright/test";

// Generates the README screenshots (360 px wide). Opt-in:
//   SCREENSHOTS=1 npx playwright test screenshots
test.skip(!process.env.SCREENSHOTS, "set SCREENSHOTS=1 to regenerate screenshots");

const OUT = "../docs/screenshots";

async function signIn(page: Page, phone: string) {
  await page.goto("/sign-in");
  await page.getByLabel("Phone number").fill(phone);
  await page.getByRole("button", { name: "Send code" }).click();
  await page.getByLabel("6-digit code").fill("123456");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByTestId("balance")).toBeVisible();
}

async function setTheme(page: Page, theme: "light" | "dark") {
  await page.evaluate((t) => localStorage.setItem("mobilotto.theme", t), theme);
  await page.reload();
  await expect(page.getByTestId("balance").or(page.getByLabel("Phone number"))).toBeVisible();
}

test("screenshots", async ({ page, context }) => {
  // Sign-in, with the validation error showing.
  await page.goto("/sign-in");
  await page.getByLabel("Phone number").fill("0601 234");
  await page.getByRole("button", { name: "Send code" }).click();
  await page.screenshot({ path: `${OUT}/01-sign-in-validation.png` });

  await signIn(page, "0803 555 0199");
  await page.screenshot({ path: `${OUT}/02-play-light.png` });

  // A play, with its result.
  await page.getByRole("button", { name: "Play ₦200" }).click();
  await expect(page.getByRole("button", { name: "Play ₦200" })).toBeEnabled();
  await page.waitForTimeout(800); // let the reveal animation finish
  await page.screenshot({ path: `${OUT}/03-play-result-light.png` });

  await setTheme(page, "dark");
  await page.screenshot({ path: `${OUT}/04-play-dark.png` });

  // Error state: the service is down. Every play answers 503 (intercepted, so the
  // screenshot is deterministic; the mock's own 503s are random and the app's
  // automatic same-key retry often heals them before the player sees anything).
  await page.route("**/games/lucky-box/plays", (route) =>
    route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ error: "unavailable" }) }),
  );
  await page.getByRole("button", { name: "Play ₦200" }).click();
  await expect(page.getByRole("button", { name: "Retry ₦200 play" })).toBeVisible({ timeout: 15_000 });
  await page.screenshot({ path: `${OUT}/05-error-503-unconfirmed-dark.png` });
  await page.unroute("**/games/lucky-box/plays");
  await page.getByRole("button", { name: "Retry ₦200 play" }).click();
  await expect(page.getByRole("button", { name: "Play ₦200" })).toBeEnabled();

  // Error state: not enough balance (a ₦300 wallet and a forced 402, so the
  // screenshot is deterministic and consistent).
  await page.route("**/wallet", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ balance: 300, currency: "NGN" }) }),
  );
  await page.route("**/games/lucky-box/plays", (route) =>
    route.fulfill({ status: 402, contentType: "application/json", body: JSON.stringify({ error: "insufficient_funds" }) }),
  );
  await setTheme(page, "light"); // reloads, so the ₦300 wallet is fetched
  await expect(page.getByTestId("balance")).toHaveText("₦300");
  await page.getByRole("radio", { name: "₦500" }).check({ force: true });
  await page.getByRole("button", { name: "Play ₦500" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Not enough balance" })).toBeVisible();
  await page.screenshot({ path: `${OUT}/06-error-insufficient-funds.png` });
  await page.unroute("**/games/lucky-box/plays");
  await page.unroute("**/wallet");
  await page.reload();
  await expect(page.getByTestId("balance")).toBeVisible();

  // Offline.
  await context.setOffline(true);
  await page.evaluate(() => window.dispatchEvent(new Event("offline")));
  await expect(page.getByText(/You're offline/)).toBeVisible();
  await page.screenshot({ path: `${OUT}/07-offline.png` });
  await context.setOffline(false);
  await page.evaluate(() => window.dispatchEvent(new Event("online")));

  // History, after a few more plays.
  for (let i = 0; i < 3; i++) {
    await page.getByRole("button", { name: /^Play ₦/ }).click();
    await expect(page.getByRole("button", { name: /^Play ₦/ })).toBeEnabled({ timeout: 15_000 });
  }
  await page.getByRole("link", { name: "History" }).click();
  await expect(page.getByRole("list", { name: "Your plays" })).toBeVisible();
  await page.screenshot({ path: `${OUT}/08-history.png`, fullPage: true });
});
