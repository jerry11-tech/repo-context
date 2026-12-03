# repo-context

Generate a practical `ONBOARDING.md` for any repository.

`repo-context` scans a codebase and creates a contributor-friendly onboarding document with:

- **Project snapshot** — inferred description
- **Architecture map** — top-level structure
- **Key files** — manifests, configs, docs
- **Setup steps** — inferred from common manifests/scripts
- **Key flows** — likely development/request/UI/data flows
- **Good first tasks** — TODO/FIXME hints and missing-contributor-doc checks

## Why

New contributors often bounce because setup, structure, and "where to start" are unclear. Maintainers know the answers, but they rarely have time to write them down. `repo-context` gives you a solid first draft in seconds.

## Install / Run

Requires Node.js 18+.

```bash
# Run directly from a local clone
node bin/cli.js /path/to/repo --out ONBOARDING.md

# Or install globally from source
npm install -g .
repo-context . --out ONBOARDING.md
```

## Usage

```bash
repo-context [path] [--out ONBOARDING.md] [--max-depth 3] [--max-files 4000]
```

| Option | Default | Description |
|---|---:|---|
| `path` | `.` | Repository directory to scan |
| `--out`, `-o` | `ONBOARDING.md` | Output file path |
| `--max-depth` | `3` | Depth for architecture map |
| `--max-files` | `4000` | Max files to scan |
| `--help`, `-h` | - | Show help |
| `--version`, `-v` | - | Show version |

## Example output

The generated file includes sections like:

```md
# ONBOARDING.md — my-project

## Project snapshot
...

## Architecture map (top levels)
...

## Setup
- Install dependencies: `npm install`
- Run dev: `npm run dev`

## Good first tasks
- [ ] `TODO` in `src/api.js:42` — handle empty response
```

## Development

```bash
npm test
```

## Design notes

- **Heuristic, not magical.** It infers setup and flows from common patterns; always review the output.
- **Fast local scan.** No API calls, no code execution from target repos.
- **Monorepo-aware.** Setup commands run from the directory that owns each manifest.
- **Safe defaults.** Skips common generated/vendor directories, env files, credential files, SSH/private keys, and binary artifacts.
- **Readable snapshots.** Joins wrapped README paragraphs and trims to the first full sentence.

## License

MIT