import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";

const root = process.cwd();
const python = path.join(
  root,
  ".venv-guitab",
  process.platform === "win32" ? "Scripts/python.exe" : "bin/python",
);

if (!existsSync(python)) {
  console.error("Python virtual environment not found. Create it with the setup steps in README.md.");
  process.exit(1);
}

const children = [
  spawn(process.execPath, [path.join(root, "node_modules/next/dist/bin/next"), "dev"], {
    cwd: root,
    stdio: "inherit",
  }),
  spawn(
    python,
    ["-m", "uvicorn", "api:app", "--app-dir", "worker", "--host", "127.0.0.1", "--port", "8000", "--reload"],
    { cwd: root, stdio: "inherit" },
  ),
];

let stopping = false;

function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  for (const child of children) {
    if (child.exitCode === null && child.signalCode === null) child.kill();
  }
  process.exitCode = code;
}

for (const child of children) {
  child.on("error", (error) => {
    console.error(`Could not start process: ${error.message}`);
    stop(1);
  });
  child.on("exit", (code) => stop(code ?? 1));
}

process.on("SIGINT", () => stop(0));
process.on("SIGTERM", () => stop(0));
