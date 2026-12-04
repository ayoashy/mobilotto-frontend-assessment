import { QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api/errors";
import type { Play } from "@/lib/api/types";
import { createQueryClient } from "@/lib/query/client";
import { PlayPanel } from "./play-panel";
import { WalletCard } from "./wallet-card";

// Replace the network layer: each test decides what the "server" answers.
vi.mock("@/lib/api/endpoints", () => ({
  getWallet: vi.fn(),
  getLuckyBox: vi.fn(),
  getPlays: vi.fn(),
  playLuckyBox: vi.fn(),
  addDemoFunds: vi.fn(),
}));
const api = vi.mocked(await import("@/lib/api/endpoints"));

const play = (over: Partial<Play> = {}): Play => ({
  play_id: "pl_1",
  stake: 200,
  outcome: "win",
  multiplier: 5,
  payout: 1000,
  balance_after: 3300,
  played_at: "2026-11-15T10:42:07Z",
  ...over,
});

function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function renderPlayScreen() {
  const client = createQueryClient(() => {});
  client.setDefaultOptions({ queries: { retry: false, staleTime: Infinity } });
  return render(
    <QueryClientProvider client={client}>
      <WalletCard />
      <PlayPanel autoRetries={0} />
    </QueryClientProvider>,
  );
}

const playButton = () => screen.getByRole("button", { name: /^(play|retry|playing|still trying|wait)/i });
const balance = () => screen.findByTestId("balance");

beforeEach(() => {
  vi.resetAllMocks();
  api.getWallet.mockResolvedValue({ balance: 2500, currency: "NGN" });
  api.getLuckyBox.mockResolvedValue({ stakes: [100, 200, 500], multipliers: [2, 5, 20] });
  api.getPlays.mockResolvedValue({ items: [], next_cursor: null });
});

describe("Play screen", () => {
  it("shows the stakes, defaults to the middle one, and the server's balance", async () => {
    renderPlayScreen();
    expect(await balance()).toHaveTextContent("₦2,500");
    expect(await screen.findByRole("radio", { name: "₦200" })).toBeChecked();
    expect(playButton()).toHaveTextContent("Play ₦200");
  });

  it("updates the balance ONLY from the server's balance_after (no browser maths)", async () => {
    const user = userEvent.setup();
    // The server says 9,999. Doing the maths in the browser (2500 − 200 + 1000)
    // would give 3,300. The screen must show the server's number.
    api.playLuckyBox.mockResolvedValue(play({ balance_after: 9999 }));
    renderPlayScreen();
    await balance();
    api.getWallet.mockResolvedValue({ balance: 9999, currency: "NGN" });

    await user.click(await screen.findByRole("button", { name: "Play ₦200" }));

    await waitFor(async () => expect(await balance()).toHaveTextContent("₦9,999"));
    expect(screen.queryByText("₦3,300")).toBeNull();
    expect(await screen.findByText("Win · ₦1,000")).toBeInTheDocument();
  });

  it("one tap is one play: a double tap sends ONE request and the button is disabled in flight", async () => {
    const user = userEvent.setup();
    const reply = deferred<Play>();
    api.playLuckyBox.mockReturnValue(reply.promise);
    renderPlayScreen();
    const button = await screen.findByRole("button", { name: "Play ₦200" });

    await user.dblClick(button);
    await user.click(button);

    expect(api.playLuckyBox).toHaveBeenCalledTimes(1);
    expect(playButton()).toBeDisabled();
    expect(playButton()).toHaveTextContent(/playing/i);
    reply.resolve(play());
    await waitFor(() => expect(playButton()).toBeEnabled());
  });

  it("a retry after a network error REUSES the key; the next deliberate play gets a NEW key", async () => {
    const user = userEvent.setup();
    api.playLuckyBox
      .mockRejectedValueOnce(new ApiError({ kind: "network", code: "network" }))
      .mockResolvedValueOnce(play({ play_id: "pl_a" }))
      .mockResolvedValueOnce(play({ play_id: "pl_b" }));
    renderPlayScreen();

    await user.click(await screen.findByRole("button", { name: "Play ₦200" }));
    // The failed play is now "unconfirmed": the button offers a safe retry and the stake is locked.
    expect(await screen.findByRole("button", { name: "Retry ₦200 play" })).toBeEnabled();
    expect(screen.getByText(/won't be charged again/i)).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "₦500" })).toBeDisabled();

    await user.click(playButton()); // retry
    await screen.findByRole("button", { name: "Play ₦200" });
    await user.click(playButton()); // a new, deliberate play

    const keys = api.playLuckyBox.mock.calls.map(([vars]) => vars.idempotencyKey);
    expect(keys).toHaveLength(3);
    expect(keys[1]).toBe(keys[0]); // retry: same key
    expect(keys[2]).not.toBe(keys[0]); // new play: new key
  });

  it("402 insufficient funds: clear message, nothing pending, next play gets a new key", async () => {
    const user = userEvent.setup();
    api.getWallet.mockResolvedValue({ balance: 150, currency: "NGN" });
    api.playLuckyBox
      .mockRejectedValueOnce(new ApiError({ kind: "http", status: 402, code: "insufficient_funds" }))
      .mockResolvedValueOnce(play({ stake: 100, balance_after: 250 }));
    renderPlayScreen();
    await balance();

    await user.click(await screen.findByRole("button", { name: "Play ₦200" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/not enough balance/i);
    expect(screen.getByRole("alert")).toHaveTextContent("Your balance is ₦150; this play needs ₦200.");

    await user.click(screen.getByRole("radio", { name: "₦100" }));
    await user.click(screen.getByRole("button", { name: "Play ₦100" }));
    const [first, second] = api.playLuckyBox.mock.calls.map(([vars]) => vars.idempotencyKey);
    expect(second).not.toBe(first);
  });

  it("503: says the service is down and offers a retry that won't double charge", async () => {
    const user = userEvent.setup();
    api.playLuckyBox.mockRejectedValueOnce(new ApiError({ kind: "http", status: 503, code: "unavailable" }));
    renderPlayScreen();
    await user.click(await screen.findByRole("button", { name: "Play ₦200" }));
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(/temporarily down/i);
    expect(alert).toHaveTextContent(/won't be charged again/i);
  });

  it("429: blocks Play with a countdown", async () => {
    const user = userEvent.setup();
    api.playLuckyBox.mockRejectedValueOnce(
      new ApiError({ kind: "http", status: 429, code: "rate_limited", retryAfterSeconds: 5 }),
    );
    renderPlayScreen();
    await user.click(await screen.findByRole("button", { name: "Play ₦200" }));
    expect(await screen.findByRole("button", { name: /wait \ds/i })).toBeDisabled();
    expect(screen.getByRole("alert")).toHaveTextContent(/too many requests/i);
  });

  it("after a reload mid-play, the next tap retries the SAME key", async () => {
    const user = userEvent.setup();
    window.sessionStorage.setItem(
      "mobilotto.pending-play",
      JSON.stringify({ idempotencyKey: "key-from-before-reload", stake: 500, createdAt: Date.now() }),
    );
    api.playLuckyBox.mockResolvedValue(play({ stake: 500 }));
    renderPlayScreen();

    const retry = await screen.findByRole("button", { name: "Retry ₦500 play" });
    expect(screen.getByRole("radio", { name: "₦500" })).toBeChecked();
    await user.click(retry);
    expect(api.playLuckyBox).toHaveBeenCalledWith({ stake: 500, idempotencyKey: "key-from-before-reload" });
  });
});

describe("review fixes", () => {
  it("a replayed play says it is the SAME play and that nobody was charged twice", async () => {
    api.playLuckyBox.mockResolvedValue({ ...play(), replayed: true });
    renderPlayScreen();
    await userEvent.click(await screen.findByRole("button", { name: "Play ₦200" }));
    expect(await screen.findByTestId("replayed-note")).toHaveTextContent(/not charged again/i);
  });

  it("while a play is unconfirmed, the stake lock is explained and the old result is labelled as the previous one", async () => {
    api.getPlays.mockResolvedValue({ items: [play({ play_id: "pl_old" })], next_cursor: null });
    api.playLuckyBox.mockRejectedValue(new ApiError({ kind: "network", code: "network" }));
    renderPlayScreen();
    await userEvent.click(await screen.findByRole("button", { name: "Play ₦200" }));
    expect(await screen.findByRole("button", { name: "Retry ₦200 play" })).toBeEnabled();
    expect(screen.getByText(/stake locked at ₦200/i)).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Previous confirmed play" })).toBeInTheDocument();
  });

  it("shows the odds of winning when the server provides them", async () => {
    api.getLuckyBox.mockResolvedValue({
      stakes: [100, 200, 500],
      multipliers: [2, 5, 20],
      odds: [
        { multiplier: 20, chance: 0.005 },
        { multiplier: 5, chance: 0.02 },
        { multiplier: 2, chance: 0.14 },
      ],
    });
    renderPlayScreen();
    expect(await screen.findByText("Odds of winning")).toBeInTheDocument();
    expect(screen.getByText("1 in 200")).toBeInTheDocument(); // 20×
    expect(screen.getByText("1 in 6")).toBeInTheDocument(); // any win: 0.165
  });
});

it("leaving the Play screen mid-play and coming back shows 'Playing…', not a Retry, and sends nothing new", async () => {
  const pending = deferred<Play>();
  api.playLuckyBox.mockReturnValue(pending.promise);
  const client = createQueryClient(() => {});
  client.setDefaultOptions({ queries: { retry: false, staleTime: Infinity } });
  const screenWith = () => (
    <QueryClientProvider client={client}>
      <WalletCard />
      <PlayPanel autoRetries={0} />
    </QueryClientProvider>
  );

  const first = render(screenWith());
  await userEvent.click(await screen.findByRole("button", { name: "Play ₦200" }));
  first.unmount(); // e.g. the player opens History

  render(screenWith()); // ...and comes back while the request is still running
  const button = await screen.findByRole("button", { name: /playing/i });
  expect(button).toBeDisabled();
  expect(screen.queryByRole("button", { name: /retry/i })).toBeNull();
  await userEvent.click(button);
  expect(api.playLuckyBox).toHaveBeenCalledTimes(1);

  pending.resolve(play({ balance_after: 3300 }));
  await waitFor(() => expect(screen.getByRole("button", { name: "Play ₦200" })).toBeEnabled());
  expect(screen.queryByRole("button", { name: /retry/i })).toBeNull();
});
