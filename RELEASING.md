# Releasing the kernel

This repository publishes `@linked.archi/kernel` to public npm through its workflow,
`.github/workflows/kernel.yml`, as la-gram's workflow publishes la-gram-git. A tag `v<version>` packs the package
once and stages that file on npm by trusted publishing, with provenance. Two approvals publish it: the reviewer of
the GitHub environment `npm`, then a maintainer on npm, with two-factor authentication. la-gram, the workspace and
Metamodel Studio then pin the version exactly, with the registry's file in their lockfiles.

## What the workflow does

| Event | Jobs |
|---|---|
| a pull request, a push to `main`, *Run workflow* | `version`, `check`, `package`; nothing is published |
| a tag `v0.1.6` | the same, then `npm`: `@linked.archi/kernel@0.1.6` staged under the dist-tag `latest` |
| a tag `v0.2.0-rc.1` | the same, under the dist-tag `next` |

- **`version`** fails a run whose tag is not `v<version>` with `package.json`'s version.
- **`check`**: `npm run typecheck` and the unit tests. The timing tests run locally only (`npm test`): a shared
  runner's time varies with its neighbours'.
- **`package`**: `npm pack --ignore-scripts`, installed into an empty project, where it must say the version and
  carry `assets/` and `fixtures/` byte for byte as the repository has them. The file's SHA-256 and npm integrity
  go to the run's summary: what the consumers' lockfiles will name. On a tag, the file is the run's artifact
  `kernel`, the one `npm` stages.
- **`npm`** (on a tag, after `check` and `package`): in the environment `npm`, `npm stage publish <file> --access
  public --tag <dist-tag> --provenance`, with npm 11.15.0 or later, which the job installs. npm takes the run's
  OIDC token for this repository, this workflow and the environment `npm`: no secret. The trusted publisher may
  only stage, not publish nor change dist-tags, so neither a changed workflow nor a GitHub account alone can
  publish a version.

## Before the first release through the workflow

Once, on GitHub, in the repository's *Settings*, by a maintainer:

1. **Environments:** `npm`, with a required reviewer and the deployment tag pattern `v*` only. With one
   maintainer, clear *Prevent self-review*.
2. **Rules › Rulesets:** `release tags`, the tags `v*`, which only maintainers may create, move or delete.

On npm, the package's *Settings › Trusted publishing*: GitHub Actions, the organization `linked-archi`, the
repository `kernel`, the workflow `kernel.yml` and the environment `npm`. Under *Allowed actions*, leave *Allow npm
publish* and *Allow npm dist-tag* unchecked: `npm stage publish`, always allowed, is all the workflow runs. A
configuration no release has used expires 48 hours after it is made: add it just before the release, or delete
it and add it again. [npm trusted publishing](https://docs.npmjs.com/trusted-publishers/),
[staged publishing](https://docs.npmjs.com/staged-publishing)

## Each release

`scripts/release.sh` makes steps 1 to 3 below, on `main`. It checks the repository, the tag and that the assets are
the site's, sets the version unless `package.json` says it already, runs `npm run typecheck` and `npm test`, commits
and tags. With `--push` it pushes `main`, waits for the workflow's checks on it, and pushes the tag only once they
have passed. It syncs nothing: where the assets differ it stops, and step 1 is done by hand. Steps 4 to 7 follow it.

```sh
scripts/release.sh 0.1.7 --dry-run   # what it would do, and every reason not to; changes nothing
scripts/release.sh 0.1.7 --push
```

A command at a time, for `0.1.7`:

1. **Assets as the site has them.** `npm run sync-assets -- --check --online` lists nothing as differing; else
   `npm run sync-assets`, and commit what it changed.
2. **The version**, on a branch from an up-to-date `main`: `npm version 0.1.7 --no-git-tag-version`, then
   `npm run typecheck && npm test`, a commit, and the merge into `main` once the workflow's checks pass.
3. **The tag**, on `main`, pulled: `node -p 'require("./package.json").version'` says `0.1.7`; then
   `git tag -a v0.1.7 -m "Release kernel 0.1.7"` and `git push origin v0.1.7`.
4. **The run's approval.** In *Actions*, the run waits at `npm` for the environment's reviewer: *Review
   deployments*, then approve. `package`'s summary gives the file's SHA-256 and integrity.
5. **npm's approval**, with two-factor authentication: the package's *Staged Packages* tab on npmjs.com,
   *Approve*; or `npm stage list @linked.archi/kernel` for its id, then `npm stage approve <stage-id>`. Until
   then `npm install @linked.archi/kernel@0.1.7` finds nothing.
6. **Checked:** `npm view @linked.archi/kernel@0.1.7 dist.integrity` says the integrity of `package`'s
   summary, and the version's page on npmjs.com shows its provenance.
7. **The consumers**, each its own change: la-gram (`package.json` and its packages' peers), Metamodel Studio
   (`devDependencies`) and the workspace (`vendor/`, from `npm pack @linked.archi/kernel@0.1.7`) name `0.1.7`
   exactly, and their lockfiles the registry's integrity. Each installs clean (`npm ci`) and runs its checks.

```console
$ npm view @linked.archi/kernel@0.1.7 dist.integrity
sha512-…
```

## By hand

`0.1.5` was published by hand on 2026-12-01: `npm pack --ignore-scripts --pack-destination dist/npm`, then
`npm publish ./dist/npm/linked.archi-kernel-0.1.5.tgz --ignore-scripts --access public`, and the registry's file
compared with it by `cmp`; without provenance. From `0.1.6`, the workflow publishes.
