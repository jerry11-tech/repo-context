import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { generateOnboarding } from "../src/index.js";

test("generates ONBOARDING.md with key sections", async () => {
  const dir = await mkdtemp(join(tmpdir(), "repo-context-"));
  try {
    await mkdir(join(dir, "src"), { recursive: true });
    await mkdir(join(dir, ".github", "workflows"), { recursive: true });
    await mkdir(join(dir, "bin"), { recursive: true });
    await writeFile(join(dir, "package.json"), JSON.stringify({
      name: "sample",
      description: "Sample project",
      scripts: { dev: "vite", test: "vitest", build: "vite build" }
    }, null, 2));
    await writeFile(join(dir, "README.md"), "# Sample\n\nSample project for testing.\n");
    await writeFile(join(dir, ".github", "workflows", "ci.yml"), "name: CI\n");
    await writeFile(join(dir, "bin", "cli.js"), "#!/usr/bin/env node\n");
    await writeFile(join(dir, "src", "index.js"), "// " + "TO" + "DO: add validation\nexport const x = 1;\n");

    const out = join(dir, "ONBOARDING.md");
    const result = await generateOnboarding({ dir, out, maxDepth: 3, maxFiles: 1000 });
    const md = await readFile(out, "utf8");

    assert.equal(result.outPath, out);
    assert.match(md, /# ONBOARDING.md — /);
    assert.match(md, /## Setup/);
    assert.match(md, /npm install/);
    assert.match(md, /## Good first tasks/);
    assert.match(md, /TODO/);
    assert.match(md, /Architecture map/);
    assert.match(md, /\.github/);
    assert.match(md, /bin\//);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("handles monorepos and ignores secrets/artifacts", async () => {
  const dir = await mkdtemp(join(tmpdir(), "repo-context-mono-"));
  try {
    await mkdir(join(dir, "frontend", ".vercel"), { recursive: true });
    await mkdir(join(dir, "backend"), { recursive: true });

    await writeFile(join(dir, "README.md"), "# Monorepo\n\nA monorepo with a Next.js frontend and FastAPI backend.\n");
    await writeFile(join(dir, "frontend", "package.json"), JSON.stringify({
      name: "frontend",
      scripts: { dev: "next dev", build: "next build" }
    }, null, 2));
    await writeFile(join(dir, "frontend", ".env"), "SECRET=value\n");
    await writeFile(join(dir, "frontend", ".vercel", "README.txt"), "> Why do I have a folder named \".vercel\" in my project?\n");
    await writeFile(join(dir, "backend", "requirements.txt"), "fastapi\n");
    await writeFile(join(dir, "backend", "app.db"), "not a real db\n");

    const out = join(dir, "ONBOARDING.md");
    await generateOnboarding({ dir, out, maxDepth: 3, maxFiles: 1000 });
    const md = await readFile(out, "utf8");

    assert.match(md, /A monorepo with a Next\.js frontend and FastAPI backend\./);
    assert.match(md, /cd frontend && npm install/);
    assert.match(md, /pip install -r backend\/requirements\.txt/);
    assert.doesNotMatch(md, /Why do I have a folder/);
    assert.doesNotMatch(md, /frontend\/\.env/);
    assert.doesNotMatch(md, /\.vercel/);
    assert.doesNotMatch(md, /app\.db/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("joins wrapped README paragraphs and skips credential files", async () => {
  const dir = await mkdtemp(join(tmpdir(), "repo-context-readme-"));
  try {
    await mkdir(join(dir, "src"), { recursive: true });
    await mkdir(join(dir, "data"), { recursive: true });

    await writeFile(join(dir, "README.md"), "# Wrapped\n\nA local-first agent with a web\ndashboard and a Telegram bot.\n\nMore details.\n");
    await writeFile(join(dir, "src", "index.js"), "export const x = 1;\n");
    await writeFile(join(dir, "data", "credentials.json"), "{\"token\":\"secret\"}\n");
    await writeFile(join(dir, "id_rsa"), "private\n");
    await writeFile(join(dir, ".npmrc"), "//registry.npmjs.org/:_authToken=secret\n");
    await writeFile(join(dir, ".env.example"), "API_KEY=\n");

    const out = join(dir, "ONBOARDING.md");
    await generateOnboarding({ dir, out, maxDepth: 3, maxFiles: 1000 });
    const md = await readFile(out, "utf8");

    assert.match(md, /A local-first agent with a web dashboard and a Telegram bot\./);
    assert.doesNotMatch(md, /credentials\.json/);
    assert.doesNotMatch(md, /id_rsa/);
    assert.doesNotMatch(md, /\.npmrc/);
    assert.match(md, /\.env\.example/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
