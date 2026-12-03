import { readdir, readFile, writeFile } from "node:fs/promises";
import { basename, join, relative, resolve } from "node:path";

const IGNORE_DIRS = new Set([
  ".git", "node_modules", ".next", "dist", "build", "out", "coverage", ".turbo",
  ".cache", ".venv", "venv", "__pycache__", ".pytest_cache", ".idea", ".vscode",
  ".vercel", "target", "obj"
]);
const IGNORE_FILES = new Set(["package-lock.json", "pnpm-lock.yaml", "yarn.lock", "bun.lockb"]);
const IGNORE_FILE_PATTERNS = [
  /^\.env(?:\.|$)/i,
  /^(?:credentials|secrets?|service[-_]?account)\.(?:json|ya?ml|toml)$/i,
  /^(?:id_rsa|id_dsa|id_ecdsa|id_ed25519)(?:\.pub)?$/i,
  /\.(?:pem|key|p12|pfx|jks|keystore)$/i,
  /^\.(?:npmrc|pypirc|netrc|git-credentials)$/i,
  /\.(?:db|sqlite|sqlite3|pptx?|docx?|xlsx?|pdf|zip|tar|gz|png|jpe?g|gif|ico|woff2?|ttf|eot|mp4|mov)$/i
];
function isIgnoredFile(name) {
  if (name === ".env.example") return false;
  if (IGNORE_FILES.has(name)) return true;
  return IGNORE_FILE_PATTERNS.some(re => re.test(name));
}
const KEY_FILES = [
  "README.md", "README", "package.json", "pyproject.toml", "requirements.txt", "Cargo.toml", "go.mod", "pom.xml", "build.gradle",
  "Dockerfile", "docker-compose.yml", "compose.yml", "Makefile", ".env.example", "tsconfig.json", "next.config.js", "next.config.mjs",
  "vite.config.ts", "vite.config.js", "CONTRIBUTING.md", "LICENSE", "LICENSE.md"
];

export async function generateOnboarding({ dir, out, maxDepth = 3, maxFiles = 4000 }) {
  const root = resolve(dir);
  const scan = await scanRepo(root, maxDepth, maxFiles);
  const signals = await collectSignals(root, scan.files);
  const markdown = renderOnboarding({ root, scan, signals });
  await writeFile(resolve(out), markdown, "utf8");
  return { outPath: resolve(out), scannedFiles: scan.files.length, scannedDirs: scan.dirs };
}

async function scanRepo(root, maxDepth, maxFiles) {
  const files = [];
  let dirs = 0;
  async function walk(current, depth) {
    if (files.length >= maxFiles) return;
    let entries;
    try { entries = await readdir(current, { withFileTypes: true }); } catch { return; }
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const ent of entries) {
      if (files.length >= maxFiles) break;
      const full = join(current, ent.name);
      const rel = relative(root, full).split("\\").join("/");
      if (ent.isDirectory()) {
        if (IGNORE_DIRS.has(ent.name) || ent.name === ".git") continue;
        dirs++;
        if (depth < maxDepth) await walk(full, depth + 1);
      } else if (ent.isFile()) {
        if (isIgnoredFile(ent.name)) continue;
        files.push(rel);
      }
    }
  }
  await walk(root, 0);
  return { files, dirs };
}

async function collectSignals(root, files) {
  const lower = new Set(files.map(f => f.toLowerCase()));
  const has = (...names) => names.some(n => lower.has(n.toLowerCase()) || files.some(f => f.endsWith("/" + n) || f === n));
  const keyFiles = files.filter(f => KEY_FILES.includes(basename(f)) || KEY_FILES.includes(f)).slice(0, 30);
  const manifests = {};
  const manifestPaths = {};
  for (const name of ["package.json", "pyproject.toml", "requirements.txt", "go.mod", "Cargo.toml", "pom.xml"]) {
    const matches = files.filter(x => basename(x) === name)
      .sort((a, b) => a.split("/").length - b.split("/").length || a.localeCompare(b));
    if (!matches.length) continue;
    manifestPaths[name] = matches;
    try { manifests[name] = await readFile(join(root, matches[0]), "utf8"); } catch {}
  }
  const requirementPaths = files.filter(f => /^requirements.*\.txt$/i.test(basename(f)))
    .sort((a, b) => a.split("/").length - b.split("/").length || a.localeCompare(b));
  const readmePath = files.find(f => !f.includes("/") && /^readme(\.|$)/i.test(f))
    || files.find(f => /^readme\.md$/i.test(basename(f)))
    || files.find(f => /^readme(\.|$)/i.test(basename(f)));
  let readme = "";
  if (readmePath) try { readme = await readFile(join(root, readmePath), "utf8"); } catch {}

  const todos = [];
  const todoFiles = files.filter(f => /\.(js|jsx|ts|tsx|py|go|rs|java|kt|rb|php|cs|md)$/.test(f)).slice(0, 250);
  for (const f of todoFiles) {
    let text;
    try { text = await readFile(join(root, f), "utf8"); } catch { continue; }
    const lines = text.split(/\r?\n/);
    lines.forEach((line, i) => {
      const m = line.match(/(?:\/\/|#|<!--|\*|\/\*)\s*(TODO|FIXME|HACK)\b[:\s-]*(.{0,120})/i);
      if (m) {
        const text = m[2].trim().split(/\\n|\*\/|-->/)[0].trim();
        todos.push({ file: f, line: i + 1, kind: m[1].toUpperCase(), text });
      }
    });
    if (todos.length >= 20) break;
  }

  const languages = detectLanguages(files);
  const setup = detectSetup({ has, manifests, manifestPaths, requirementPaths });
  const flows = detectFlows({ has, files, manifests });
  const architecture = buildArchitecture(files, 3);
  const rootPkgPath = (manifestPaths["package.json"] || []).find(p => !p.includes("/"));
  const description = extractDescription(readme, rootPkgPath ? manifests["package.json"] : "");
  return { keyFiles, manifests, readmePath, todos: todos.slice(0, 15), languages, setup, flows, architecture, description };
}

function detectLanguages(files) {
  const counts = new Map();
  const extMap = { ts: "TypeScript", tsx: "TypeScript", js: "JavaScript", jsx: "JavaScript", py: "Python", go: "Go", rs: "Rust", java: "Java", kt: "Kotlin", rb: "Ruby", php: "PHP", cs: "C#", html: "HTML", css: "CSS", sql: "SQL", sh: "Shell" };
  for (const f of files) {
    const pieces = f.split(".");
    if (pieces.length < 2) continue;
    const lang = extMap[pieces[pieces.length - 1].toLowerCase()];
    if (!lang) continue;
    counts.set(lang, (counts.get(lang) || 0) + 1);
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([lang, count]) => ({ lang, count }));
}

function detectSetup({ has, manifests, manifestPaths, requirementPaths = [] }) {
  const steps = [];
  if (manifests["package.json"]) {
    let pkg = {};
    try { pkg = JSON.parse(manifests["package.json"]); } catch {}
    const pkgPath = (manifestPaths["package.json"] || ["package.json"])[0];
    const pkgDir = pkgPath.includes("/") ? pkgPath.slice(0, pkgPath.lastIndexOf("/")) : "";
    const prefix = pkgDir ? `cd ${pkgDir} && ` : "";
    const pm = has("pnpm-lock.yaml") ? "pnpm" : has("yarn.lock") ? "yarn" : has("bun.lockb") ? "bun" : "npm";
    steps.push(`Install dependencies: \`${prefix}${pm} install\``);
    const scripts = pkg.scripts || {};
    for (const s of ["dev", "start", "build", "test", "lint"]) if (scripts[s]) steps.push(`Run ${s}: \`${prefix}${pm === "npm" ? "npm run" : pm} ${s}\``);
  }
  const pyprojectPaths = manifestPaths["pyproject.toml"] || [];
  const reqPaths = requirementPaths.length ? requirementPaths : (manifestPaths["requirements.txt"] || []);
  if (pyprojectPaths.length || reqPaths.length || has("requirements.txt")) {
    steps.push("Create a virtual environment and install Python dependencies.");
    for (const p of reqPaths.slice(0, 3)) steps.push(`Install deps: \`pip install -r ${p}\``);
    for (const p of pyprojectPaths.slice(0, 1)) {
      const dir = p.includes("/") ? p.slice(0, p.lastIndexOf("/")) : ".";
      steps.push(`Install deps: \`pip install -e ${dir}\``);
    }
    if (has("pytest.ini") || pyprojectPaths.length) steps.push("Run tests: \`pytest\`");
  }
  if (manifests["go.mod"]) { steps.push("Install Go deps: `go mod download`"); steps.push("Run tests: `go test ./...`"); }
  if (manifests["Cargo.toml"]) { steps.push("Build: `cargo build`"); steps.push("Run tests: `cargo test`"); }
  if (has("Dockerfile") || has("docker-compose.yml") || has("compose.yml")) steps.push("Container workflow detected: check Dockerfile/compose for local run commands.");
  if (has(".env.example")) steps.push("Copy `.env.example` to your local env file and fill required values.");
  if (!steps.length) steps.push("No standard manifest detected. Check README for setup instructions.");
  return [...new Set(steps)].slice(0, 10);
}

function detectFlows({ has, files, manifests }) {
  const flows = [];
  if (has("package.json")) {
    let pkg = {};
    try { pkg = JSON.parse(manifests["package.json"] || "{}"); } catch {}
    const scripts = pkg.scripts || {};
    if (scripts.dev || scripts.start) flows.push({ name: "Local development", detail: "Install deps, configure env vars, then run the dev/start script." });
    if (scripts.test) flows.push({ name: "Test/CI", detail: "Run the test script locally; CI should mirror this command." });
    if (scripts.build) flows.push({ name: "Build/release", detail: "Build artifacts with the build script before publishing or deploying." });
  }
  if (files.some(f => /routes|controllers|api|handlers/i.test(f))) flows.push({ name: "Request handling", detail: "Inspect routes/controllers/api directories for entrypoints and request flow." });
  if (files.some(f => /models|schema|migrations|db/i.test(f))) flows.push({ name: "Data model", detail: "Check models/schema/migrations for data structures and persistence flow." });
  if (files.some(f => /components|pages|app|ui/i.test(f))) flows.push({ name: "UI rendering", detail: "Review components/pages/app directories for screen composition and state flow." });
  if (has("Dockerfile")) flows.push({ name: "Containerization", detail: "Dockerfile defines runtime packaging; align local env with container build." });
  if (!flows.length) flows.push({ name: "Start at README", detail: "No obvious flow directories detected; begin with README and main entry files." });
  return flows.slice(0, 6);
}

function buildArchitecture(files, maxDepth) {
  const root = {};
  for (const f of files) {
    const parts = f.split("/");
    if (parts.length > maxDepth + 1) continue;
    let node = root;
    parts.forEach((p, idx) => {
      node.children ??= {};
      node.children[p] ??= { children: idx === parts.length - 1 ? null : {} };
      if (idx < parts.length - 1) node = node.children[p];
    });
  }
  const lines = [];
  function walk(node, prefix, depth) {
    const entries = Object.entries(node.children || {}).sort(([a], [b]) => a.localeCompare(b));
    entries.forEach(([name, child], i) => {
      const last = i === entries.length - 1;
      lines.push(`${prefix}${last ? "└── " : "├── "}${name}${child.children ? "/" : ""}`);
      if (child.children && depth < maxDepth) walk(child, prefix + (last ? "    " : "│   "), depth + 1);
    });
  }
  walk(root, "", 0);
  return lines.slice(0, 120);
}

function extractDescription(readme, pkgJson) {
  if (pkgJson) { try { const p = JSON.parse(pkgJson); if (p.description) return p.description; } catch {} }
  if (!readme) return "No project description detected. Add a short summary to README.md.";
  const blocks = readme.split(/\r?\n\s*\r?\n/);
  for (const block of blocks) {
    const lines = block.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
    if (!lines.length) continue;
    const first = lines[0];
    if (first.startsWith("#")) continue;
    if (first.startsWith(">") || first.startsWith("```") || first.startsWith("~~~") || first.startsWith("|") || first.startsWith("<")) continue;
    if (first.startsWith("---") || first.startsWith("===")) continue;
    if (first.startsWith("![") || first.startsWith("[![")) continue;
    if (/^\[[^\]]+\]\([^)]+\)$/.test(first)) continue;
    if (/^[-*+]\s/.test(first) || /^\d+\.\s/.test(first)) continue;
    const text = lines.join(" ").replace(/\s+/g, " ").trim();
    if (text.length <= 20) continue;
    const sentenceEnd = text.search(/[.!?](?:\s|$)/);
    if (sentenceEnd >= 20 && sentenceEnd < 260) return text.slice(0, sentenceEnd + 1);
    return text.slice(0, 260).trim();
  }
  return "No project description detected. Add a short summary to README.md.";
}

function renderOnboarding({ root, scan, signals }) {
  const name = basename(root);
  const lang = signals.languages.length ? signals.languages.map(x => `- ${x.lang}: ${x.count} files`).join("\n") : "- Not detected";
  const keys = signals.keyFiles.length ? signals.keyFiles.map(f => `- \`${f}\``).join("\n") : "- No standard key files detected";
  const setup = signals.setup.map(s => `- ${s}`).join("\n");
  const flows = signals.flows.map(f => `- **${f.name}:** ${f.detail}`).join("\n");
  const arch = signals.architecture.length ? "```text\n" + signals.architecture.join("\n") + "\n```" : "_No files scanned._";
  const tasks = [];
  if (signals.todos.length) tasks.push(...signals.todos.map(t => `- [ ] \`${t.kind}\` in \`${t.file}:${t.line}\` — ${t.text || "(no description)"}`));
  if (!signals.readmePath) tasks.push("- [ ] Add a README with project purpose, setup, and usage.");
  if (!signals.keyFiles.some(f => /CONTRIBUTING/i.test(f))) tasks.push("- [ ] Add CONTRIBUTING.md with development and PR guidelines.");
  if (!signals.keyFiles.some(f => /^LICENSE/i.test(basename(f)))) tasks.push("- [ ] Add a LICENSE file.");
  if (!signals.keyFiles.some(f => /test|spec/i.test(f)) && !scan.files.some(f => /\.test\.|\.spec\.|tests?\//i.test(f))) tasks.push("- [ ] Add an initial test and a CI workflow.");
  if (!tasks.length) tasks.push("- [ ] Look for open issues labeled `good first issue` or `help wanted`.");

  return [
    `# ONBOARDING.md — ${name}`,
    "",
    "> Generated by [repo-context](https://github.com/jerry11-tech/repo-context). Review and refine before committing.",
    "",
    "## Project snapshot",
    signals.description,
    "",
    "## Repository stats",
    `- Scanned files: ${scan.files.length}`,
    `- Scanned directories: ${scan.dirs}`,
    "- Detected languages:",
    lang,
    "",
    "## Key files",
    keys,
    "",
    "## Architecture map (top levels)",
    arch,
    "",
    "## Setup",
    setup,
    "",
    "## Key flows",
    flows,
    "",
    "## Good first tasks",
    tasks.slice(0, 12).join("\n"),
    "",
    "## Notes for maintainers",
    "- Keep this file close to reality: update setup commands and architecture when they change.",
    "- Add labels like `good first issue` and `help wanted` to make contributor entry easier.",
    "- If this is an OSS project, include a short \"first PR\" checklist in CONTRIBUTING.md.",
    ""
  ].join("\n");
}