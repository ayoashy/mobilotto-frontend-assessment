import { expect, test } from "@playwright/test";

// Stretch goal A, web side: the Flutter WebView opens /play#token=… and listens on
// a "MobilottoApp" JavaScript channel. Here we play the part of the app.
test("embedded in the app: token from the URL fragment, play result posted to the host", async ({ page }) => {
  // Pretend to be the Flutter app's JavaScript channel.
  await page.addInitScript(() => {
    const w = window as unknown as { __hostMessages: string[]; MobilottoApp: { postMessage(m: string): void } };
    w.__hostMessages = [];
    w.MobilottoApp = { postMessage: (m: string) => w.__hostMessages.push(m) };
  });

  // The mock's ready-made demo session (what the Flutter app uses).
  await page.goto("/play#token=tok_demo");

  await expect(page.getByTestId("balance")).toBeVisible(); // signed in without the OTP screen
  expect(new URL(page.url()).hash).toBe(""); // the token is not left in the address bar

  const response = page.waitForResponse((r) => r.url().endsWith("/games/lucky-box/plays"));
  await page.getByRole("button", { name: /^Play ₦/ }).click();
  const play = (await (await response).json()) as { play_id: string; balance_after: number };

  await expect
    .poll(() => page.evaluate(() => (window as unknown as { __hostMessages: string[] }).__hostMessages))
    .toHaveLength(1);
  const [raw] = await page.evaluate(() => (window as unknown as { __hostMessages: string[] }).__hostMessages);
  const message = JSON.parse(raw) as { type: string; play: { play_id: string; balance_after: number } };
  expect(message.type).toBe("play");
  expect(message.play.play_id).toBe(play.play_id);
  expect(message.play.balance_after).toBe(play.balance_after);
});

test("in an ordinary browser a crafted #token= link does NOT sign you in (login CSRF guard)", async ({ page }) => {
  // No MobilottoApp channel: this is a normal browser following someone's link.
  await page.goto("/play#token=tok_demo");
  await expect(page).toHaveURL(/\/sign-in/);
  expect(await page.evaluate(() => window.localStorage.getItem("mobilotto.token"))).toBeNull();
  expect(new URL(page.url()).hash).toBe(""); // and the token is not left in the address bar
});
