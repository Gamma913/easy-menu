import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

test('build publishes only site assets, supports project URLs and rejects stale HTML', async () => {
  const temporary = await mkdtemp(join(tmpdir(), 'easy-menu-build-'));
  try {
    const root = new URL('../', import.meta.url);
    for (const directory of ['src', 'scripts', 'styles']) {
      await cp(new URL(`${directory}/`, root), join(temporary, directory), { recursive: true });
    }
    await mkdir(join(temporary, 'img'));
    await writeFile(join(temporary, 'img/1.jpg'), 'fixture');
    // Neither source files nor an old custom-domain configuration should ship.
    await writeFile(join(temporary, 'CNAME'), 'example.invalid');
    const run = (...args) => execFileSync(process.execPath, [join(temporary, 'scripts/build.mjs'), ...args], { stdio: 'pipe' });
    run();
    const dist = join(temporary, 'dist');
    assert.deepEqual((await readdir(dist)).sort(), [
      '.nojekyll', 'Easy_menu.html', 'img', 'index.html', 'scripts', 'styles',
    ]);
    assert.deepEqual(await readdir(join(dist, 'scripts')), ['image-fallback.js']);
    const page = await readFile(join(dist, 'index.html'), 'utf8');
    assert.equal(page, await readFile(join(dist, 'Easy_menu.html'), 'utf8'));
    assert.equal(page, await readFile(join(temporary, 'Easy_menu.html'), 'utf8'));
    for (const asset of ['styles/menu.css', 'scripts/image-fallback.js', 'img/1.jpg']) {
      assert.ok(page.includes(`"${asset}"`));
      assert.equal(new URL(asset, 'https://gamma913.github.io/easy-menu/').pathname, `/easy-menu/${asset}`);
      assert.ok((await readFile(join(dist, asset))).length > 0);
    }
    run('--check');
    await writeFile(join(temporary, 'Easy_menu.html'), 'outdated');
    assert.throws(() => run('--check'), /outdated/);
    await writeFile(join(dist, 'stale.txt'), 'old artifact');
    run();
    assert.ok(!(await readdir(dist)).includes('stale.txt'));
    run('--check');
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
});
