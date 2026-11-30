const { execFileSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const sdk = path.join(root, 'packages', 'appstent-rn-framework');
const output = path.join(root, 'dist', 'sdk');
const schema = 'src/ViewContent.schema.json';
const requiredFiles = new Set([
  'LICENSE', 'README.md', 'package.json', 'src/index.ts', schema,
  'src/ViewContentPlatformValidation.js', 'dist/index.d.ts',
]);

function sha256(file) {
  return createHash('sha256').update(readFileSync(file)).digest('hex');
}

if (sha256(path.join(sdk, 'LICENSE')) !== sha256(path.join(root, 'LICENSE'))) {
  throw new Error('The SDK license must match the repository license.');
}

const staging = mkdtempSync(path.join(tmpdir(), 'appstent-sdk-'));
try {
  rmSync(path.join(sdk, 'dist'), { recursive: true, force: true });
  const [packed] = JSON.parse(execFileSync('npm', [
    'pack', '--json', '--pack-destination', staging, '--cache', path.join(staging, 'cache'),
  ], { cwd: sdk, encoding: 'utf8' }));

  for (const { path: file } of packed.files) {
    if (requiredFiles.delete(file)) continue;
    const isSource = /^src\/(?:[\w-]+\/)*[\w-]+\.tsx?$/.test(file);
    const isDeclaration = /^dist\/(?:[\w-]+\/)*[\w-]+\.d\.ts$/.test(file);
    const isDevelopmentFile = /(?:^|\/)(?:__tests__|__fixtures__|__mocks__|fixtures|preview_module)(?:\/|$)|\.(?:test|spec)\./.test(file);
    if ((!isSource && !isDeclaration) || isDevelopmentFile) {
      throw new Error(`Unexpected SDK tarball file: ${file}`);
    }
  }
  if (requiredFiles.size > 0) {
    throw new Error(`Missing SDK tarball files: ${[...requiredFiles].join(', ')}`);
  }

  const tarball = path.join(output, packed.filename);
  mkdirSync(output, { recursive: true });
  copyFileSync(path.join(staging, packed.filename), tarball);
  console.log(JSON.stringify({
    name: packed.name,
    version: packed.version,
    tarball: path.relative(root, tarball),
    integrity: packed.integrity,
    sha256: sha256(tarball),
    schemaSha256: sha256(path.join(sdk, schema)),
  }, null, 2));
} finally {
  rmSync(staging, { recursive: true, force: true });
}
