import axios from "axios";
import { tokenStore } from "@/lib/auth/token-store";
import { toApiError } from "./errors";

/**
 * Where the API lives. NEXT_PUBLIC_API_URL wins if set. Otherwise: the host the
 * page was loaded from, port 4000. That makes the same build work at
 * http://localhost:3000 on the Mac AND at http://10.0.2.2:3000 inside the
 * Android emulator (where "localhost" would mean the emulator itself).
 */
export const API_URL =
  process.env.NEXT_PUBLIC_API_URL ||
  (typeof window !== "undefined" ? `${window.location.protocol}//${window.location.hostname}:4000` : "http://localhost:4000");

/**
 * The one axios instance the app uses.
 * - adds "Authorization: Bearer <token>" to every request
 * - turns every failure into a typed ApiError (see errors.ts)
 * - gives up after 15 s, so a dead connection becomes a clear error
 *   instead of a spinner forever (the mock's slow responses take 2 s)
 */
export const http = axios.create({
  baseURL: API_URL,
  timeout: 15_000,
  headers: { "Content-Type": "application/json" },
});

http.interceptors.request.use((config) => {
  const token = tokenStore.get();
  if (token) config.headers.set("Authorization", `Bearer ${token}`);
  return config;
});

http.interceptors.response.use(
  (response) => response,
  (error: unknown) => Promise.reject(toApiError(error)),
);
