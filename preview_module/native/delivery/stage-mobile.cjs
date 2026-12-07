const { execFileSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const { copyFileSync, cpSync, mkdirSync, readFileSync, readdirSync, writeFileSync } = require('node:fs');
const path = require('node:path');

const moduleRoot = path.resolve(__dirname, '../..');
const repo = path.dirname(moduleRoot);
const [sdkArchive, outputDirectory] = process.argv.slice(2);
if (!sdkArchive || !outputDirectory || process.argv.length !== 4) {
  console.error('Usage: node stage-mobile.cjs sdk-tarball new-output-directory');
  process.exit(2);
}

const sdkPin = {
  version: '0.0.7-rc.2',
  sha256: 'b181cc3e583df79e545318d275acae5b4d3557289e10183a0fdde94ae98abbd5',
  schemaSha256: '59b168a3a50de1ffc52d17c60a86ba70e550433938e3088d33a0194e42ca6962',
};
const archive = path.resolve(sdkArchive);
const sdk = readFileSync(archive);
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
if (sha256(sdk) !== sdkPin.sha256) {
  throw new Error('SDK archive SHA-256 does not match the pinned mobile candidate.');
}

const lock = require(path.join(moduleRoot, 'package-lock.json'));
const manifest = require(path.join(moduleRoot, 'package.json'));
const sdkName = '@appstent/react-native';
const sdkPath = `vendor/appstent-react-native-${sdkPin.version}.tgz`;
const sdkEntry = lock.packages[`node_modules/${sdkName}`];
const integrity = 'sha512-' + createHash('sha512').update(sdk).digest('base64');
if (manifest.dependencies[sdkName] !== `file:${sdkPath}` ||
    sdkEntry?.resolved !== `file:${sdkPath}` || sdkEntry.version !== sdkPin.version ||
    sdkEntry.integrity !== integrity) {
  throw new Error('Preview dependency and lockfile must both pin the verified SDK archive.');
}

const schema = execFileSync('tar', ['-xOf', archive, 'package/src/ViewContent.schema.json']);
if (sha256(schema) !== sdkPin.schemaSha256) {
  throw new Error('SDK ViewContent schema SHA-256 does not match the pinned schema.');
}

const sourceBaseCommit = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: repo, encoding: 'utf8' }).trim();
const output = path.resolve(outputDirectory);
mkdirSync(output);
for (const entry of [
  'index.js', 'babel.config.js', 'metro.config.js', 'package.json', 'package-lock.json',
  'tsconfig.json', 'jest.config.js', '__tests__', 'src', 'native/ios', 'native/android',
]) {
  const target = path.join(output, entry);
  mkdirSync(path.dirname(target), { recursive: true });
  cpSync(path.join(moduleRoot, entry), target, { recursive: true });
}
copyFileSync(path.join(repo, 'LICENSE'), path.join(output, 'LICENSE'));
copyFileSync(path.join(__dirname, 'README.md'), path.join(output, 'README.md'));
mkdirSync(path.join(output, 'vendor'));
writeFileSync(path.join(output, sdkPath), sdk);

function listFiles(directory) {
  return readdirSync(path.join(output, directory), { withFileTypes: true }).flatMap((entry) => {
    const relative = path.posix.join(directory, entry.name);
    return entry.isDirectory() ? listFiles(relative) : [relative];
  });
}

const files = Object.fromEntries(listFiles('').sort().map((file) => [
  file, sha256(readFileSync(path.join(output, file))),
]));
const delivery = {
  rendererVersion: manifest.version,
  sourceBaseCommit,
  platforms: ['ios', 'android'],
  sdk: { name: sdkName, ...sdkPin, integrity },
  reactNative: lock.packages['node_modules/react-native'].version,
  files,
};
writeFileSync(path.join(output, 'delivery.json'), JSON.stringify(delivery, null, 2) + '\n');
console.log(output);
