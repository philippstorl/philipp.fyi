import { spawnSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';

// The SessionStart hook runs load-learnings.js with `2>/dev/null || true`, so
// a crash or a malformed digest silently drops LEARNINGS.md from every
// session. Runs the hook's own command without that suffix and checks what
// it would inject.
const root = path.resolve(import.meta.dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

// Claude Code only previews an additionalContext over this many characters.
const HOOK_LIMIT = 10_000;
const SUPPRESSION = /\s*2>\/dev\/null\s*\|\|\s*true\s*$/;

// A `## <heading>` line as the loader's parse() matches it.
const isHeading = (line, heading) =>
    /^## (.+)$/.exec(line)?.[1]?.trim() === heading;

// Lines under `## <heading>` up to the next `## `, like the loader's parse().
function section(text, heading) {
    const lines = text.split(/\r?\n/);
    const start = lines.findIndex((line) => isHeading(line, heading));
    if (start === -1) return '';
    const end = lines.findIndex((line, i) => i > start && /^## /.test(line));
    return lines.slice(start + 1, end === -1 ? undefined : end).join('\n');
}

const problems = [];
let length = 0;

const cap = Number(
    /\bMAX_CHARS\s*=\s*([\d_]+)\b/
        .exec(read('scripts/load-learnings.js'))?.[1]
        ?.replaceAll('_', ''),
);
if (!Number.isInteger(cap) || cap <= 0 || cap >= HOOK_LIMIT) {
    problems.push(
        `load-learnings.js's MAX_CHARS must be a plain number under ${HOOK_LIMIT} (found ${cap})`,
    );
}

const command = JSON.parse(read('.claude/settings.json'))
    .hooks?.SessionStart?.flatMap((entry) => entry.hooks ?? [])
    .find((hook) => hook.command?.includes('load-learnings'))?.command;
const learnings = fs.existsSync(path.join(root, 'LEARNINGS.md'))
    ? read('LEARNINGS.md')
    : null;
const lines = learnings?.split(/\r?\n/) ?? [];
const hasOpenQuestions =
    learnings !== null && /^- /m.test(section(learnings, 'Open questions'));

// The loader finds these sections by exact heading text, and silently drops
// a renamed one.
const missingHeadings = ['Open questions', 'Log'].filter(
    (heading) =>
        learnings !== null && !lines.some((line) => isHeading(line, heading)),
);
if (missingHeadings.length > 0) {
    problems.push(
        `LEARNINGS.md has no ${missingHeadings.map((heading) => `"## ${heading}"`).join(' or ')} heading, which load-learnings.js reads by exact text`,
    );
}

// The loader ends `## Log` at the next `## ` and files entries under the last
// `### ` line, so any other heading below `## Log` drops or misfiles entries.
const logStart = lines.findIndex((line) => isHeading(line, 'Log'));
const logLines = logStart === -1 ? [] : lines.slice(logStart + 1);
const isDay = (line) => /^### \d{4}-\d{2}-\d{2}\s*$/.test(line);
const firstDay = logLines.findIndex(isDay);
logLines.forEach((line, offset) => {
    // The loader drops text above the first day heading (issue #764).
    if (
        (firstDay === -1 || offset < firstDay) &&
        line.trim() &&
        !/^ {0,3}#/.test(line)
    ) {
        problems.push(
            `LEARNINGS.md line ${logStart + offset + 2}: "${line.slice(0, 60)}" sits below "## Log" but above any "### YYYY-MM-DD" day heading, so load-learnings.js drops it; add the day heading above it`,
        );
    }
    if (!/^ {0,3}#/.test(line) || isDay(line)) return;
    const date = /\d{4}-\d{2}-\d{2}/.exec(line)?.[0];
    problems.push(
        `LEARNINGS.md line ${logStart + offset + 2}: "${line}" below "## Log" should be ${date ? `"### ${date}"` : 'a "### YYYY-MM-DD" day heading'}, the only heading load-learnings.js reads there`,
    );
});

if (learnings === null) {
    problems.push('LEARNINGS.md is missing');
} else if (!command) {
    problems.push(
        'no SessionStart hook in .claude/settings.json runs load-learnings',
    );
} else {
    const run = spawnSync(command.replace(SUPPRESSION, ''), {
        // Hooks run wherever Claude last `cd`'d, so a cwd-relative path must fail here.
        cwd: os.tmpdir(),
        // Claude Code sets this for hooks; CI and a plain shell don't.
        env: { ...process.env, CLAUDE_PROJECT_DIR: root },
        encoding: 'utf8',
        shell: true,
        timeout: 10_000,
    });
    let output;
    try {
        output = JSON.parse(run.stdout);
    } catch (error) {
        output = error;
    }
    const hook = output?.hookSpecificOutput;
    const context = hook?.additionalContext;
    if (run.error || run.status !== 0) {
        problems.push(
            `\`${command}\` failed (${run.error?.message ?? `exit ${run.status}`}):\n${run.stderr ?? ''}`,
        );
    } else if (output instanceof Error) {
        problems.push(`stdout isn't JSON: ${output.message}`);
    } else if (hook?.hookEventName !== 'SessionStart') {
        problems.push(
            `hookSpecificOutput.hookEventName is ${JSON.stringify(hook?.hookEventName)}, not "SessionStart"`,
        );
    } else if (typeof context !== 'string' || !context.trim()) {
        problems.push('hookSpecificOutput.additionalContext is empty');
    } else {
        length = context.length;
        if (length > cap) {
            problems.push(
                `additionalContext is ${length} characters, over the ${cap} cap`,
            );
        }
        // The loader keeps the heading even when no question fits the budget.
        const questions = section(context, 'Open questions');
        if (
            hasOpenQuestions &&
            !/^- (?!\(\d+ more open questions)/m.test(questions)
        ) {
            problems.push(
                "additionalContext has none of LEARNINGS.md's open questions",
            );
        }
        // Counts the file's log bullets, not its `### ` lines, so the digest
        // losing every entry is caught however the loader drops them.
        if (
            /^- /m.test(section(learnings, 'Log')) &&
            !/^### /m.test(section(context, 'Log'))
        ) {
            problems.push(
                "additionalContext has none of LEARNINGS.md's log entries",
            );
        }
    }
}

if (problems.length > 0) {
    console.error('LEARNINGS.md digest check failed:');
    for (const problem of problems) console.error(`  ${problem}`);
    process.exit(1);
}

console.log(
    `LEARNINGS.md digest check passed (${length} of ${cap} characters).`,
);
