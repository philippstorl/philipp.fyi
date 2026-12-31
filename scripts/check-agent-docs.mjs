import { execFileSync } from 'child_process';
import fs from 'fs';
import path from 'path';

// CLAUDE.md loads in every session and .claude/rules/ files whenever a matching
// file is touched, so both are capped (#794). A rule without `paths` loads every
// session, and one whose glob matches nothing never loads.
const root = path.resolve(import.meta.dirname, '..');
const MAX_ROOT = 10_000;
const MAX_SCOPED = 8_000;
const RULES_DIR = '.claude/rules/';

const files = execFileSync(
    'git',
    ['ls-files', '-z', '--cached', '--others', '--exclude-standard'],
    { cwd: root, encoding: 'utf8' },
)
    .split('\0')
    .filter((file) => file && fs.existsSync(path.join(root, file)));

const problems = [];
const rules = files.filter(
    (file) => file.startsWith(RULES_DIR) && file.endsWith('.md'),
);
const docs = files.filter((file) => path.basename(file) === 'CLAUDE.md');
if (!docs.includes('CLAUDE.md')) problems.push('CLAUDE.md is missing');
if (rules.length === 0) problems.push(`no rules found in ${RULES_DIR}`);

// Per alternative, so one renamed file in a brace list isn't hidden by its siblings.
function expandBraces(glob) {
    const match = /^(.*?)\{([^{}]*)\}(.*)$/.exec(glob);
    if (!match) return [glob];
    const [, before, choices, after] = match;
    return choices
        .split(',')
        .flatMap((choice) => expandBraces(`${before}${choice}${after}`));
}

const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

for (const file of [...docs, ...rules]) {
    const max = file === 'CLAUDE.md' ? MAX_ROOT : MAX_SCOPED;
    const { length } = read(file);
    if (length > max) {
        problems.push(
            `${file} has ${length} characters (max ${max}): condense or split it`,
        );
    }
}

const index = docs.includes('CLAUDE.md') ? read('CLAUDE.md') : '';
for (const file of rules) {
    if (!index.includes(`(${file})`)) {
        problems.push(`${file} isn't linked from CLAUDE.md`);
    }
    const frontmatter = /^---\r?\n([\s\S]*?)\r?\n---\r?\n/.exec(
        read(file),
    )?.[1];
    const list = /^paths:[ \t]*\r?\n((?:[ \t]+-[ \t].*(?:\r?\n|$))+)/m.exec(
        frontmatter ?? '',
    )?.[1];
    if (!list) {
        problems.push(
            `${file} has no \`paths\` list, so it loads every session`,
        );
        continue;
    }
    for (const line of list.trim().split(/\r?\n/)) {
        const glob = line
            .replace(/^\s*-\s*/, '')
            .replace(/^(["'])(.*)\1$/, '$2');
        for (const pattern of expandBraces(glob)) {
            if (!files.some((tracked) => path.matchesGlob(tracked, pattern))) {
                problems.push(`${file}: "${pattern}" matches no file`);
            }
        }
    }
}
for (const [, link] of index.matchAll(/\]\((\.claude\/rules\/[^)]+)\)/g)) {
    if (link !== RULES_DIR && !rules.includes(link)) {
        problems.push(`CLAUDE.md links to ${link}, which doesn't exist`);
    }
}

if (problems.length > 0) {
    console.error('Agent docs check failed:');
    for (const problem of problems) console.error(`  ${problem}`);
    process.exit(1);
}
console.log(
    `Agent docs check passed (CLAUDE.md ${index.length} of ${MAX_ROOT} characters, ${rules.length} rules).`,
);
