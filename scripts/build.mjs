import { cp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { renderPage } from '../src/render-page.mjs';
import { renderVersionTwo } from '../src/v2/render.mjs';
import { renderAlternative } from '../src/alternative/render.mjs';

const root = new URL('../', import.meta.url);
const read = (path) => readFile(new URL(path, root), 'utf8');
const [template, site, menu, templateV2, images, cssV2, scriptV2, templateAlternative, cssAlternative, scriptAlternative, fontCss] = await Promise.all([
  read('src/templates/page.html'), read('src/data/site.json'), read('src/data/menu.json'),
  read('src/v2/page.html'), readdir(new URL('img/', root)),
  read('styles/v2.css'), read('scripts/menu-v2.js'),
  read('src/alternative/page.html'), read('styles/alternative.css'), read('scripts/menu-alternative.js'), read('styles/alternative-fonts.css'),
]);
const output = renderPage(template, JSON.parse(site), JSON.parse(menu));
const assetVersion = createHash('sha256').update(cssV2).update(scriptV2).digest('hex').slice(0, 12);
const alternativeVersion = createHash('sha256').update(cssAlternative).update(scriptAlternative).update(fontCss).digest('hex').slice(0, 12);
const outputV2 = renderAlternative(templateAlternative, JSON.parse(site), JSON.parse(menu), new Set(images.map((name) => `img/${name}`)), alternativeVersion);
const outputPrimary = renderVersionTwo(templateV2, JSON.parse(site), JSON.parse(menu), new Set(images.map((name) => `img/${name}`)), assetVersion, './');

if (process.argv.includes('--check')) {
  if (await read('index.html') !== outputPrimary) {
    throw new Error('index.html is outdated. Run npm run build.');
  }
  if (await read('Easy_menu.html') !== output) {
    throw new Error('Easy_menu.html is outdated. Run npm run build.');
  }
  if (await read('2/index.html') !== outputV2) {
    throw new Error('2/index.html is outdated. Run npm run build.');
  }
  console.log('Both menu versions are up to date.');
} else {
  // Keep the branch-based Pages entry point identical to the built artifact.
  // This prevents GitHub's legacy publisher from turning README into a site.
  await writeFile(new URL('index.html', root), outputPrimary);
  await writeFile(new URL('.nojekyll', root), '');
  await writeFile(new URL('Easy_menu.html', root), output);
  await mkdir(new URL('2/', root), { recursive: true });
  await writeFile(new URL('2/index.html', root), outputV2);
  const destination = new URL('dist/', root);
  await rm(destination, { recursive: true, force: true });
  await mkdir(new URL('scripts/', destination), { recursive: true });
  await mkdir(new URL('2/', destination), { recursive: true });
  await Promise.all([
    writeFile(new URL('index.html', destination), outputPrimary),
    writeFile(new URL('Easy_menu.html', destination), output),
    writeFile(new URL('2/index.html', destination), outputV2),
    writeFile(new URL('.nojekyll', destination), ''),
    cp(new URL('styles/', root), new URL('styles/', destination), { recursive: true }),
    cp(new URL('img/', root), new URL('img/', destination), { recursive: true }),
    cp(new URL('fonts/', root), new URL('fonts/', destination), { recursive: true }),
    cp(new URL('scripts/image-fallback.js', root), new URL('scripts/image-fallback.js', destination)),
    cp(new URL('scripts/menu-v2.js', root), new URL('scripts/menu-v2.js', destination)),
    cp(new URL('scripts/menu-alternative.js', root), new URL('scripts/menu-alternative.js', destination)),
  ]);
  console.log('Built both menu versions and dist/ (GitHub Pages).');
}
