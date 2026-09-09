import * as assert from 'assert/strict';
import * as fs from 'fs/promises';
import * as os from 'os';
import * as path from 'path';
import type { IScopedLogger } from '@rushstack/heft';
import { updateOrCompareOutputs } from '../index';

async function withFixture(
  callback: (buildFolderPath: string, folder: string) => Promise<void>
): Promise<void> {
  const folder: string = await fs.mkdtemp(path.join(os.tmpdir(), 'sparo-golden-'));
  try {
    const buildFolderPath: string = path.join(folder, 'build');
    await fs.mkdir(path.join(buildFolderPath, 'temp', 'etc'), { recursive: true });
    await fs.mkdir(path.join(buildFolderPath, 'etc', 'nested'), { recursive: true });
    await fs.writeFile(path.join(buildFolderPath, 'temp', 'etc', 'current.txt'), 'current\n');
    await fs.writeFile(path.join(buildFolderPath, 'etc', 'current.txt'), 'old\n');
    await fs.writeFile(path.join(buildFolderPath, 'etc', 'stale.txt'), 'stale\n');
    await fs.writeFile(path.join(buildFolderPath, 'etc', 'nested', 'stale.txt'), 'nested stale\n');
    await fs.writeFile(path.join(folder, 'stale.txt'), 'outside\n');
    await callback(buildFolderPath, folder);
  } finally {
    assert.equal(path.dirname(path.resolve(folder)), path.resolve(os.tmpdir()));
    assert.ok(path.basename(folder).startsWith('sparo-golden-'));
    await fs.rm(folder, { recursive: true, force: true });
  }
}

test('local refresh removes obsolete expected files and preserves unrelated files', async () => {
  await withFixture(async (buildFolderPath, folder) => {
    const warnings: Error[] = [];
    await updateOrCompareOutputs({
      buildFolderPath,
      production: false,
      logger: {
        emitWarning: (error: Error) => warnings.push(error),
        emitError: assert.fail
      } as unknown as IScopedLogger
    });
    await assert.rejects(fs.access(path.join(buildFolderPath, 'etc', 'stale.txt')), { code: 'ENOENT' });
    await assert.rejects(fs.access(path.join(buildFolderPath, 'etc', 'nested', 'stale.txt')), {
      code: 'ENOENT'
    });
    assert.equal(await fs.readFile(path.join(buildFolderPath, 'etc', 'current.txt'), 'utf8'), 'current\n');
    assert.equal(await fs.readFile(path.join(folder, 'stale.txt'), 'utf8'), 'outside\n');
    assert.equal(warnings.length, 1);
  });
});

test('production comparison reports differences without modifying expected files', async () => {
  await withFixture(async (buildFolderPath) => {
    const errors: Error[] = [];
    await updateOrCompareOutputs({
      buildFolderPath,
      production: true,
      logger: {
        emitWarning: assert.fail,
        emitError: (error: Error) => errors.push(error)
      } as unknown as IScopedLogger
    });
    assert.equal(await fs.readFile(path.join(buildFolderPath, 'etc', 'stale.txt'), 'utf8'), 'stale\n');
    assert.equal(
      await fs.readFile(path.join(buildFolderPath, 'etc', 'nested', 'stale.txt'), 'utf8'),
      'nested stale\n'
    );
    assert.equal(await fs.readFile(path.join(buildFolderPath, 'etc', 'current.txt'), 'utf8'), 'old\n');
    assert.equal(errors.length, 1);
    assert.match(errors[0].message, /stale\.txt/);
  });
});
