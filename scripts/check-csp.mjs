import crypto from 'crypto';
import fs from 'fs/promises';
import path from 'path';
import { dist, listDistFiles } from './dist-files.mjs';
import { loadHeaderRules, rulesSetting } from './netlify-headers.mjs';

// The meta CSP only exists in built output and netlify.toml's header CSP only
// in production, so dev-server tests see neither. Runs against dist/.
const root = path.resolve(import.meta.dirname, '..');

// Exactly one rule may set it, across the whole file, and it has to cover pages.
const cspRules = rulesSetting(
    await loadHeaderRules().catch((error) => {
        console.error(error.message);
        process.exit(1);
    }),
    'Content-Security-Policy',
);
if (cspRules.length !== 1) {
    console.error(
        `Expected exactly one [[headers]] rule setting Content-Security-Policy in netlify.toml, found ${cspRules.length}.`,
    );
    process.exit(1);
}
const [cspRule] = cspRules;
if (!cspRule.forRegExp.test('/')) {
    console.error(
        `netlify.toml's Content-Security-Policy is set for "${cspRule.for}", which doesn't cover /. Is a [[headers]] line inside the /* block?`,
    );
    process.exit(1);
}
const headerPolicy = Object.entries(cspRule.values).find(
    ([name]) => name.toLowerCase() === 'content-security-policy',
)[1];

const astroConfig = await fs.readFile(
    path.join(root, 'astro.config.mjs'),
    'utf8',
);
const siteMatch = astroConfig.match(/^\s*site:\s*['"]([^'"]+)['"]/m);
if (!siteMatch) {
    console.error('No site: URL found in astro.config.mjs.');
    process.exit(1);
}
const siteOrigin = new URL(siteMatch[1]).origin;

const files = await listDistFiles();

const htmlFiles = files.filter((f) => f.endsWith('.html'));
if (htmlFiles.length === 0) {
    console.error(
        'No HTML files found in dist/. Is the build output complete?',
    );
    process.exit(1);
}

// Quote-aware, so a `>` inside an attribute value doesn't end the tag early.
const attrsSource = String.raw`((?:[^>"']|"[^"]*"|'[^']*')*)`;
const metaPattern = new RegExp(`<meta(?=[\\s/>])${attrsSource}>`, 'gi');
// Comments and raw-text elements in document order, so neither is mistaken
// for the other.
const tokenPattern = new RegExp(
    `<!--[\\s\\S]*?-->|<(script|style)(?=[\\s/>])${attrsSource}>([\\s\\S]*?)</\\1\\s*>`,
    'gi',
);
const tagPattern = new RegExp(`<[a-zA-Z][\\w:-]*${attrsSource}>`, 'g');
const attrPattern =
    /([^\s"'>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;

function parseAttrs(source) {
    const attrs = new Map();
    for (const [, name, ...values] of source.matchAll(attrPattern)) {
        const key = name.toLowerCase();
        if (!attrs.has(key))
            attrs.set(key, values.find((v) => v != null) ?? '');
    }
    return attrs;
}

function decodeEntities(value) {
    return value
        .replace(/&#39;|&apos;/g, "'")
        .replace(/&quot;/g, '"')
        .replace(/&amp;/g, '&');
}

function sourceList(policy, directive) {
    const entry = policy
        .split(';')
        .map((d) => d.trim().split(/\s+/))
        .find(([name]) => name?.toLowerCase() === directive);
    return entry ? entry.slice(1) : null;
}

function hashList(policy, directive) {
    const sources = sourceList(policy, directive);
    if (!sources) return null;
    return new Set(
        sources
            .filter((token) => /^'sha256-/i.test(token))
            .map((token) => token.slice(1, -1)),
    );
}

// The source list the browser actually applies, after CSP's fallback chain.
function effectiveSources(policy, ...directives) {
    for (const directive of [...directives, 'default-src']) {
        const sources = sourceList(policy, directive);
        if (sources) return { directive, sources };
    }
    return null;
}

const hashSourcePattern = /^'(sha256|sha384|sha512)-([^']+)'$/i;

// CSP3's "allow all inline": a hash or nonce (or, for scripts,
// 'strict-dynamic') in the list makes the browser ignore 'unsafe-inline'.
function disablesUnsafeInline(sources, kind) {
    return sources.some(
        (token) =>
            hashSourcePattern.test(token) ||
            /^'nonce-/i.test(token) ||
            (kind === 'script' && /^'strict-dynamic'$/i.test(token)),
    );
}

function allowsInline(sources, kind, body) {
    for (const token of sources) {
        const [, algorithm, digest] = token.match(hashSourcePattern) ?? [];
        if (algorithm && inlineDigest(body, algorithm) === digest) return true;
    }
    return (
        sources.some((token) => /^'unsafe-inline'$/i.test(token)) &&
        !disablesUnsafeInline(sources, kind)
    );
}

const defaultPorts = {
    'http:': '80',
    'https:': '443',
    'ws:': '80',
    'wss:': '443',
};
const effectivePort = (url) => url.port || defaultPorts[url.protocol] || '';
// CSP3 lets an http: source also match https: (and ws: match wss:).
const schemeMatches = (source, scheme) =>
    source === scheme ||
    (source === 'http:' && scheme === 'https:') ||
    (source === 'ws:' && scheme === 'wss:');

// Only the source-expression forms this site could plausibly use: 'self',
// scheme sources (data:, https:), * and host sources. Anything else fails.
function allowsUrl(sources, url) {
    const scheme = url.protocol;
    return sources.some((token) => {
        if (/^'self'$/i.test(token)) {
            const self = new URL(siteOrigin);
            return (
                url.hostname === self.hostname &&
                schemeMatches(self.protocol, scheme) &&
                effectivePort(url) === defaultPorts[scheme]
            );
        }
        if (token === '*')
            return !['data:', 'blob:', 'filesystem:'].includes(scheme);
        if (/^[a-z][a-z0-9+.-]*:$/i.test(token))
            return schemeMatches(token.toLowerCase(), scheme);
        const host = token.match(
            /^(?:([a-z][a-z0-9+.-]*):\/\/)?(\*\.)?([a-z0-9.-]+)(?::(\d+|\*))?(\/\S*)?$/i,
        );
        if (!host) return false;
        const [, rawScheme, wildcard, rawName, port, pathPrefix] = host;
        const sourceScheme = rawScheme
            ? `${rawScheme.toLowerCase()}:`
            : 'https:';
        if (!schemeMatches(sourceScheme, scheme)) return false;
        const name = rawName.toLowerCase();
        const hostMatches = wildcard
            ? url.hostname.endsWith(`.${name}`)
            : url.hostname === name;
        if (!hostMatches) return false;
        // No port means the scheme's default; http's 80 also covers https' 443.
        const wanted = port ?? defaultPorts[sourceScheme];
        const actual = effectivePort(url);
        if (
            wanted !== '*' &&
            actual !== wanted &&
            !(wanted === '80' && actual === '443')
        )
            return false;
        if (!pathPrefix) return true;
        return pathPrefix.endsWith('/')
            ? url.pathname.startsWith(pathPrefix)
            : url.pathname === pathPrefix;
    });
}

// HTML's srcset parsing: a URL is a whitespace-free run (data: URLs keep
// their commas), and a trailing comma ends the candidate.
function srcsetUrls(srcset) {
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

// Per the HTML spec, any other type is a data block (e.g. JSON-LD) that never
// executes, so script-src doesn't apply to it.
const javascriptTypes =
    /^(?:|module|importmap|speculationrules|(?:application|text)\/(?:x-)?(?:java|ecma)script|text\/javascript1\.[0-5]|text\/(?:jscript|livescript))$/;

function inlineDigest(body, algorithm = 'sha256') {
    // The parser normalizes newlines before the browser hashes the text.
    return crypto
        .createHash(algorithm.toLowerCase())
        .update(body.replace(/\r\n?/g, '\n'), 'utf8')
        .digest('base64');
}

function excerpt(text) {
    const flat = text.replace(/\s+/g, ' ').trim();
    return flat.length > 60 ? `${flat.slice(0, 60)}...` : flat;
}

const header = {
    script: effectiveSources(headerPolicy, 'script-src-elem', 'script-src'),
    style: effectiveSources(headerPolicy, 'style-src-elem', 'style-src'),
};
const headerUrlDirectives = {
    img: effectiveSources(headerPolicy, 'img-src'),
    media: effectiveSources(headerPolicy, 'media-src'),
    script: header.script,
    style: header.style,
    font: effectiveSources(headerPolicy, 'font-src'),
    frame: effectiveSources(headerPolicy, 'frame-src', 'child-src'),
    object: effectiveSources(headerPolicy, 'object-src'),
    // No default-src fallback: without form-action any target is allowed.
    form: sourceList(headerPolicy, 'form-action')
        ? {
              directive: 'form-action',
              sources: sourceList(headerPolicy, 'form-action'),
          }
        : 'unrestricted',
};
// Sources that let an injected <script src="data:..."> (or any host) through
// hashes, which never cover an element with a src (#335).
const unsafeScriptSources =
    /^(?:data:|blob:|filesystem:|https?:|(?:https?:\/\/)?\*(?::\*)?\/?)$/i;
const scriptSourceProblems = (sources, where) =>
    sources
        .filter((token) => unsafeScriptSources.test(token))
        .map(
            (token) =>
                `${where} allows ${token}, which lets an injected <script src> run (see CLAUDE.md's script-src bullet, #335)`,
        );
const unsafeScriptProblems = new Set();
for (const directives of [['script-src-elem', 'script-src'], ['script-src']]) {
    const effective = effectiveSources(headerPolicy, ...directives);
    for (const problem of scriptSourceProblems(
        effective?.sources ?? [],
        `netlify.toml's header ${effective?.directive}`,
    ))
        unsafeScriptProblems.add(problem);
}
// Attributes a javascript: URL runs from, under script-src.
const scriptUrlAttributes = new Set([
    'href',
    'xlink:href',
    'src',
    'action',
    'formaction',
]);
const upgradesInsecure =
    sourceList(headerPolicy, 'upgrade-insecure-requests') !== null;
// Which attributes load what, by element. <picture> sources take srcset
// (img-src); <video>/<audio> sources take src (media-src).
const urlAttributes = {
    img: { src: 'img', srcset: 'img' },
    source: { src: 'media', srcset: 'img' },
    video: { src: 'media', poster: 'img' },
    audio: { src: 'media' },
    image: { href: 'img', 'xlink:href': 'img' },
    input: { src: 'img', formaction: 'form' },
    script: { src: 'script' },
    iframe: { src: 'frame' },
    frame: { src: 'frame' },
    form: { action: 'form' },
    button: { formaction: 'form' },
    object: { data: 'object' },
    embed: { src: 'object' },
    track: { src: 'media' },
    // Islands import these at hydration, under script-src.
    'astro-island': {
        'component-url': 'script',
        'renderer-url': 'script',
        'before-hydration-url': 'script',
    },
};
const directiveNames = {
    img: 'img-src',
    media: 'media-src',
    script: 'script-src',
    style: 'style-src',
    font: 'font-src',
    frame: 'frame-src',
    object: 'object-src',
    form: 'form-action',
};
// <link> loads by rel (and, for preloads, by as).
const preloadKinds = {
    font: 'font',
    style: 'style',
    script: 'script',
    image: 'img',
    audio: 'media',
    video: 'media',
    track: 'media',
};
function linkKind(attrs) {
    const rel = (attrs.get('rel') ?? '').toLowerCase().split(/\s+/);
    if (rel.includes('stylesheet')) return 'style';
    if (rel.includes('modulepreload')) return 'script';
    if (rel.includes('icon') || rel.includes('apple-touch-icon')) return 'img';
    if (rel.includes('preload'))
        return preloadKinds[(attrs.get('as') ?? '').toLowerCase()];
    return undefined;
}
// URLs a stylesheet loads: @import under style-src, @font-face src under
// font-src, any other url() (backgrounds, masks, cursors) under img-src.
const cssString = String.raw`"((?:[^"\\\n]|\\[\s\S])*)"|'((?:[^'\\\n]|\\[\s\S])*)'`;
const cssUrl = String.raw`url\(\s*(?:${cssString}|([^)\s"']*))\s*\)`;
const firstGroup = (groups) => groups.find((v) => v != null) ?? '';
const unescapeCssString = (s) => s.replace(/\\\n|\\([\s\S])/g, '$1');
function cssUrls(css) {
    const found = [];
    const collect = (text, kind, how) => {
        for (const m of text.matchAll(new RegExp(cssUrl, 'gi')))
            found.push({
                raw: unescapeCssString(firstGroup(m.slice(1))),
                kind,
                how,
            });
    };
    const rest = css
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(
            new RegExp(String.raw`@import\s+(?:${cssUrl}|${cssString})`, 'gi'),
            (...m) => {
                const raw = firstGroup(m.slice(1, -2));
                found.push({
                    raw: unescapeCssString(raw),
                    kind: 'style',
                    how: '@import',
                });
                return '';
            },
        )
        .replace(/@font-face\s*\{[^}]*\}/gi, (block) => {
            collect(block, 'font', '@font-face src');
            return '';
        });
    collect(rest, 'img', 'url()');
    return found;
}
// A same-origin stylesheet's URLs, its same-origin @imports' included, each
// with the sheet it's in (relative URLs resolve against that sheet).
const stylesheetCache = new Map();
async function stylesheetRefs(sheetUrl, seen = new Set()) {
    if (sheetUrl.origin !== siteOrigin || seen.has(sheetUrl.href)) return [];
    seen.add(sheetUrl.href);
    if (!stylesheetCache.has(sheetUrl.href)) {
        let css = null;
        try {
            const file = path.join(dist, decodeURIComponent(sheetUrl.pathname));
            css = await fs.readFile(file, 'utf8');
        } catch {
            // A missing file is check:dist's to report.
        }
        stylesheetCache.set(sheetUrl.href, css);
    }
    const css = stylesheetCache.get(sheetUrl.href);
    if (css == null) return [];
    const sheet = sheetUrl.pathname.slice(1);
    const refs = [];
    for (const ref of cssUrls(css)) {
        refs.push({ ...ref, base: sheetUrl, sheet });
        if (ref.kind !== 'style') continue;
        try {
            refs.push(
                ...(await stylesheetRefs(new URL(ref.raw, sheetUrl), seen)),
            );
        } catch {
            // Unparseable; reported through its own entry.
        }
    }
    return refs;
}

// Inline elements' verdicts per page are identical, so decide each once.
const headerVerdicts = new Map();

const problems = [];
const pages = [];
// "<kind> <hash>" -> the element and every page it appears on.
const inlineElements = new Map();
// Same shape, for inline elements before the meta CSP.
const beforeMeta = new Map();
// Same shape, for inline elements netlify.toml's header CSP blocks.
const headerBlocked = new Map();
// "<directive> <url>" -> the URL and every page it appears on.
const blockedUrls = new Map();

function record(map, key, entry, page) {
    if (!map.has(key)) map.set(key, { ...entry, foundOn: [] });
    const { foundOn } = map.get(key);
    if (!foundOn.includes(page)) foundOn.push(page);
}

for (const file of htmlFiles) {
    const page = path.relative(dist, file);
    const html = await fs.readFile(file, 'utf8');

    const meta = [...html.matchAll(metaPattern)].find(
        ([, attrs]) =>
            parseAttrs(attrs).get('http-equiv')?.toLowerCase() ===
            'content-security-policy',
    );
    if (!meta) {
        problems.push(
            `${page}: no <meta http-equiv="content-security-policy">`,
        );
        continue;
    }
    const policy = decodeEntities(parseAttrs(meta[1]).get('content') ?? '');
    const allowed = {
        script: hashList(policy, 'script-src'),
        style: hashList(policy, 'style-src'),
    };
    for (const [kind, hashes] of Object.entries(allowed)) {
        if (!hashes) problems.push(`${page}: meta CSP has no ${kind}-src`);
    }
    for (const directive of ['script-src-elem', 'script-src']) {
        for (const problem of scriptSourceProblems(
            sourceList(policy, directive) ?? [],
            `the meta CSP's ${directive} (security.csp in astro.config.mjs)`,
        ))
            unsafeScriptProblems.add(problem);
    }
    const metaUrlDirectives = {
        script: effectiveSources(policy, 'script-src-elem', 'script-src'),
        style: effectiveSources(policy, 'style-src-elem', 'style-src'),
    };
    pages.push({ page, allowed });

    // The header governs every inline element; the meta CSP only what's
    // parsed after it, so BaseLayout's earlier dark-mode script is header-only.
    const metaEnd = meta.index + meta[0].length;
    const pageUrl = new URL(`/${page.split(path.sep).join('/')}`, siteOrigin);
    // The header always; the meta CSP's script/style-src only after the meta.
    const policiesFor = (kindOfUrl, afterMeta) => [
        {
            where: "netlify.toml's header",
            effective: headerUrlDirectives[kindOfUrl],
        },
        ...(metaUrlDirectives[kindOfUrl] && afterMeta
            ? [
                  {
                      where: "the meta CSP's",
                      suffix: " (astro.config.mjs's security.csp)",
                      effective: metaUrlDirectives[kindOfUrl],
                  },
              ]
            : []),
    ];
    const checkUrl = (raw, base, kindOfUrl, afterMeta, label = raw) => {
        let url;
        try {
            url = new URL(raw, base);
            if (upgradesInsecure && url.protocol === 'http:')
                url.protocol = 'https:';
        } catch {
            url = null;
        }
        for (const { where, suffix = '', effective } of policiesFor(
            kindOfUrl,
            afterMeta,
        )) {
            if (effective === 'unrestricted') continue;
            if (url && effective && allowsUrl(effective.sources, url)) continue;
            const directive = `${where} ${effective?.directive ?? `${directiveNames[kindOfUrl]} (missing, and no default-src)`}${suffix}`;
            record(
                blockedUrls,
                `${directive} ${label}`,
                { directive, raw: label, kind: kindOfUrl },
                page,
            );
        }
    };
    for (const match of html.matchAll(tokenPattern)) {
        const [, name, attrSource, body] = match;
        if (!name) continue;
        const kind = name.toLowerCase();
        const attrs = parseAttrs(attrSource);
        if (kind === 'script') {
            if (attrs.has('src')) continue;
            const type = (attrs.get('type') ?? '').trim().toLowerCase();
            if (!javascriptTypes.test(type)) continue;
        }
        const hash = `sha256-${inlineDigest(body)}`;
        const key = `${kind} ${hash}`;
        const entry = {
            kind,
            hash,
            label: `<${name}${attrSource}> "${excerpt(body)}"`,
        };
        if (!headerVerdicts.has(key)) {
            headerVerdicts.set(
                key,
                !!header[kind] &&
                    allowsInline(header[kind].sources, kind, body),
            );
        }
        if (!headerVerdicts.get(key)) record(headerBlocked, key, entry, page);
        const afterMeta = match.index >= metaEnd;
        record(afterMeta ? inlineElements : beforeMeta, key, entry, page);
        if (kind === 'style') {
            for (const { raw, kind: kindOfUrl, how } of cssUrls(body))
                checkUrl(
                    raw,
                    pageUrl,
                    kindOfUrl,
                    afterMeta,
                    `${raw} (${how} in an inline <style>)`,
                );
        }
    }

    // Hashes can't cover style="" attributes (that needs 'unsafe-hashes').
    const markup = html.replace(tokenPattern, (_, name, attrSource) =>
        name ? `<${name}${attrSource}></${name}>` : '',
    );
    const tags = [...markup.matchAll(tagPattern)];
    const styled = tags.filter(([, attrSource]) =>
        parseAttrs(attrSource).has('style'),
    );
    if (styled.length > 0) {
        problems.push(
            `${page}: ${styled.length} style attribute(s), first on ${excerpt(styled[0][0])}`,
        );
    }
    // Or on* handlers and javascript: URLs ('unsafe-hashes'/'unsafe-inline'),
    // before the meta too, since a soft navigation inserts new head elements
    // under the previous page's meta CSP.
    for (const [tag, attrSource] of tags) {
        for (const [attr, value] of parseAttrs(attrSource)) {
            const reason = /^on[a-z]+$/.test(attr)
                ? `${attr} handler`
                : scriptUrlAttributes.has(attr) &&
                    /^javascript:/i.test(
                        decodeEntities(value)
                            .replace(/[\t\n\r]/g, '')
                            .trim(),
                    )
                  ? `javascript: URL in ${attr}`
                  : null;
            if (reason) {
                problems.push(
                    `${page}: ${reason} on ${excerpt(tag)} is blocked (no 'unsafe-hashes' or 'unsafe-inline' in the meta CSP's script-src): use an Astro <script> with addEventListener instead`,
                );
            }
        }
    }

    // As for inline code, the meta CSP only governs what's parsed after it.
    const markupMetaEnd = [...markup.matchAll(metaPattern)]
        .filter(
            ([, attrs]) =>
                parseAttrs(attrs).get('http-equiv')?.toLowerCase() ===
                'content-security-policy',
        )
        .map((m) => m.index + m[0].length)[0];
    for (const { 0: tag, 1: attrSource, index } of tags) {
        const name = tag.match(/^<([a-zA-Z][\w:-]*)/)?.[1].toLowerCase();
        const attrs = parseAttrs(attrSource);
        const loaders =
            name === 'link'
                ? { href: linkKind(attrs) }
                : { ...urlAttributes[name] };
        if (name === 'input' && attrs.get('type')?.toLowerCase() !== 'image')
            delete loaders.src;
        const afterMeta = index >= markupMetaEnd;
        for (const [attr, kindOfUrl] of Object.entries(loaders)) {
            if (!kindOfUrl || !attrs.has(attr)) continue;
            const value = decodeEntities(attrs.get(attr));
            const raws = attr === 'srcset' ? srcsetUrls(value) : [value.trim()];
            for (const raw of raws)
                checkUrl(raw, pageUrl, kindOfUrl, afterMeta);
        }
        // What the stylesheet itself loads, under the same policies as the
        // <link> (only the header has a font-src/img-src).
        if (
            name === 'link' &&
            linkKind(attrs) === 'style' &&
            attrs.has('href')
        ) {
            let sheetUrl;
            try {
                sheetUrl = new URL(
                    decodeEntities(attrs.get('href')).trim(),
                    pageUrl,
                );
            } catch {
                continue;
            }
            for (const {
                raw,
                kind: kindOfUrl,
                how,
                base,
                sheet,
            } of await stylesheetRefs(sheetUrl))
                checkUrl(
                    raw,
                    base,
                    kindOfUrl,
                    afterMeta,
                    `${raw} (${how} in ${sheet})`,
                );
        }
    }
}

// Checked against every page's policy, not just its own: after a ClientRouter
// navigation the first page's meta CSP is still enforced too.
const where = (list) =>
    list.length > 1 && list.length === pages.length
        ? 'every page'
        : list.join(', ');
// Before the meta only the header applies, but only on a hard load: the
// router keeps a head element every page shares and runs any other one under
// the previous page's meta CSP, so a page-specific one needs its hash there.
for (const { foundOn, ...entry } of beforeMeta.values()) {
    if (foundOn.length === pages.length) continue;
    const label = `${entry.label} (before the meta CSP, but not on every page)`;
    for (const page of foundOn)
        record(
            inlineElements,
            `before ${entry.kind} ${entry.hash}`,
            { ...entry, label },
            page,
        );
}
for (const { kind, hash, label, foundOn } of inlineElements.values()) {
    const missingOn = pages
        .filter(({ allowed }) => allowed[kind] && !allowed[kind].has(hash))
        .map(({ page }) => page);
    if (missingOn.length > 0) {
        problems.push(
            `${label} on ${where(foundOn)} needs '${hash}' in ${kind}-src on ${where(missingOn)}`,
        );
    }
}

for (const { kind, label, foundOn } of headerBlocked.values()) {
    const effective = header[kind];
    const disablers =
        kind === 'script'
            ? "a hash, nonce or 'strict-dynamic'"
            : 'a hash or nonce';
    const reason = !effective
        ? `netlify.toml's header CSP has no ${kind}-src or default-src`
        : disablesUnsafeInline(effective.sources, kind)
          ? `netlify.toml's header ${effective.directive} lists ${disablers}, which disables its 'unsafe-inline' (remove it)`
          : `netlify.toml's header ${effective.directive} has no 'unsafe-inline' or matching hash`;
    problems.push(`${label} on ${where(foundOn)} is blocked: ${reason}`);
}

for (const { directive, raw, kind, foundOn } of blockedUrls.values()) {
    const fix =
        kind === 'form'
            ? 'post to this site (e.g. Netlify Forms)'
            : 'self-host the file next to the content that uses it';
    problems.push(
        `${raw} on ${where(foundOn)} is blocked by ${directive}: ${fix}, or widen ${directiveNames[kind]} in ${kind === 'script' || kind === 'style' ? "netlify.toml and astro.config.mjs's security.csp" : 'netlify.toml'} deliberately`,
    );
}

if (inlineElements.size === 0) {
    console.error(
        'No inline scripts or styles after the CSP <meta> in dist/. Is the build output complete?',
    );
    process.exit(1);
}

if (unsafeScriptProblems.size > 0) {
    console.error('Unsafe script-src sources:');
    for (const problem of unsafeScriptProblems) console.error(`  ${problem}`);
}
if (problems.length > 0) {
    console.error(
        "Built HTML the meta CSP (security.csp in astro.config.mjs) or netlify.toml's CSP header will block:",
    );
    for (const problem of problems) console.error(`  ${problem}`);
}
if (problems.length > 0 || unsafeScriptProblems.size > 0) process.exit(1);

console.log(
    `CSP check passed (${htmlFiles.length} pages, ${inlineElements.size} distinct inline scripts/styles after the meta CSP, all inline code and script/style/font/image/media/frame/object/form URLs (stylesheets' @import and url() included) allowed by both policies, no data:, blob: or wildcard script source, no style attributes, event-handler attributes or javascript: URLs).`,
);
