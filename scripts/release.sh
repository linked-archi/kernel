#!/usr/bin/env bash
# Makes a release of the kernel: checks the repository and the bundled assets, sets the version, runs the checks at
# it, then commits and tags it. The tag, pushed, starts .github/workflows/kernel.yml, which stages the package on
# npm. RELEASING.md says who approves it then, and has the same release a command at a time.
#
# Usage: scripts/release.sh <version> [--dry-run] [--push]
#
#   scripts/release.sh 0.2.0 --dry-run   what it would change and do; changes nothing
#   scripts/release.sh 0.2.0             makes the release commit and its tag here, and says how to push them
#   scripts/release.sh 0.2.0 --push      ... then pushes main, waits for its checks to pass, and pushes the tag
#   --help                               this
#
# A version with a label, such as 0.2.0-rc.1, is a pre-release: npm lists it under next, not latest.
#
# It stops at the first problem it finds; a dry run lists every problem instead. Whatever ends a run before its
# commit, a failed check or an interrupt, the version is put back, and nothing is changed. Should the checks fail on
# the main it pushed, it pushes no tag. Run with --push after a run without it, it pushes the tag that run made.
# Waiting for the checks on GitHub, it asks GitHub's API, which answers 60 requests an hour without a token;
# GH_TOKEN, if set, raises that.
set -euo pipefail
# This file, by its absolute path, taken before the directory changes: it may be started from any folder, by a
# relative path. Not by $(cd ... && pwd): with CDPATH in the environment, a cd to a relative folder looks for it in
# CDPATH's folders first, and prints the one it enters.
case $0 in /*) SELF=$0 ;; *) SELF=$PWD/$0 ;; esac
cd "$(dirname "$SELF")/.."

BRANCH=main
PACKAGE=@linked.archi/kernel
CI_WORKFLOW=kernel.yml
CI_POLL=30       # seconds between two looks at the run
CI_TIMEOUT=1800  # seconds to wait for it

# The comments above, without their marks.
usage() { awk 'NR > 1 { if (!/^#/) exit; sub(/^# ?/, ""); print }' "$SELF"; }
die() { echo "release: $*" >&2; exit 1; }
step() { echo "▸ $*"; }
note() { echo "  $*"; }

DRY_RUN=false PUSH=false VERSION=''
for arg in "$@"; do
  case "$arg" in
    --dry-run) DRY_RUN=true ;;
    --push) PUSH=true ;;
    -h | --help) usage; exit 0 ;;
    -*) die "no option $arg (--help lists them)" ;;
    *) [ -z "$VERSION" ] || die "one version, not $VERSION and $arg"; VERSION=${arg#v} ;;
  esac
done
[ -n "$VERSION" ] || { usage >&2; exit 2; }
# What the workflow takes for a tag: a release, or with a label a pre-release.
semver='^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)(-[0-9A-Za-z.-]+)?$'
[[ $VERSION =~ $semver ]] || die "a version is <major>.<minor>.<patch>, such as 0.2.0 or 0.2.0-rc.1, not $VERSION"
TAG=v$VERSION

# A reason not to release. It stops a release; a dry run lists every one and goes on.
problems=0
problem() {
  $DRY_RUN || die "$*"
  echo "  ✗ $*" >&2
  problems=$((problems + 1))
}

newer() {  # newer <a> <b>: the <major>.<minor>.<patch> of version a comes after that of version b
  local a b i
  IFS=. read -r -a a <<< "${1%%-*}"
  IFS=. read -r -a b <<< "${2%%-*}"
  for i in 0 1 2; do
    if [ "${a[i]}" -gt "${b[i]}" ]; then return 0; fi
    if [ "${a[i]}" -lt "${b[i]}" ]; then return 1; fi
  done
  return 1
}

# ── The checks on GitHub ──

ci_run() {  # ci_run <commit>: GitHub's account of the workflow's run for the push of the commit to main, as JSON
  local token=${GH_TOKEN:-${GITHUB_TOKEN:-}} auth
  auth=()
  [ -z "$token" ] || auth=(-H "Authorization: Bearer $token")
  curl -fsS ${auth[@]+"${auth[@]}"} -H 'Accept: application/vnd.github+json' \
    "https://api.github.com/repos/$REPO/actions/workflows/$CI_WORKFLOW/runs?head_sha=$1&branch=$BRANCH&event=push&per_page=1"
}

json_field() {  # json_field <name>: the first value of that name in the JSON read, a string or null
  { grep -oE "\"$1\": *(\"[^\"]*\"|null)" || true; } | sed -n '1{s/^[^:]*: *//;s/"//g;p;}'
}

wait_for_ci() {  # wait_for_ci <commit>: returns once the checks have passed on the commit; stops the release otherwise
  local sha=$1 waited=0 misses=0 seen='' run status conclusion url
  while :; do
    if run=$(ci_run "$sha" 2> /dev/null); then
      misses=0
      status=$(json_field status <<< "$run")
      conclusion=$(json_field conclusion <<< "$run")
      url=$(json_field html_url <<< "$run")
      if [ "$status" = completed ]; then
        [ "$conclusion" = success ] ||
          die "the checks on $sha: $conclusion, $url. $TAG is not pushed. Once main is fixed: git tag -d $TAG, and release again"
        note "passed: $url"
        return 0
      fi
      [ "${status:-not started}" = "$seen" ] || note "${status:-not started}${url:+: $url}"
      seen=${status:-not started}
    else
      misses=$((misses + 1))
      [ "$misses" -lt 5 ] ||
        die "GitHub's API does not answer, or its rate limit is spent (GH_TOKEN raises it). Once the checks pass: git push origin $TAG"
    fi
    [ "$waited" -lt "$CI_TIMEOUT" ] ||
      die "the checks have not finished in $((CI_TIMEOUT / 60)) minutes. Once they pass: git push origin $TAG"
    sleep "$CI_POLL"
    waited=$((waited + CI_POLL))
  done
}

# ── 1. The repository, the version and its tag ──

step "The repository"
# Its own repository: were the kernel's .git missing, git would find a repository around it, and release that.
[ "$(git rev-parse --show-toplevel 2> /dev/null)" = "$(pwd -P)" ] || die "$(pwd -P) is not a git repository's root"
START=$(git rev-parse HEAD)
# The address as it is written, not as a rewrite rule (url.<base>.insteadOf) would have git reach it.
ORIGIN=$(git config --get remote.origin.url) || die "the repository has no remote origin"
REPO=$(sed -E 's#.*github\.com[:/]##; s#/+$##; s#\.git$##' <<< "$ORIGIN")
repo_name='^[A-Za-z0-9._-]+/[A-Za-z0-9._-]+$'
[[ $REPO =~ $repo_name ]] || REPO=

branch=$(git rev-parse --abbrev-ref HEAD)
[ "$branch" = "$BRANCH" ] || problem "HEAD is $branch, not $BRANCH"
if [ -n "$(git status --porcelain)" ]; then
  git status --short >&2
  problem "the working tree has changes: commit or stash them first"
fi
if git fetch --quiet --tags origin "$BRANCH"; then
  behind=$(git rev-list --count "HEAD..origin/$BRANCH")
  [ "$behind" -eq 0 ] || problem "HEAD is $behind commit(s) behind origin/$BRANCH: pull first"
  ahead=$(git rev-list --count "origin/$BRANCH..HEAD")
  [ "$ahead" -eq 0 ] || note "$ahead commit(s) not on origin yet, which the release includes"
else
  problem "could not fetch $BRANCH and the tags from origin"
fi

RESUME=false
if git ls-remote --exit-code --tags origin "refs/tags/$TAG" > /dev/null 2>&1; then
  problem "$TAG is on origin already: $VERSION is released"
elif git rev-parse -q --verify "refs/tags/$TAG" > /dev/null; then
  if [ "$(git rev-parse "$TAG^{commit}")" = "$START" ]; then
    RESUME=true
    note "$TAG is on HEAD already, made by an earlier run: it is pushed as it is"
  else
    problem "$TAG is on $(git rev-parse --short "$TAG^{commit}") already, not on HEAD (git tag -d $TAG, if it is a leftover)"
  fi
fi

# The last release, not the last pre-release: 0.2.0 comes after 0.2.0-rc.1, and so does 0.2.0-rc.2.
LAST=$(git tag --list 'v*' --sort=-v:refname |
  awk -v tag="$TAG" '!found && /^v[0-9]+\.[0-9]+\.[0-9]+$/ && $0 != tag { print substr($0, 2); found = 1 }')
if [ -z "$LAST" ]; then
  note "the first release"
elif newer "$VERSION" "$LAST"; then
  note "the last release is $LAST"
else
  problem "$VERSION is not newer than the last release, $LAST"
fi

if $PUSH; then
  [ -n "$REPO" ] || problem "--push waits for the checks on GitHub, and origin ($ORIGIN) is not on GitHub"
  command -v curl > /dev/null || problem "--push needs curl, to ask GitHub's API about the checks"
fi

# ── 2. The bundled assets: a release carries them as meta.linked.archi publishes them ──

step "The bundled assets"
if $RESUME; then
  note "not again: $TAG was made by an earlier run"
elif compared=$(npm run --silent sync-assets -- --check --online 2>&1); then
  note "as meta.linked.archi has them"
else
  sed 's/^/  /' <<< "$compared" >&2
  problem "the bundled assets are not what meta.linked.archi has, or it did not answer (RELEASING.md, step 1)"
fi

# ── 3. The version ──

step "The version"
was=$(node -p 'require("./package.json").version')
# package-lock.json has the version twice: both, where they differ.
locked=$(node -p 'const lock = require("./package-lock.json");
  [...new Set([lock.version, lock.packages[""].version])].join(" and ")')
SET=false
if [ "$was" = "$VERSION" ]; then
  if [ "$locked" = "$VERSION" ]; then
    note "$VERSION already, in package.json and package-lock.json"
  else
    problem "package.json says $VERSION, and package-lock.json $locked: npm install --package-lock-only puts it right"
  fi
elif $RESUME; then
  problem "$TAG is on HEAD, but HEAD is not the release: package.json says $was"
else
  SET=true
  note "$was becomes $VERSION, in package.json and package-lock.json"
fi

# ── 4. The checks at the version: whatever ends the run before its commit, the version is put back ──

step "Typecheck and tests at $VERSION"
put_back() { git checkout --quiet HEAD -- package.json package-lock.json; }
if $RESUME; then
  note "not again: $TAG was made by an earlier run"
elif $DRY_RUN; then
  note "would run npm run typecheck and npm test"
else
  if $SET; then
    trap put_back EXIT  # a failure, and an interrupt too
    npm version "$VERSION" --no-git-tag-version > /dev/null || die "npm version $VERSION failed, and nothing is changed"
  fi
  { npm run typecheck && npm test; } || die "the checks failed, and nothing is changed"
fi

# ── 5. The commit and the tag ──

step "Committing and tagging"
if $RESUME; then
  note "$TAG is on $(git log -1 --format='%h %s')"
elif $DRY_RUN; then
  if $SET; then note "would commit \"Release kernel $VERSION\" and tag it $TAG"; else note "would tag HEAD $TAG"; fi
else
  if $SET; then
    git add -- package.json package-lock.json
    git commit --quiet -m "Release kernel $VERSION" || die "the commit failed, and nothing is changed"
    trap - EXIT
  fi
  git tag -a "$TAG" -m "Release kernel $VERSION"
  note "$TAG is on $(git log -1 --format='%h %s')"
fi

# ── 6. Pushing ──

step "Pushing"
if $DRY_RUN; then
  if $PUSH; then note "would push $BRANCH, wait for its checks to pass, and push $TAG"; else note "not without --push"; fi
  echo
  if [ "$problems" -gt 0 ]; then
    echo "Dry run, nothing changed. The $problems problem(s) above would stop the release."
    exit 1
  fi
  echo "Dry run, nothing changed. The release would go through."
  exit 0
fi
if ! $PUSH; then
  note "nothing is pushed. To publish $TAG: scripts/release.sh $VERSION --push"
  note "or by hand: push $BRANCH, and once its checks pass${REPO:+ (https://github.com/$REPO/actions/workflows/$CI_WORKFLOW)}, push $TAG"
  if ! $RESUME; then
    if [ "$(git rev-parse HEAD)" != "$START" ]; then
      note "to undo it instead: git tag -d $TAG && git reset --hard $(git rev-parse --short "$START")"
    else
      note "to undo it instead: git tag -d $TAG"
    fi
  fi
  exit 0
fi
git push origin "$BRANCH"
step "Waiting for the checks on $(git rev-parse --short HEAD)"
wait_for_ci "$(git rev-parse HEAD)"
git push origin "$TAG"
echo
echo "$TAG is pushed. Its run stages $PACKAGE@$VERSION on npm once the reviewer of the environment npm approves it:"
note "https://github.com/$REPO/actions/workflows/$CI_WORKFLOW"
note "then npm's approval, the check of what npm has, and the consumers' pins: RELEASING.md, steps 4 to 7"
