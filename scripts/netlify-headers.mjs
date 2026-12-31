import fs from 'fs';
import path from 'path';
import { parseAllHeaders } from '@netlify/headers-parser';

const root = path.resolve(import.meta.dirname, '..');
const netlifyConfigPath = path.join(root, 'netlify.toml');
// Netlify merges a published _headers file with netlify.toml's rules. These
// checks only read netlify.toml, so a _headers file isn't allowed at all.
export const headersFilePaths = [
    path.join(root, 'public', '_headers'),
    path.join(root, 'dist', '_headers'),
];

// Netlify's own parser, since TOML scopes keys by table, not indentation: a
// stray [[headers]] line re-scopes every key below it.
/** @returns {Promise<import('@netlify/headers-parser').Header[]>} */
export async function loadHeaderRules() {
    for (const file of headersFilePaths) {
        if (fs.existsSync(file)) {
            throw new Error(
                `${path.relative(root, file)} exists: Netlify would apply its rules alongside netlify.toml's, unchecked. Move them into netlify.toml's [[headers]] and delete the file.`,
            );
        }
    }
    const { headers, errors } = await parseAllHeaders({
        headersFiles: [],
        netlifyConfigPath,
        configHeaders: [],
        minimal: false,
    });
    if (errors.length > 0) {
        throw new Error(errors.map((error) => error.message).join('\n'));
    }
    // A missing file parses to no rules, not an error.
    if (headers.length === 0) {
        throw new Error(`No [[headers]] rules found in ${netlifyConfigPath}`);
    }
    return /** @type {import('@netlify/headers-parser').Header[]} */ (headers);
}

/**
 * The rules that set a header, matched case-insensitively.
 * @param {import('@netlify/headers-parser').Header[]} rules
 * @param {string} name
 */
export function rulesSetting(rules, name) {
    return rules.filter((rule) =>
        Object.keys(rule.values).some(
            (key) => key.toLowerCase() === name.toLowerCase(),
        ),
    );
}

/**
 * Every matching rule's value for each header on urlPath, keyed by lowercase
 * name, so two rules setting the same header show up as two values.
 * @param {import('@netlify/headers-parser').Header[]} rules
 * @param {string} urlPath
 * @returns {Record<string, string[]>}
 */
export function headersForPath(rules, urlPath) {
    /** @type {Record<string, string[]>} */
    const resolved = {};
    for (const rule of rules) {
        if (!rule.forRegExp.test(urlPath)) continue;
        for (const [name, value] of Object.entries(rule.values)) {
            const key = name.toLowerCase();
            resolved[key] = [...(resolved[key] ?? []), value];
        }
    }
    return resolved;
}
