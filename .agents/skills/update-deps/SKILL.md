---
name: update-deps
description: Move the pinned dependencies to their latest targets, verify, and open a pull request.
disable-model-invocation: true
---

Land a dependency update as one reviewed pull request. Read "Keeping dependencies current" in `CONTRIBUTING.md` for what a pin is and how the pin files stay in step.

1. **Branch.** Start from an up-to-date, clean `main`, then create `deps/update-<YYYY-MM-DD>`. Done when `git status` is clean on the new branch.
2. **Survey.** Run `vp run deps`. Exit 0 means every pin is at its target: report that and stop. Otherwise read the table; a major `bump` or a deprecated pin is where a breaking change hides.
3. **Update.** Run `vp run deps update`. It moves the pins, refreshes lockfiles, goldens, and snapshots, then runs `vp run ready`. When a step fails, the moved pins stay in the working tree: fix the cause at the abstraction that owns it (a template, an integration, a pin rule in `packages/integrations/src/deps`), then run `vp run deps update` again. Done when it prints `Repository checks passed`. CI verifies every stack the pins reach on the pull request.
   - **24-hour release age policy.** Keep the 24-hour `minimumReleaseAge` protection enabled (never disable it in pnpm or in generated `bunfig.toml`, and never keep `minimumReleaseAgeExclude` entries in `pnpm-workspace.yaml`). `vp run deps` and `vp run deps update` filter npm package releases by the 24-hour cutoff and pick the newest release at least 24 hours old (Node.js LTS follows `nodejs.org/dist/index.json` without an age cutoff). If a transitive npm dependency published within 24 hours still triggers `ERR_PNPM_MINIMUM_RELEASE_AGE_VIOLATION` or a Bun `minimum-release-age` failure in CI, step the parent pin back to a `>=24h` release without adding `minimumReleaseAgeExclude`, refresh lockfiles, goldens, and snapshots, and finish remaining updates with `vp run deps update <pattern>` or `vp run ready` instead of an unfiltered `vp run deps update` rerun.
4. **Check.** Run `vp check` and `vp run ready`. Done when both pass on the final tree.
5. **Commit.** One commit, `chore(deps): update pinned dependencies`, authored as the configured git user with no `Co-authored-by` trailer. A tool that appends one gets bypassed with `git commit-tree`.
6. **Pull request.** Push the branch and run `gh pr create` against `main`. The body lists each moved pin as `name: old → new` with its bump, and names every breaking change you handled and where. Done when the pull request's `ci` check passes; hand its URL to the user. A failing `verify` job names the stack and ends with its log; fix the cause as in step 3.
