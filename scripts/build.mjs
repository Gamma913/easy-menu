import { cp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { renderMenuPage } from '../src/menu/render.mjs';

const root = new URL('../', import.meta.url);
const read = (path) => readFile(new URL(path, root), 'utf8');
const [template, site, menu, images, css, script] = await Promise.all([
  read('src/menu/page.html'), read('src/data/site.json'), read('src/data/menu.json'),
  readdir(new URL('img/', root)), read('styles/menu.css'), read('scripts/menu.js'),
]);
const assetVersion = createHash('sha256').update(css).update(script).digest('hex').slice(0, 12);
const output = renderMenuPage(template, JSON.parse(site), JSON.parse(menu), new Set(images.map((name) => `img/${name}`)), assetVersion);

if (process.argv.includes('--check')) {
  if (await read('index.html') !== output) {
    throw new Error('index.html is outdated. Run npm run build.');
  }
  console.log('index.html is up to date.');
} else {
  await Promise.all([
    writeFile(new URL('index.html', root), output),
    writeFile(new URL('.nojekyll', root), ''),
    rm(new URL('2/', root), { recursive: true, force: true }),
    rm(new URL('Easy_menu.html', root), { force: true }),
  ]);
  const destination = new URL('dist/', root);
  await rm(destination, { recursive: true, force: true });
  await Promise.all([
    mkdir(new URL('scripts/', destination), { recursive: true }),
    mkdir(new URL('styles/', destination), { recursive: true }),
  ]);
  await Promise.all([
    writeFile(new URL('index.html', destination), output),
    writeFile(new URL('.nojekyll', destination), ''),
    cp(new URL('img/', root), new URL('img/', destination), { recursive: true }),
    cp(new URL('styles/menu.css', root), new URL('styles/menu.css', destination)),
    cp(new URL('scripts/menu.js', root), new URL('scripts/menu.js', destination)),
  ]);
  console.log('Built index.html and dist/ (GitHub Pages).');
}
