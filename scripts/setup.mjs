import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const requirements = path.join(root, "requirements.txt");
const virtualEnv = path.join(root, ".venv-guitab");
const windows = process.platform === "win32";
const pythonPath = path.join(
  virtualEnv,
  windows ? "Scripts" : "bin",
  windows ? "python.exe" : "python",
);

const colors = process.stdout.isTTY && !process.env.NO_COLOR
  ? { info: "\u001b[36m", success: "\u001b[32m", warning: "\u001b[33m", error: "\u001b[31m", reset: "\u001b[0m" }
  : { info: "", success: "", warning: "", error: "", reset: "" };

function log(level, color, message) {
  console.log(`${color}[${level}]${colors.reset} ${message}`);
}

const info = (message) => log("INFO", colors.info, message);
const success = (message) => log(" OK ", colors.success, message);
const warning = (message) => log("WARN", colors.warning, message);
const fail = (message) => {
  log("FAIL", colors.error, message);
  process.exit(1);
};

function run(command, args, { capture = false } = {}) {
  const result = spawnSync(command, args, {
    cwd: root,
    encoding: "utf8",
    stdio: capture ? ["ignore", "pipe", "pipe"] : "inherit",
    windowsHide: true,
  });

  return {
    status: result.status ?? 1,
    output: `${result.stdout ?? ""}${result.stderr ?? ""}${result.error ? `${result.error.message}\n` : ""}`,
  };
}

function requireSuccess(command, args, message) {
  const result = run(command, args);
  if (result.status !== 0) fail(message);
}

function parseVersion(output) {
  const match = output.match(/(\d+)\.(\d+)(?:\.\d+)?/);
  return match ? { major: Number(match[1]), minor: Number(match[2]) } : null;
}

function supportsVersion(output, requiredMajor, requiredMinor) {
  const version = parseVersion(output);
  return version && (
    version.major > requiredMajor
    || (version.major === requiredMajor && version.minor >= requiredMinor)
  );
}

function pythonVersion(command, args) {
  const result = run(command, [...args, "-c", "import sys; print('.'.join(map(str, sys.version_info[:3])))"], { capture: true });
  if (result.status !== 0) return null;
  return result.output.trim().split(/\r?\n/).pop();
}

function findPython() {
  const candidates = [
    ["python3.11", []],
    ["python3", []],
    ["python", []],
    ...(windows ? [["py", ["-3.11"]]] : []),
  ];

  for (const [command, args] of candidates) {
    const version = pythonVersion(command, args);
    if (version && supportsVersion(version, 3, 11)) return { command, args, version };
  }
  return null;
}

const pythonRequirementsCheck = String.raw`
import json
import sys
from importlib.metadata import PackageNotFoundError, distribution
from pathlib import Path

try:
    from pip._vendor.packaging.requirements import Requirement
except ImportError:
    print("Python packaging tools are not available in the virtual environment.")
    raise SystemExit(1)

missing = []
for raw_line in Path(sys.argv[1]).read_text(encoding="utf-8").splitlines():
    line = raw_line.strip()
    if not line or line.startswith("#"):
        continue

    requirement = Requirement(line)
    if requirement.marker and not requirement.marker.evaluate():
        continue

    try:
        installed = distribution(requirement.name)
    except PackageNotFoundError:
        missing.append(f"{requirement.name} is not installed")
        continue

    if requirement.specifier and not requirement.specifier.contains(installed.version, prereleases=True):
        missing.append(f"{requirement.name} {installed.version} does not satisfy {requirement.specifier}")
        continue

    if requirement.url:
        direct_url_text = installed.read_text("direct_url.json")
        if not direct_url_text:
            missing.append(f"{requirement.name} is not installed from its required source")
            continue

        direct_url = json.loads(direct_url_text)
        expected = requirement.url.removeprefix("git+")
        expected_repository, separator, expected_revision = expected.rpartition("@")
        actual_repository = direct_url.get("url", "").removeprefix("git+")
        actual_revision = direct_url.get("vcs_info", {}).get("requested_revision")
        if (
            not separator
            or actual_repository.rstrip("/") != expected_repository.rstrip("/")
            or actual_revision != expected_revision
        ):
            missing.append(f"{requirement.name} is not installed from the required source and revision")

if missing:
    for item in missing:
        print(f"  - {item}")
    raise SystemExit(1)

print("All Python requirements are already satisfied.")
`;

function checkPythonDependencies() {
  const requirementsResult = run(pythonPath, ["-c", pythonRequirementsCheck, requirements], { capture: true });
  if (requirementsResult.output.trim()) process.stdout.write(requirementsResult.output);
  if (requirementsResult.status !== 0) return false;

  const consistencyResult = run(pythonPath, ["-m", "pip", "check"], { capture: true });
  if (consistencyResult.output.trim()) process.stdout.write(consistencyResult.output);
  return consistencyResult.status === 0;
}

function npm(args, capture = false) {
  const npmCli = process.env.npm_execpath;
  if (npmCli) return run(process.execPath, [npmCli, ...args], { capture });

  const command = windows ? "npm.cmd" : "npm";
  const result = spawnSync(command, args, {
    cwd: root,
    encoding: "utf8",
    stdio: capture ? ["ignore", "pipe", "pipe"] : "inherit",
    windowsHide: true,
    shell: windows,
  });
  return {
    status: result.status ?? 1,
    output: `${result.stdout ?? ""}${result.stderr ?? ""}${result.error ? `${result.error.message}\n` : ""}`,
  };
}

info("Preparing the Tab IA development environment...");

if (!existsSync(path.join(root, "package.json")) || !existsSync(requirements)) {
  fail("Run this setup from a complete Tab IA repository.");
}

if (!supportsVersion(process.versions.node, 20, 0)) {
  fail(`Node.js 20 or later is required; found ${process.versions.node}.`);
}
success(`Node.js ${process.versions.node} is ready.`);

let python;
if (existsSync(pythonPath)) {
  python = { command: pythonPath, args: [], version: pythonVersion(pythonPath, []) };
} else if (existsSync(virtualEnv)) {
  fail(`Found ${virtualEnv}, but its Python executable is missing. The existing environment was left untouched.`);
} else {
  python = findPython();
  if (!python) fail("Python 3.11 or later is required. Install it, then run this setup again.");

  info("Creating the Python virtual environment...");
  requireSuccess(python.command, [...python.args, "-m", "venv", virtualEnv], "Could not create .venv-guitab.");
  if (!existsSync(pythonPath)) fail("The virtual environment was created, but its Python executable could not be found.");
  success("Created .venv-guitab.");
}

if (!python.version || !supportsVersion(python.version, 3, 11)) {
  fail(`.venv-guitab must use Python 3.11 or later; found ${python.version ?? "an unknown version"}. The environment was left untouched.`);
}
success(`Using the Python ${python.version} virtual environment.`);

info("Checking Python dependencies...");
if (checkPythonDependencies()) {
  success("Python dependencies are already up to date; no packages need to be downloaded.");
} else {
  info("Installing or repairing Python dependencies from requirements.txt...");
  requireSuccess(pythonPath, ["-m", "pip", "install", "-r", requirements], "Could not install Python dependencies.");
  if (!checkPythonDependencies()) fail("Python dependencies are still missing or inconsistent after installation.");
  success("Python dependencies are installed and consistent.");
}

info("Checking Node.js dependencies...");
const npmCheck = npm(["ls", "--depth=0", "--json"], true);
if (npmCheck.status === 0) {
  success("Node.js dependencies are already installed; no packages need to be downloaded.");
} else {
  info("Installing or repairing Node.js dependencies from package-lock.json...");
  if (npm(["install"]).status !== 0) fail("Could not install Node.js dependencies.");
  if (npm(["ls", "--depth=0"]).status !== 0) fail("Node.js dependencies are still missing or inconsistent after installation.");
  success("Node.js dependencies are installed.");
}

if (run("ffmpeg", ["-version"], { capture: true }).status === 0) {
  success("FFmpeg is available.");
} else {
  warning("FFmpeg was not found on PATH. Install it before processing audio; see the README for instructions.");
}

console.log();
success("Setup is complete. Start the app with: npm run dev");
