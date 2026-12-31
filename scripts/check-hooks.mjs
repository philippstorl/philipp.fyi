import { execFileSync, spawnSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';

// The Stop hook runs check-doc-sync.js with `2>/dev/null || true`, so a crash
// silently turns the doc-sync nudge off. Runs the hook's own command without
// that suffix in a throwaway repo, so the developer's own changes don't matter.
// Also runs the PreToolUse PR-body hook's command, whose crash (exit 1) doesn't block.
const root = path.resolve(import.meta.dirname, '..');
const SUPPRESSION = /\s*2>\/dev\/null\s*\|\|\s*true\s*$/;

const hooks = JSON.parse(
    fs.readFileSync(path.join(root, '.claude/settings.json'), 'utf8'),
).hooks;
const command = hooks?.Stop?.flatMap((entry) => entry.hooks ?? []).find(
    (hook) => hook.command?.includes('check-doc-sync'),
)?.command;

function fail(problems) {
    console.error('Hook check failed:');
    for (const problem of problems) console.error(`  ${problem}`);
    process.exit(1);
}

if (!command) {
    fail(['no Stop hook in .claude/settings.json runs check-doc-sync']);
}
if (!SUPPRESSION.test(command)) {
    fail([
        `\`${command}\` doesn't end in \`2>/dev/null || true\`; update this check for its new shape`,
    ]);
}

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'check-hooks-'));
// Not a git repo: the hook falls back to its own script's repo there.
const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'check-hooks-cwd-'));
const worktreeParent = fs.mkdtempSync(
    path.join(os.tmpdir(), 'check-hooks-wt-'),
);
// An inherited GIT_DIR etc. (e.g. inside a git hook) would point git elsewhere.
const env = Object.fromEntries(
    Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_')),
);
const problems = [];
try {
    execFileSync('git', ['init', '-q', '-b', 'main'], {
        cwd: dir,
        env,
        stdio: 'ignore',
    });
    fs.mkdirSync(path.join(dir, 'scripts'));
    fs.mkdirSync(path.join(dir, 'src'));
    fs.copyFileSync(
        path.join(root, 'scripts/check-doc-sync.js'),
        path.join(dir, 'scripts/check-doc-sync.js'),
    );
    // Untracked, the copied script would itself count as a source change.
    fs.appendFileSync(
        path.join(dir, '.git/info/exclude'),
        '/scripts/check-doc-sync.js\n',
    );

    // Never cwd = repo root, so a cwd-relative script path fails (issue #476).
    const run = (label, cwd, input) => {
        const result = spawnSync(command.replace(SUPPRESSION, ''), {
            cwd,
            // Claude Code sets this for hooks; CI and a plain shell don't.
            env: { ...env, CLAUDE_PROJECT_DIR: dir },
            input: JSON.stringify({ hook_event_name: 'Stop', ...input }),
            encoding: 'utf8',
            shell: true,
            timeout: 10_000,
        });
        if (result.error || result.status !== 0) {
            problems.push(
                `${label}: \`${command}\` failed (${result.error?.message ?? `exit ${result.status}`}):\n${result.stderr ?? ''}`,
            );
            return null;
        }
        return result.stdout;
    };
    const expectSilence = (label, cwd, input) => {
        const stdout = run(label, cwd, input);
        if (stdout?.trim()) {
            problems.push(`${label}: expected no output, got ${stdout.trim()}`);
        }
    };
    const expectNudge = (label, cwd, input) => {
        const stdout = run(label, cwd, input);
        if (stdout === null) return;
        let output;
        try {
            output = JSON.parse(stdout);
        } catch (error) {
            output = error;
        }
        const hook = output?.hookSpecificOutput;
        if (output instanceof Error) {
            problems.push(`${label}: stdout isn't JSON: ${output.message}`);
        } else if (hook?.hookEventName !== 'Stop') {
            problems.push(
                `${label}: hookSpecificOutput.hookEventName is ${JSON.stringify(hook?.hookEventName)}, not "Stop"`,
            );
        } else if (
            typeof hook.additionalContext !== 'string' ||
            !hook.additionalContext.trim()
        ) {
            problems.push(
                `${label}: hookSpecificOutput.additionalContext is empty`,
            );
        }
    };

    const subdir = path.join(dir, 'src');
    expectSilence('clean tree', subdir, { stop_hook_active: false });
    fs.writeFileSync(path.join(dir, 'src/a.ts'), 'export {}\n');
    expectNudge('source change', subdir, { stop_hook_active: false });
    expectNudge('source change, cwd outside any repo', outside, {
        stop_hook_active: false,
    });
    expectSilence('stop_hook_active', subdir, { stop_hook_active: true });
    fs.writeFileSync(path.join(dir, 'README.md'), '# a\n');
    expectSilence('source and docs change', subdir, {
        stop_hook_active: false,
    });

    // Committed changes (issue #662): nudge once per unseen commit range.
    const gitIn = (cwd, ...args) =>
        execFileSync(
            'git',
            [
                '-c',
                'user.name=check-hooks',
                '-c',
                'user.email=check-hooks@example.com',
                '-c',
                'commit.gpgsign=false',
                ...args,
            ],
            { cwd, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] },
        );
    const commit = (cwd, ...files) => {
        for (const [file, content] of files) {
            fs.mkdirSync(path.dirname(path.join(cwd, file)), {
                recursive: true,
            });
            fs.writeFileSync(path.join(cwd, file), content);
        }
        gitIn(cwd, 'add', '-A');
        gitIn(cwd, 'commit', '-q', '--no-verify', '-m', 'test');
    };
    const stop = { stop_hook_active: false };
    commit(dir);
    expectSilence('first run after commits (history)', subdir, stop);
    commit(dir, ['src/b.ts', 'export {}\n']);
    expectNudge('committed source change', subdir, stop);
    expectSilence('committed source change, already nudged', subdir, stop);
    commit(dir, ['src/c.ts', 'export {}\n'], ['README.md', '# c\n']);
    expectSilence('committed source and docs change', subdir, stop);
    commit(dir, ['src/c2.ts', 'export {}\n'], ['.claude/rules/a.md', '# a\n']);
    expectSilence('committed source and rule change', subdir, stop);
    gitIn(dir, 'switch', '-q', '-c', 'side');
    commit(dir, ['src/side.ts', 'export {}\n']);
    gitIn(dir, 'switch', '-q', '-');
    commit(dir, ['src/d.ts', 'export {}\n']);
    expectSilence('commit during a continuation', subdir, {
        stop_hook_active: true,
    });
    expectSilence('after a continuation', subdir, stop);
    gitIn(dir, 'switch', '-q', 'side');
    expectSilence('switch to a sibling branch', subdir, stop);
    gitIn(dir, 'switch', '-q', '-');
    expectSilence('switch back', subdir, stop);
    fs.writeFileSync(path.join(dir, 'src/d2.ts'), 'export {}\n');
    gitIn(dir, 'add', '-A');
    gitIn(dir, 'commit', '-q', '--no-verify', '--amend', '--no-edit');
    expectNudge('amended commit', subdir, stop);
    expectSilence('amended commit, already nudged', subdir, stop);
    gitIn(dir, 'merge', '-q', '--no-ff', '--no-verify', '-m', 'merge', 'side');
    expectSilence("merge of another branch's source change", subdir, stop);

    // The record is per worktree, so a linked one has its own.
    const worktree = path.join(worktreeParent, 'wt');
    gitIn(dir, 'worktree', 'add', '-q', '-b', 'wt', worktree);
    expectSilence('linked worktree, first run', worktree, stop);
    commit(worktree, ['src/w.ts', 'export {}\n']);
    expectNudge('linked worktree, committed source change', worktree, stop);
    expectSilence('linked worktree, already nudged', worktree, stop);
    expectSilence('main checkout after a worktree commit', subdir, stop);

    // A fresh worktree that commits before its first stop has no record of its
    // own; it starts where it was created (its HEAD reflog), so history from
    // before, the main checkout's unseen commits included, isn't counted (#764).
    const fresh = path.join(worktreeParent, 'fresh');
    gitIn(dir, 'worktree', 'add', '-q', '-b', 'fresh', fresh);
    commit(fresh, ['src/f.ts', 'export {}\n']);
    expectNudge('linked worktree, commit before first stop', fresh, stop);
    expectSilence(
        'linked worktree, commit before first stop, already nudged',
        fresh,
        stop,
    );
    gitIn(dir, 'switch', '-q', '-c', 'old');
    commit(dir, ['src/old.ts', 'export {}\n']);
    gitIn(dir, 'switch', '-q', 'main');
    const old = path.join(worktreeParent, 'old');
    gitIn(dir, 'worktree', 'add', '-q', old, 'old');
    expectSilence(
        'linked worktree on an existing branch, first run',
        old,
        stop,
    );
    commit(dir, ['src/g.ts', 'export {}\n']);
    const forked = path.join(worktreeParent, 'forked');
    gitIn(dir, 'worktree', 'add', '-q', '-b', 'forked', forked);
    expectSilence(
        "linked worktree off the main checkout's unseen commit, first run",
        forked,
        stop,
    );
    // Without a HEAD reflog it falls back to the newer of the main checkout's
    // record and the fork point from main.
    gitIn(dir, 'config', 'core.logAllRefUpdates', 'false');
    const noReflog = path.join(worktreeParent, 'no-reflog');
    gitIn(dir, 'worktree', 'add', '-q', '-b', 'no-reflog', noReflog);
    expectSilence(
        'linked worktree without a reflog, first run',
        noReflog,
        stop,
    );
    fs.rmSync(
        path.resolve(
            noReflog,
            gitIn(
                noReflog,
                'rev-parse',
                '--git-path',
                'doc-sync-last-head',
            ).trim(),
        ),
        { force: true },
    );
    commit(noReflog, ['src/n.ts', 'export {}\n']);
    expectNudge(
        'linked worktree without a reflog, commit before first stop',
        noReflog,
        stop,
    );
    gitIn(dir, 'config', '--unset', 'core.logAllRefUpdates');

    commit(dir, ['src/e.ts', 'export {}\n']);
    const record = gitIn(
        dir,
        'rev-parse',
        '--git-path',
        'doc-sync-last-head',
    ).trim();
    if (!fs.existsSync(path.resolve(dir, record))) {
        problems.push(`no HEAD record at ${record}`);
    }
    fs.writeFileSync(path.resolve(dir, record), `${'0'.repeat(40)}\n`);
    expectSilence('unknown recorded HEAD', subdir, stop);
} finally {
    fs.rmSync(dir, { recursive: true, force: true });
    fs.rmSync(outside, { recursive: true, force: true });
    fs.rmSync(worktreeParent, { recursive: true, force: true });
}

// PreToolUse: the PR-body hook must see Bash calls and block a bad body (#764).
const prBody = hooks?.PreToolUse?.flatMap((entry) =>
    (entry.hooks ?? [])
        .filter((hook) => hook.command?.includes('check-pr-body'))
        .map((hook) => ({ matcher: entry.matcher, command: hook.command })),
)?.[0];
if (!prBody) {
    problems.push(
        'no PreToolUse hook in .claude/settings.json runs check-pr-body',
    );
} else {
    const { matcher, command: prCommand } = prBody;
    if (
        matcher &&
        matcher !== '*' &&
        !new RegExp(`^(?:${matcher})$`).test('Bash')
    ) {
        problems.push(
            `the check-pr-body hook's matcher ${JSON.stringify(matcher)} doesn't match Bash`,
        );
    }
    const prDir = fs.mkdtempSync(path.join(os.tmpdir(), 'check-hooks-pr-'));
    try {
        const good =
            'Resolves #1\n\n- #1\n\n## Summary\n\n- x\n\n## Test plan\n\n- [x] y\n';
        for (const [label, body, expected] of [
            ['bad PR body', good.replace('- #1\n\n', ''), 2],
            ['good PR body', good, 0],
        ]) {
            fs.writeFileSync(path.join(prDir, 'body.md'), body);
            const result = spawnSync(prCommand, {
                cwd: prDir,
                env: { ...process.env, CLAUDE_PROJECT_DIR: root },
                input: JSON.stringify({
                    hook_event_name: 'PreToolUse',
                    tool_name: 'Bash',
                    tool_input: {
                        command: 'gh pr create --title t --body-file body.md',
                    },
                    cwd: prDir,
                }),
                encoding: 'utf8',
                shell: true,
                timeout: 10_000,
            });
            if (result.error || result.status !== expected) {
                problems.push(
                    `${label}: \`${prCommand}\` exited ${result.error?.message ?? result.status}, expected ${expected}:\n${result.stderr ?? ''}`,
                );
            }
        }
    } finally {
        fs.rmSync(prDir, { recursive: true, force: true });
    }
}

if (problems.length > 0) fail(problems);
console.log(
    'Hook check passed (Stop: clean tree, source change from a subdirectory and outside the repo, stop_hook_active, docs updated, committed changes incl. amend, merge and linked worktrees; PreToolUse: PR-body hook blocks a bad body and passes a good one).',
);
