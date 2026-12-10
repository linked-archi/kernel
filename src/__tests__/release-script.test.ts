/**
 * `scripts/release.sh`, run in a disposable repository with an origin beside it: what stops a release, what it
 * commits and tags, and that the tag follows `main` to the origin only once the checks have passed there. npm runs
 * the repository's own stand-ins for the asset check, the typecheck and the tests; a `curl` beside the repository
 * answers as GitHub's API would, and a `sleep` beside it notes the wait and returns. Nothing here reaches a network.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { spawn, spawnSync } from 'node:child_process';
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), '../../scripts/release.sh');
const NAME = '@linked.archi/kernel';
/** The origin as the repository names it; git reaches the bare repository beside it (`url.<base>.insteadOf`). */
const GITHUB = 'https://github.com/linked-archi/kernel.git';
/** The same origin, as a checkout over SSH names it. */
const GITHUB_SSH = 'git@github.com:linked-archi/kernel.git';

/**
 * The environment of every command: no git or npm setting of whoever runs the tests (a signing key, a hook, the
 * directory of a script that started them), no token, no question asked at a terminal, and no SSH: a command that
 * missed the origin beside the repository could sign in nowhere.
 */
const ENV: Record<string, string> = {
  ...Object.fromEntries(
    Object.entries(process.env).filter(
      (entry): entry is [string, string] => entry[1] !== undefined && !/^(GIT_|npm_|GH_TOKEN$|GITHUB_TOKEN$)/.test(entry[0]),
    ),
  ),
  GIT_CONFIG_GLOBAL: '/dev/null',
  GIT_CONFIG_NOSYSTEM: '1',
  GIT_TERMINAL_PROMPT: '0',
  GIT_SSH_COMMAND: 'false',
  GIT_AUTHOR_NAME: 'Release Test',
  GIT_AUTHOR_EMAIL: 'release@example.invalid',
  GIT_COMMITTER_NAME: 'Release Test',
  GIT_COMMITTER_EMAIL: 'release@example.invalid',
  npm_config_update_notifier: 'false',
};

interface Repository {
  root: string;
  /** The checkout the script runs in. */
  work: string;
  /** The bare repository its origin is. */
  origin: string;
  bin: string;
  /** What the stand-in checks ran at, a line each: `typecheck 0.1.9`. */
  checks: string;
  /** What the last run asked `curl`, a line a call. */
  asked: string;
  /** The seconds the last run waited between two looks at the checks, a line a wait. */
  slept: string;
}

const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

function git(cwd: string, ...args: string[]): string {
  const result = spawnSync('git', args, { cwd, encoding: 'utf8', env: ENV });
  if (result.status !== 0) throw new Error(`git ${args.join(' ')}: ${result.stderr}`);
  return result.stdout.trim();
}

function json(file: string, value: unknown): void {
  writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`);
}

/** package.json and package-lock.json at a version, as `npm version` leaves them. */
function setVersion(work: string, version: string): void {
  json(join(work, 'package.json'), {
    name: NAME,
    version,
    private: true,
    scripts: {
      'sync-assets': 'node scripts/sync-assets.mjs',
      typecheck: 'node scripts/checks.mjs typecheck',
      test: 'node scripts/checks.mjs test',
    },
  });
  json(join(work, 'package-lock.json'), {
    name: NAME,
    version,
    lockfileVersion: 3,
    requires: true,
    packages: { '': { name: NAME, version } },
  });
}

/** A checkout at `version`, released as `v<version>`, with its origin. */
function repository(version = '0.1.8'): Repository {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'kernel-release-')));
  roots.push(root);
  const repo = {
    root,
    work: join(root, 'kernel'),
    origin: join(root, 'origin.git'),
    bin: join(root, 'bin'),
    checks: join(root, 'checks.log'),
    asked: join(root, 'curl.log'),
    slept: join(root, 'sleep.log'),
  };
  mkdirSync(join(repo.work, 'scripts'), { recursive: true });
  mkdirSync(repo.bin);
  copyFileSync(SCRIPT, join(repo.work, 'scripts/release.sh'));
  setVersion(repo.work, version);
  // The asset check: it may only compare, and with the published site.
  writeFileSync(
    join(repo.work, 'scripts/sync-assets.mjs'),
    `if (process.argv.slice(2).join(' ') !== '--check --online') { console.error('not a check'); process.exit(2); }
const differ = process.env.ASSETS_DIFFER === '1';
console.log(differ ? '271 unchanged, 1 differ, 0 missing\\n  differs  catalog.ttl' : '272 unchanged, 0 differ, 0 missing');
process.exit(differ ? 1 : 0);
`,
  );
  // The typecheck and the tests: each notes the version it ran at, then fails or waits when the test says so.
  writeFileSync(
    join(repo.work, 'scripts/checks.mjs'),
    `import { appendFileSync, readFileSync } from 'node:fs';
const check = process.argv[2];
appendFileSync(process.env.CHECKS_LOG, check + ' ' + JSON.parse(readFileSync('package.json', 'utf8')).version + '\\n');
if (process.env.CHECKS_WAIT === check) await new Promise((done) => setTimeout(done, 30_000));
process.exit(process.env.CHECKS_FAIL === check ? 1 : 0);
`,
  );
  // GitHub's API: the first call gets the first of the answers the test gives ($GITHUB_SAYS, a line of %% between
  // two), and so on; the last one stays. An empty answer is the API not answering, which curl reports by failing.
  writeFileSync(
    join(repo.bin, 'curl'),
    `#!/bin/sh
echo "$*" >> "$CURL_LOG"
answer=$(printf '%s\\n' "$GITHUB_SAYS" | awk -v n="$(wc -l < "$CURL_LOG")" '
  BEGIN { i = 1 } $0 == "%%" { i++; next } { a[i] = a[i] $0 "\\n" } END { printf "%s", a[n < i ? n + 0 : i] }')
[ -n "$answer" ] || exit 22
printf '%s\\n' "$answer"
`,
  );
  writeFileSync(join(repo.bin, 'sleep'), '#!/bin/sh\necho "$*" >> "$SLEEP_LOG"\n');
  for (const stub of ['curl', 'sleep']) chmodSync(join(repo.bin, stub), 0o755);

  git(repo.work, 'init', '--quiet', '-b', 'main');
  git(repo.work, 'add', '.');
  git(repo.work, 'commit', '--quiet', '-m', `The kernel at ${version}`);
  git(repo.work, 'tag', '-a', `v${version}`, '-m', `Release kernel ${version}`);
  git(root, 'init', '--quiet', '--bare', '-b', 'main', repo.origin);
  git(repo.work, 'remote', 'add', 'origin', GITHUB);
  git(repo.work, 'config', `url.${repo.origin}.insteadOf`, GITHUB);
  git(repo.work, 'push', '--quiet', 'origin', 'main', `v${version}`);
  return repo;
}

const RUN = 'https://github.com/linked-archi/kernel/actions/runs/1';
/** GitHub's answer for a commit's run, as far as the script reads it. */
function run(status: string, conclusion: string | null = null): string {
  return JSON.stringify({ total_count: 1, workflow_runs: [{ id: 1, status, conclusion, html_url: RUN }] }, null, 2);
}
/** Its answer for a commit whose run has not started. */
const NO_RUN = JSON.stringify({ total_count: 0, workflow_runs: [] }, null, 2);
/** Its API not answering. */
const NO_ANSWER = '';
/** What GitHub answers, a call after the other. */
const says = (...answers: string[]) => answers.join('\n%%\n');

/**
 * The script's environment for one run, the calls and waits of the run before forgotten. Unless a test says what
 * GitHub answers, the run the script would wait for has ended and not passed: a release that reaches GitHub unasked
 * stops there.
 */
function environment(repo: Repository, env: Record<string, string> = {}): Record<string, string> {
  for (const log of [repo.asked, repo.slept]) rmSync(log, { force: true });
  return {
    ...ENV,
    PATH: `${repo.bin}:${ENV.PATH}`,
    CHECKS_LOG: repo.checks,
    CURL_LOG: repo.asked,
    SLEEP_LOG: repo.slept,
    GITHUB_SAYS: says(run('completed', 'not_asked')),
    ...env,
  };
}

/** The script, run to its end. The time limit is for a script that waits where it should have stopped. */
function release(repo: Repository, args: string[], env: Record<string, string> = {}) {
  const result = spawnSync('bash', ['scripts/release.sh', ...args], {
    cwd: repo.work,
    encoding: 'utf8',
    timeout: 60_000,
    killSignal: 'SIGKILL',
    env: environment(repo, env),
  });
  return { status: result.status, out: result.stdout, err: result.stderr };
}

const head = (repo: Repository) => git(repo.work, 'rev-parse', 'HEAD');
const read = (file: string) => (existsSync(file) ? readFileSync(file, 'utf8') : '');
/** The commit a branch or a tag of the origin is on, or '' when the origin has none of that name. */
function onOrigin(repo: Repository, ref: string): string {
  const result = spawnSync('git', ['rev-parse', '-q', '--verify', `${ref}^{commit}`], { cwd: repo.origin, encoding: 'utf8', env: ENV });
  return result.status === 0 ? result.stdout.trim() : '';
}
/** Everything a run could change, here and on the origin. */
function state(repo: Repository) {
  return {
    head: head(repo),
    tags: git(repo.work, 'tag', '--list'),
    changes: git(repo.work, 'status', '--porcelain'),
    manifest: read(join(repo.work, 'package.json')),
    lock: read(join(repo.work, 'package-lock.json')),
    origin: git(repo.origin, 'for-each-ref', '--format=%(refname) %(objectname)'),
  };
}
function versions(repo: Repository): string[] {
  const lock = JSON.parse(read(join(repo.work, 'package-lock.json')));
  return [JSON.parse(read(join(repo.work, 'package.json'))).version, lock.version, lock.packages[''].version];
}

// Each test starts the script, git and npm some dozens of times: seconds, on a machine that is busy with the rest of
// the suite. The limit is for one test; a script that waits where it should have stopped is ended by its own.
describe.skipIf(process.platform === 'win32')('scripts/release.sh', { timeout: 60_000 }, () => {
  it('says how it is used, works from whatever folder it is started in, and refuses what is no version', () => {
    const repo = repository();
    const before = state(repo);
    const inScripts = (...args: string[]) =>
      spawnSync('bash', ['release.sh', ...args], { cwd: join(repo.work, 'scripts'), encoding: 'utf8', env: environment(repo) });

    const help = inScripts('--help');
    expect(help.status).toBe(0);
    expect(help.stdout).toContain('Usage: scripts/release.sh <version> [--dry-run] [--push]');
    expect(help.stdout).not.toMatch(/^#/m);
    const dry = inScripts('0.1.9', '--dry-run');
    expect(dry.stdout).toContain('Dry run, nothing changed. The release would go through.');
    expect(dry.status).toBe(0);

    const none = release(repo, []);
    expect(none.err).toContain('Usage: scripts/release.sh <version>');
    expect(none.status).toBe(2);
    expect(release(repo, ['1.9']).err).toContain('a version is <major>.<minor>.<patch>, such as 0.2.0 or 0.2.0-rc.1, not 1.9');
    expect(release(repo, ['0.1.9', '0.2.0']).err).toContain('one version, not 0.1.9 and 0.2.0');
    expect(release(repo, ['0.1.9', '--force']).err).toContain('no option --force');
    expect(state(repo)).toEqual(before);
    expect(read(repo.checks)).toBe('');
  });

  it('finds itself and its repository where CDPATH is set', () => {
    const repo = repository();
    const before = state(repo);
    const dry = release(repo, ['0.1.9', '--dry-run']);
    expect(dry.status).toBe(0);

    // With CDPATH in the environment, a cd to a relative folder goes to the first one of that name in CDPATH's
    // folders, and prints where it went: the repository's own scripts/, and one that is somewhere else.
    mkdirSync(join(repo.root, 'elsewhere/scripts'), { recursive: true });
    for (const CDPATH of ['.', join(repo.root, 'elsewhere')]) {
      expect(release(repo, ['0.1.9', '--dry-run'], { CDPATH })).toEqual(dry);
      const help = release(repo, ['--help'], { CDPATH });
      expect(help.out).toContain('Usage: scripts/release.sh <version> [--dry-run] [--push]');
      expect(help.status).toBe(0);
    }
    expect(state(repo)).toEqual(before);
  });

  it('lists every reason not to release in a dry run, and changes nothing', () => {
    const repo = repository();
    // Not committed, and package.json alone at the version asked for.
    const manifest = JSON.parse(read(join(repo.work, 'package.json')));
    json(join(repo.work, 'package.json'), { ...manifest, version: '0.1.7' });
    const before = state(repo);

    const dry = release(repo, ['0.1.7', '--dry-run', '--push'], { ASSETS_DIFFER: '1' });

    expect(dry.err).toContain('the working tree has changes');
    expect(dry.err).toContain('0.1.7 is not newer than the last release, 0.1.8');
    expect(dry.err).toContain('differs  catalog.ttl');
    expect(dry.err).toContain('the bundled assets are not what meta.linked.archi has');
    expect(dry.err).toContain('package.json says 0.1.7, and package-lock.json 0.1.8:');
    expect(dry.out).not.toContain('0.1.7 already');
    expect(dry.out).toContain('The 4 problem(s) above would stop the release.');
    expect(dry.status).toBe(1);
    expect(state(repo)).toEqual(before);
    expect(read(repo.checks)).toBe('');
  });

  it('says what a release would do in a dry run, a pre-release too, and changes nothing', () => {
    const repo = repository();
    const before = state(repo);

    const dry = release(repo, ['0.1.9', '--dry-run']);
    expect(dry.out).toContain('0.1.8 becomes 0.1.9');
    expect(dry.out).toContain('would commit "Release kernel 0.1.9" and tag it v0.1.9');
    expect(dry.out).toContain('Dry run, nothing changed. The release would go through.');
    expect(dry.status).toBe(0);

    // A pre-release is told by its label; one of a version that is released comes too late.
    expect(release(repo, ['0.2.0-rc.1', '--dry-run']).out).toContain('tag it v0.2.0-rc.1');
    expect(release(repo, ['0.1.8-rc.1']).err).toContain('0.1.8-rc.1 is not newer than the last release, 0.1.8');
    expect(state(repo)).toEqual(before);

    // The release a pre-release leads to comes after the last release, not after the pre-release.
    git(repo.work, 'tag', '-a', 'v0.2.0-rc.1', '-m', 'Release kernel 0.2.0-rc.1');
    git(repo.work, 'push', '--quiet', 'origin', 'v0.2.0-rc.1');
    const final = release(repo, ['0.2.0', '--dry-run']);
    expect(final.out).toContain('the last release is 0.1.8');
    expect(final.status).toBe(0);
  });

  it('refuses another branch, a released version, an origin that does not answer, and a push to one that is not on GitHub', () => {
    const repo = repository();
    const before = state(repo);

    const released = release(repo, ['0.1.8']);
    expect(released.err).toContain('v0.1.8 is on origin already: 0.1.8 is released');
    expect(released.status).toBe(1);

    git(repo.work, 'remote', 'set-url', 'origin', repo.origin);
    expect(release(repo, ['0.1.9', '--push']).err).toContain('is not on GitHub');
    // Whether a version is released, the origin says: without its answer there is no release.
    git(repo.work, 'remote', 'set-url', 'origin', join(repo.root, 'nowhere.git'));
    expect(release(repo, ['0.1.9']).err).toContain('could not fetch main and the tags from origin');
    git(repo.work, 'remote', 'set-url', 'origin', GITHUB);

    git(repo.work, 'checkout', '--quiet', '-b', 'work');
    expect(release(repo, ['0.1.9']).err).toContain('HEAD is work, not main');
    git(repo.work, 'checkout', '--quiet', 'main');
    git(repo.work, 'branch', '--quiet', '-D', 'work');

    expect(state(repo)).toEqual(before);
    expect(read(repo.checks)).toBe('');
  });

  it('refuses a checkout that lacks a commit of its origin, and a tag that is not an earlier run\'s', () => {
    const behind = repository();
    const other = join(behind.root, 'other');
    git(behind.root, 'clone', '--quiet', behind.origin, other);
    writeFileSync(join(other, 'change.txt'), 'from another checkout\n');
    git(other, 'add', '.');
    git(other, 'commit', '--quiet', '-m', 'A change from another checkout');
    git(other, 'push', '--quiet', 'origin', 'main');
    const lacking = release(behind, ['0.1.9']);
    expect(lacking.err).toContain('HEAD is 1 commit(s) behind origin/main: pull first');
    expect(lacking.status).toBe(1);

    const leftover = repository();
    git(leftover.work, 'tag', '-a', 'v0.1.9', '-m', 'Release kernel 0.1.9');
    const tagged = git(leftover.work, 'rev-parse', '--short', 'HEAD');
    writeFileSync(join(leftover.work, 'change.txt'), 'after the tag\n');
    git(leftover.work, 'add', '.');
    git(leftover.work, 'commit', '--quiet', '-m', 'A change after the tag');
    const moved = release(leftover, ['0.1.9']);
    expect(moved.err).toContain(`v0.1.9 is on ${tagged} already, not on HEAD`);
    expect(moved.status).toBe(1);

    // On HEAD it is an earlier run's, to push as it is, only where package.json says its version.
    git(leftover.work, 'tag', '-d', 'v0.1.9');
    git(leftover.work, 'tag', '-a', 'v0.1.9', '-m', 'Release kernel 0.1.9');
    const mistaken = release(leftover, ['0.1.9', '--push'], { GITHUB_SAYS: says(run('completed', 'success')) });
    expect(mistaken.err).toContain('v0.1.9 is on HEAD, but HEAD is not the release: package.json says 0.1.8');
    expect(mistaken.status).toBe(1);
    expect(onOrigin(leftover, 'refs/tags/v0.1.9')).toBe('');
    expect(onOrigin(leftover, 'refs/heads/main')).not.toBe(head(leftover));
    expect(read(leftover.checks)).toBe('');
  });

  it('sets the version, runs the checks at it, commits and tags, and pushes nothing until asked', () => {
    const repo = repository();
    const start = head(repo);

    const made = release(repo, ['0.1.9']);

    expect(made.status).toBe(0);
    expect(versions(repo)).toEqual(['0.1.9', '0.1.9', '0.1.9']);
    expect(read(repo.checks)).toBe('typecheck 0.1.9\ntest 0.1.9\n');
    expect(git(repo.work, 'log', '-1', '--format=%s')).toBe('Release kernel 0.1.9');
    expect(git(repo.work, 'rev-parse', 'HEAD~1')).toBe(start);
    expect(git(repo.work, 'show', '--name-only', '--format=', 'HEAD')).toBe('package-lock.json\npackage.json');
    // An annotated tag, on the release commit.
    expect(git(repo.work, 'cat-file', '-t', 'v0.1.9')).toBe('tag');
    expect(git(repo.work, 'rev-parse', 'v0.1.9^{commit}')).toBe(head(repo));
    expect(git(repo.work, 'status', '--porcelain')).toBe('');
    expect(made.out).toContain('nothing is pushed. To publish v0.1.9: scripts/release.sh 0.1.9 --push');
    expect(onOrigin(repo, 'refs/heads/main')).toBe(start);
    expect(onOrigin(repo, 'refs/tags/v0.1.9')).toBe('');

    // Run again with --push, it pushes what that run made: main, and the tag once the checks have passed on it.
    const pushed = release(repo, ['0.1.9', '--push'], { GITHUB_SAYS: says(run('completed', 'success')) });

    expect(pushed.status).toBe(0);
    expect(pushed.out).toContain('v0.1.9 is on HEAD already');
    expect(read(repo.checks)).toBe('typecheck 0.1.9\ntest 0.1.9\n');
    expect(git(repo.work, 'rev-parse', 'HEAD~1')).toBe(start);
    expect(onOrigin(repo, 'refs/heads/main')).toBe(head(repo));
    expect(onOrigin(repo, 'refs/tags/v0.1.9')).toBe(head(repo));
    expect(read(repo.asked)).toContain(
      `https://api.github.com/repos/linked-archi/kernel/actions/workflows/kernel.yml/runs?head_sha=${head(repo)}&branch=main&event=push`,
    );
    expect(pushed.out).toContain('v0.1.9 is pushed.');
  });

  it('tags HEAD when package.json says the version already, with no commit of its own', () => {
    const repo = repository();
    setVersion(repo.work, '0.1.9');
    git(repo.work, 'commit', '--quiet', '-am', 'A change, at 0.1.9');
    const change = head(repo);
    // The origin over SSH: the same repository on GitHub.
    git(repo.work, 'remote', 'set-url', 'origin', GITHUB_SSH);
    git(repo.work, 'config', `url.${repo.origin}.insteadOf`, GITHUB_SSH);

    const pushed = release(repo, ['0.1.9', '--push'], { GITHUB_SAYS: says(run('completed', 'success')) });

    expect(pushed.status).toBe(0);
    expect(pushed.out).toContain('0.1.9 already');
    expect(head(repo)).toBe(change);
    expect(read(repo.checks)).toBe('typecheck 0.1.9\ntest 0.1.9\n');
    expect(git(repo.work, 'rev-parse', 'v0.1.9^{commit}')).toBe(change);
    expect(onOrigin(repo, 'refs/heads/main')).toBe(change);
    expect(onOrigin(repo, 'refs/tags/v0.1.9')).toBe(change);
    expect(read(repo.asked)).toContain(`/repos/linked-archi/kernel/actions/workflows/kernel.yml/runs?head_sha=${change}&`);
  });

  it('puts the version back when the checks fail, and when the commit does', () => {
    const repo = repository();
    const before = state(repo);

    const failed = release(repo, ['0.1.9', '--push'], { CHECKS_FAIL: 'test', GITHUB_SAYS: says(run('completed', 'success')) });

    expect(failed.status).toBe(1);
    expect(failed.err).toContain('the checks failed, and nothing is changed');
    // They ran at the version, and nothing of it is left.
    expect(read(repo.checks)).toBe('typecheck 0.1.9\ntest 0.1.9\n');
    expect(state(repo)).toEqual(before);
    expect(read(repo.asked)).toBe('');

    // A hook that refuses the commit: the version is set by then, and staged.
    const hook = join(repo.work, '.git/hooks/pre-commit');
    mkdirSync(dirname(hook), { recursive: true });
    writeFileSync(hook, '#!/bin/sh\nexit 1\n');
    chmodSync(hook, 0o755);

    const refused = release(repo, ['0.1.9']);

    expect(refused.status).toBe(1);
    expect(refused.err).toContain('the commit failed, and nothing is changed');
    expect(read(repo.checks)).toBe('typecheck 0.1.9\ntest 0.1.9\n'.repeat(2));
    expect(state(repo)).toEqual(before);
  });

  it('puts the version back when the run is interrupted', async () => {
    const repo = repository();
    const before = state(repo);

    // As Ctrl-C at a terminal: the signal goes to the script and to all it has started, here the tests, which wait.
    const script = spawn('bash', ['scripts/release.sh', '0.1.9'], {
      cwd: repo.work,
      detached: true,
      stdio: 'ignore',
      env: environment(repo, { CHECKS_WAIT: 'test' }),
    });
    const ended = new Promise<number | null>((done) => script.once('exit', (status) => done(status)));
    try {
      await vi.waitFor(() => expect(read(repo.checks)).toBe('typecheck 0.1.9\ntest 0.1.9\n'), { timeout: 15_000, interval: 50 });
      expect(versions(repo)).toEqual(['0.1.9', '0.1.9', '0.1.9']);
      process.kill(-script.pid!, 'SIGINT');
      expect(await ended).not.toBe(0);
    } finally {
      try {
        process.kill(-script.pid!, 'SIGKILL');
      } catch {
        // Nothing of it is left to stop.
      }
    }

    expect(state(repo)).toEqual(before);
  });

  it('stops when the bundled assets are not what the site has', () => {
    const repo = repository();
    const before = state(repo);

    const stopped = release(repo, ['0.1.9', '--push'], { ASSETS_DIFFER: '1', GITHUB_SAYS: says(run('completed', 'success')) });

    expect(stopped.status).toBe(1);
    expect(stopped.err).toContain('differs  catalog.ttl');
    expect(stopped.err).toContain('the bundled assets are not what meta.linked.archi has');
    expect(state(repo)).toEqual(before);
    expect(read(repo.checks)).toBe('');
  });

  it('waits for the checks on the main it pushed, from before they have started', () => {
    const repo = repository();

    const pushed = release(repo, ['0.1.9', '--push'], {
      GITHUB_SAYS: says(NO_RUN, run('queued'), run('in_progress'), run('in_progress'), run('completed', 'success')),
    });

    expect(pushed.status).toBe(0);
    // Each state said once, and a wait before each further look.
    expect(pushed.out.split('\n').filter((line) => /^ {2}(not started|queued|in_progress|passed)/.test(line))).toEqual([
      '  not started',
      `  queued: ${RUN}`,
      `  in_progress: ${RUN}`,
      `  passed: ${RUN}`,
    ]);
    expect(read(repo.slept)).toBe('30\n'.repeat(4));
    expect(onOrigin(repo, 'refs/tags/v0.1.9')).toBe(head(repo));
  });

  it('pushes no tag when the checks on the main it pushed cannot be asked about, or fail', () => {
    const repo = repository();

    // One call that fails is not the API gone: the look after it counts.
    const unanswered = release(repo, ['0.1.9', '--push'], { GITHUB_SAYS: says(NO_ANSWER, run('queued'), NO_ANSWER) });

    expect(unanswered.status).toBe(1);
    expect(unanswered.err).toContain("GitHub's API does not answer");
    expect(unanswered.err).toContain('Once the checks pass: git push origin v0.1.9');
    expect(unanswered.out).toContain(`queued: ${RUN}`);
    expect(read(repo.asked).trim().split('\n')).toHaveLength(7);
    expect(onOrigin(repo, 'refs/heads/main')).toBe(head(repo));
    expect(onOrigin(repo, 'refs/tags/v0.1.9')).toBe('');

    // Asked again, and the checks have failed.
    const failed = release(repo, ['0.1.9', '--push'], { GITHUB_SAYS: says(run('completed', 'failure')) });

    expect(failed.status).toBe(1);
    expect(failed.err).toContain('failure');
    expect(failed.err).toContain('v0.1.9 is not pushed');
    expect(onOrigin(repo, 'refs/heads/main')).toBe(head(repo));
    expect(onOrigin(repo, 'refs/tags/v0.1.9')).toBe('');
    // The tag is still here, for the fix to move.
    expect(git(repo.work, 'rev-parse', 'v0.1.9^{commit}')).toBe(head(repo));
  });
});
