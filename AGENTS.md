# AGENTS.md

This is the standalone Axhub Make publishing repository.

- Use `pnpm` for this repository's development, tests, and release scripts.
- Do not force `pnpm` in published runtime or generated client projects. User environments may be Windows, may not have Git, and may not have pnpm; prefer `npm`/`npx`-safe flows outside development-only docs or scripts.
- Keep `vendor/` committed; it contains required vendor artifacts for standalone builds.
- Do not commit local runtime data, build outputs, caches, or generated project metadata.
- Under `client/.axhub/make/`, keep only `client.json`, `axhub.config.json`, `README.md`, and the template seed `sidebar-tree.json` in Git.

## Constitution: GitHub install prompts

- Do **not** push code or update GitHub install prompts on ordinary iterations.
- Only when the user **explicitly confirms a GitHub release/publish**: update [`docs/start-axhub-make-with-ai.md`](docs/start-axhub-make-with-ai.md) (and README prompt blocks if needed), push, and paste the final copy-paste install prompt (raw GitHub URL) in the chat.
- Local doc drafts and chat prompt drafts are fine without pushing.
- Release scripts (`scripts/release-make.mjs`) must remind or check that install-prompt docs cover the shipped behavior before `--confirm-publish`.
