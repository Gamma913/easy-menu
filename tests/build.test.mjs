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
    for (const directory of ['src', 'scripts', 'styles', 'fonts']) {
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
      '.nojekyll', '2', 'Easy_menu.html', 'fonts', 'img', 'index.html', 'scripts', 'styles',
    ]);
    assert.deepEqual((await readdir(join(dist, 'scripts'))).sort(), ['image-fallback.js', 'menu-alternative.js', 'menu-v2.js']);
    const page = await readFile(join(dist, 'index.html'), 'utf8');
    const legacy = await readFile(join(dist, 'Easy_menu.html'), 'utf8');
    assert.equal(legacy, await readFile(join(temporary, 'Easy_menu.html'), 'utf8'));
    assert.notEqual(page, legacy);
    assert.equal((page.match(/data-name=/g) || []).length, 56);
    assert.equal((legacy.match(/class="card"/g) || []).length, 56);
    assert.equal(page, await readFile(join(temporary, 'index.html'), 'utf8'));
    assert.equal(await readFile(join(temporary, '.nojekyll'), 'utf8'), '');
    assert.ok(!page.includes('CI and Pages'));
    const versionTwo = await readFile(join(dist, '2/index.html'), 'utf8');
    assert.equal(versionTwo, await readFile(join(temporary, '2/index.html'), 'utf8'));
    assert.notEqual(page, versionTwo);
    assert.ok(page.includes('./Easy_menu.html'));
    assert.ok(versionTwo.includes('../styles/alternative.css'));
    assert.ok(versionTwo.includes('../scripts/menu-alternative.js'));
    assert.ok(versionTwo.includes('href="../"'));
    assert.ok(versionTwo.includes('Что на обед?'));
    assert.equal((versionTwo.match(/data-name=/g) || []).length, 56);
    assert.ok((await readFile(join(dist, 'fonts/alternative/golos-text-cyrillic.woff2'))).length > 0);
    for (const asset of ['styles/v2.css', 'scripts/menu-v2.js', 'img/1.jpg']) {
      assert.ok(page.includes(`"./${asset}`));
      assert.equal(new URL(asset, 'https://gamma913.github.io/easy-menu/').pathname, `/easy-menu/${asset}`);
      assert.ok((await readFile(join(dist, asset))).length > 0);
    }
    assert.ok(legacy.includes('href="styles/menu.css"'));
    assert.ok(legacy.includes('src="scripts/image-fallback.js"'));
    run('--check');
    await writeFile(join(temporary, 'index.html'), 'outdated');
    assert.throws(() => run('--check'), /outdated/);
    run();
    await writeFile(join(temporary, '2/index.html'), 'outdated');
    assert.throws(() => run('--check'), /outdated/);
    run();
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
