import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { renderPage } from '../src/render-page.mjs';

const root = new URL('../', import.meta.url);
const read = (path) => readFile(new URL(path, root), 'utf8');
const [template, site, menu] = await Promise.all([
  read('src/templates/page.html'), read('src/data/site.json'), read('src/data/menu.json'),
]);
const output = renderPage(template, JSON.parse(site), JSON.parse(menu));

if (process.argv.includes('--check')) {
  if (await read('Easy_menu.html') !== output) {
    throw new Error('Easy_menu.html is outdated. Run npm run build.');
  }
  console.log('Easy_menu.html is up to date.');
} else {
  await writeFile(new URL('Easy_menu.html', root), output);
  const destination = new URL('dist/', root);
  await rm(destination, { recursive: true, force: true });
  await mkdir(new URL('scripts/', destination), { recursive: true });
  await Promise.all([
    writeFile(new URL('index.html', destination), output),
    writeFile(new URL('Easy_menu.html', destination), output),
    writeFile(new URL('.nojekyll', destination), ''),
    cp(new URL('styles/', root), new URL('styles/', destination), { recursive: true }),
    cp(new URL('img/', root), new URL('img/', destination), { recursive: true }),
    cp(new URL('scripts/image-fallback.js', root), new URL('scripts/image-fallback.js', destination)),
  ]);
  console.log('Built Easy_menu.html and dist/ (GitHub Pages).');
}
