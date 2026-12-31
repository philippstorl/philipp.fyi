import fs from 'fs/promises';
import path from 'path';
import { dist } from './dist-files.mjs';

// Shared by the check:* scripts that read built HTML. When one of these goes
// into a RegExp string, use String.raw: a plain `\b` is a backspace, and a
// pattern that matches nothing passes.

// Quote-aware, so a `>` inside an attribute value doesn't end the tag early.
export const attrsSource = String.raw`(?:[^>"']|"[^"]*"|'[^']*')*`;
const attrPattern =
    /([^\s"'>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;

export function decodeEntities(text) {
    const named = {
        amp: '&',
        lt: '<',
        gt: '>',
        quot: '"',
        apos: "'",
        mdash: String.fromCodePoint(0x2014),
    };
    return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
        if (/^#x/i.test(e))
            return String.fromCodePoint(parseInt(e.slice(2), 16));
        if (e[0] === '#') return String.fromCodePoint(parseInt(e.slice(1), 10));
        return named[e.toLowerCase()] ?? m;
    });
}

// First of two duplicate attributes wins, as in browsers. Values stay raw:
// inline-code labels and hashes need the source text, so callers decode.
export function parseAttrs(source) {
    const attrs = new Map();
    for (const [, name, ...values] of source.matchAll(attrPattern)) {
        const key = name.toLowerCase();
        if (!attrs.has(key))
            attrs.set(key, values.find((v) => v != null) ?? '');
    }
    return attrs;
}

// HTML's srcset parsing: a URL is a whitespace-free run (data: URLs keep
// their commas), and a trailing comma ends the candidate.
export function srcsetUrls(srcset) {
    const urls = [];
    let rest = srcset;
    while (true) {
        rest = rest.replace(/^[\s,]+/, '');
        if (!rest) return urls;
        const [token] = rest.match(/^\S+/);
        rest = rest.slice(token.length);
        const url = token.replace(/,+$/, '');
        if (url) urls.push(url);
        if (url === token) rest = rest.replace(/^[^,]*/, '');
    }
}

// dist/work/foo/index.html -> /work/foo/; flat dist/404.html -> /404.
export function routeOf(file) {
    const rel = path.relative(dist, file).split(path.sep).join('/');
    if (rel === 'index.html') return '/';
    if (rel.endsWith('/index.html'))
        return `/${rel.slice(0, -'index.html'.length)}`;
    return `/${rel.slice(0, -'.html'.length)}`;
}

export async function readSiteUrl() {
    const config = await fs.readFile(
        path.resolve(import.meta.dirname, '..', 'astro.config.mjs'),
        'utf8',
    );
    const match = config.match(/^\s*site:\s*['"]([^'"]+)['"]/m);
    if (!match) {
        console.error('No site: URL found in astro.config.mjs.');
        process.exit(1);
    }
    return new URL(match[1]);
}

export function listHtmlFiles(files) {
    const html = files.filter((f) => f.endsWith('.html'));
    if (html.length === 0) {
        console.error(
            'No HTML files found in dist/. Is the build output complete?',
        );
        process.exit(1);
    }
    return html;
}
