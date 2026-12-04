import { expect, test, type Page } from "@playwright/test";

async function signIn(page: Page, phone: string) {
  await page.goto("/play");
  await expect(page).toHaveURL(/\/sign-in$/); // signed-out visitors are sent to sign-in

  // Invalid numbers are caught before anything is sent.
  await page.getByLabel("Phone number").fill("12345");
  await page.getByRole("button", { name: "Send code" }).click();
  await expect(page.getByText("Enter a valid Nigerian mobile number")).toBeVisible();

  await page.getByLabel("Phone number").fill(phone);
  await page.getByRole("button", { name: "Send code" }).click();
  await page.getByLabel("6-digit code").fill("123456");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/play$/);
}

test("sign in and play once: the balance changes to the server's balance_after", async ({ page }) => {
  await signIn(page, "0803 555 0101");

  const balance = page.getByTestId("balance");
  await expect(balance).toHaveText("₦2,500");

  // Watch the real network: exactly one play request, with an Idempotency-Key.
  const playRequests: string[] = [];
  page.on("request", (r) => {
    if (r.method() === "POST" && r.url().endsWith("/games/lucky-box/plays")) {
      playRequests.push(r.headers()["idempotency-key"] ?? "");
    }
  });
  const response = page.waitForResponse((r) => r.url().endsWith("/games/lucky-box/plays"));
  await page.getByRole("button", { name: "Play ₦200" }).dblclick(); // a double tap…
  const play = (await (await response).json()) as { balance_after: number; outcome: string };

  await expect(balance).toHaveText(`₦${play.balance_after.toLocaleString("en-NG")}`);
  expect(playRequests).toHaveLength(1); // …is one play
  expect(playRequests[0]).toMatch(/^[0-9a-f-]{36}$/);

  // The play shows up in History, newest first.
  await page.getByRole("link", { name: "History" }).click();
  await expect(page.getByRole("list", { name: "Your plays" }).getByRole("listitem")).toHaveCount(1);
});

test("signed out by the server (401) → back to sign-in with a clear message", async ({ page }) => {
  await signIn(page, "0803 555 0102");
  // Simulate an expired session: corrupt the stored token, then refocus/reload.
  await page.evaluate(() => localStorage.setItem("mobilotto.token", "tok_expired"));
  await page.reload();
  await expect(page).toHaveURL(/\/sign-in$/);
  await expect(page.getByText("Your session ended. Please sign in again.")).toBeVisible();
});
