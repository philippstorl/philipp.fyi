import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';

const root = path.resolve(import.meta.dirname, '..');

// Runs check-learnings.mjs in a scratch copy, with LEARNINGS.md rewritten by `edit`.
function runCheck(edit) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'check-learnings-'));
    try {
        fs.mkdirSync(path.join(dir, 'scripts'));
        fs.mkdirSync(path.join(dir, '.claude'));
        for (const file of [
            'scripts/check-learnings.mjs',
            'scripts/load-learnings.js',
            '.claude/settings.json',
        ]) {
            fs.copyFileSync(path.join(root, file), path.join(dir, file));
        }
        const learnings = fs.readFileSync(
            path.join(root, 'LEARNINGS.md'),
            'utf8',
        );
        fs.writeFileSync(path.join(dir, 'LEARNINGS.md'), edit(learnings));
        return spawnSync(
            process.execPath,
            [path.join(dir, 'scripts/check-learnings.mjs')],
            { encoding: 'utf8' },
        );
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
}

test('passes on the real LEARNINGS.md', () => {
    const run = runCheck((text) => text);
    assert.equal(run.status, 0, run.stderr);
});

test('fails on an entry above the first day heading (#764)', () => {
    const run = runCheck((text) =>
        text.replace(/^## Log\n/m, '## Log\n\n- ORPHAN entry.\n'),
    );
    assert.equal(run.status, 1);
    assert.match(run.stderr, /ORPHAN entry\.".*add the day heading/);
});
