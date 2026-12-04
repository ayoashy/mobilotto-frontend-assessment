// `npm run dev` at the repo root: starts the mock API (:4000) and the web app (:3000)
// together, with prefixed output. Ctrl+C stops both. No dependencies.
//
// `npm run demo` (--prod): same, but the web app is a production build
// (`next build && next start`). Much lighter JavaScript, which matters inside
// the Android emulator's WebView on a slower Mac, and closer to what ships.
import { spawn } from "node:child_process";

const prod = process.argv.includes("--prod");
const web = prod
  ? { cmd: "sh", args: ["-c", "npm --prefix web run build && npm --prefix web start"] }
  : { cmd: "npm", args: ["--prefix", "web", "run", "dev"] };

const procs = [
  { name: "mock", color: 35, cmd: "npm", args: ["--prefix", "mock", "start"] },
  { name: "web ", color: 36, ...web },
].map(({ name, color, cmd, args }) => {
  // Local demo against the mock: turn the demo helpers on (opt-in, see web/src/lib/demo.ts).
  const env = { NEXT_PUBLIC_DEMO_TOOLS: "true", ...process.env };
  const p = spawn(cmd, args, { env, stdio: ["ignore", "pipe", "pipe"] });
  const tag = `\x1b[${color}m[${name}]\x1b[0m `;
  const out = (stream) => (chunk) =>
    chunk.toString().split("\n").filter(Boolean).forEach((line) => stream.write(tag + line + "\n"));
  p.stdout.on("data", out(process.stdout));
  p.stderr.on("data", out(process.stderr));
  p.on("exit", (code) => {
    console.log(`${tag}exited with ${code}`);
    shutdown();
  });
  return p;
});

let stopping = false;
function shutdown() {
  if (stopping) return;
  stopping = true;
  for (const p of procs) p.kill("SIGTERM");
  setTimeout(() => process.exit(0), 500);
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
