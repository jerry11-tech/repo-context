#!/usr/bin/env node
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { generateOnboarding } from "../src/index.js";

function parseArgs(argv) {
  const args = { dir: ".", out: "ONBOARDING.md", maxDepth: 3, maxFiles: 4000 };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--out" || a === "-o") args.out = argv[++i];
    else if (a === "--max-depth") args.maxDepth = Number(argv[++i] || 3);
    else if (a === "--max-files") args.maxFiles = Number(argv[++i] || 4000);
    else if (a === "--help" || a === "-h") args.help = true;
    else if (a === "--version" || a === "-v") args.version = true;
    else if (!a.startsWith("-")) args.dir = a;
  }
  return args;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    console.log([
      "repo-context - generate ONBOARDING.md for a repository",
      "",
      "Usage:",
      "  repo-context [path] [--out ONBOARDING.md] [--max-depth 3] [--max-files 4000]",
      "",
      "Options:",
      "  -o, --out         Output file path (default: ONBOARDING.md)",
      "  --max-depth       Max directory depth for architecture map (default: 3)",
      "  --max-files       Max files to scan (default: 4000)",
      "  -h, --help        Show help",
      "  -v, --version     Show version"
    ].join("\n"));
    return;
  }
  if (args.version) {
    const pkg = JSON.parse(await readFile(new URL("../package.json", import.meta.url), "utf8"));
    console.log(pkg.version);
    return;
  }
  const dir = resolve(process.cwd(), args.dir);
  const out = resolve(process.cwd(), args.out);
  const result = await generateOnboarding({ dir, out, maxDepth: args.maxDepth, maxFiles: args.maxFiles });
  console.log(`Wrote ${result.outPath}`);
  console.log(`Scanned ${result.scannedFiles} files across ${result.scannedDirs} directories.`);
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;
if (isMain) {
  main().catch((err) => {
    console.error(err?.stack || String(err));
    process.exit(1);
  });
}