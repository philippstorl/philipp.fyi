import fs from 'fs/promises';
import path from 'path';
import { dist, listDistFiles } from './dist-files.mjs';
import { attrsSource, listHtmlFiles } from './dist-html.mjs';

// An inline <script type="module"> makes ClientRouter inject a
// <script src="data:..."> barrier on soft navigation, which script-src
// (no data:) blocks. Runs against dist/.

const files = await listDistFiles();

const htmlFiles = listHtmlFiles(files);

// Mirrors runScripts()'s own test: type exactly "module", no src attribute.
const scriptPattern = new RegExp(String.raw`<script\b(${attrsSource})>`, 'gi');
const problems = [];
let moduleCount = 0;

for (const file of htmlFiles) {
    const html = await fs.readFile(file, 'utf8');
    for (const [tag, attrs = ''] of html.matchAll(scriptPattern)) {
        if (!/(?:^|\s)type\s*=\s*["']?module["'\s/>]/i.test(`${attrs}>`))
            continue;
        moduleCount++;
        if (!/(?:^|\s)src\s*=/i.test(attrs)) {
            problems.push(`${path.relative(dist, file)}: ${tag}`);
        }
    }
}

if (moduleCount === 0) {
    console.error(
        'No module scripts found in dist/. Is the build output complete?',
    );
    process.exit(1);
}

if (problems.length > 0) {
    console.error(
        'Inline module scripts (see vite.build.assetsInlineLimit in astro.config.mjs):',
    );
    for (const problem of problems) console.error(`  ${problem}`);
    process.exit(1);
}

console.log(
    `Inline module script check passed (${moduleCount} module scripts, all external).`,
);
