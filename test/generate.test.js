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