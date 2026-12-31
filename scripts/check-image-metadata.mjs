import { execFileSync } from 'child_process';
import { existsSync } from 'fs';
import path from 'path';
import sharp from 'sharp';

// Fails on EXIF/XMP/IPTC in any repo raster (issue #765): Sharp strips it
// from dist/, but the public repo would keep a photo's GPS position in history.
const root = path.resolve(import.meta.dirname, '..');
const imagePattern = /\.(?:jpe?g|png|webp|avif|gif|tiff?)$/i;

// Untracked (not ignored) files too, so a local run catches an image before
// it's committed, when stripping it still needs no history rewrite.
const files = execFileSync(
    'git',
    ['ls-files', '-z', '--cached', '--others', '--exclude-standard'],
    {
        cwd: root,
        encoding: 'utf8',
    },
)
    .split('\0')
    .filter((file) => imagePattern.test(file))
    // A tracked file deleted in the working tree isn't there to read.
    .filter((file) => existsSync(path.join(root, file)));

if (files.length === 0) {
    console.error('No images found. Is this a git checkout?');
    process.exit(1);
}

const problems = [];
for (const file of files) {
    try {
        const metadata = await sharp(path.join(root, file)).metadata();
        const found = ['exif', 'xmp', 'iptc'].filter((key) => metadata[key]);
        if (found.length > 0) problems.push(`${file}: ${found.join(', ')}`);
    } catch (error) {
        problems.push(`${file}: unreadable (${error.message})`);
    }
}

if (problems.length > 0) {
    console.error(
        'Images with embedded metadata (location, camera, software):',
    );
    for (const problem of problems) console.error(`  ${problem}`);
    console.error(
        'Strip it with `exiftool -all= <file>` (it drops an EXIF rotation too, so check the result). If it was already committed, rewrite that commit too: git history keeps the original.',
    );
    process.exit(1);
}

console.log(
    `Image metadata check passed (${files.length} images, no EXIF/XMP/IPTC).`,
);
