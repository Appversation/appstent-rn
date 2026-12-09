const assert = require('node:assert/strict');
const path = require('node:path');

const sdkPath = require.resolve('@appstent/react-native/package.json');
assert.equal(require(sdkPath).version, '0.0.10');
assert.equal(require('react/package.json').version, '19.1.4');
const react = require.resolve('react');
for (const directory of [
  path.dirname(sdkPath),
  path.dirname(require.resolve('react-native-macos/package.json')),
  path.resolve('build/shell'),
]) {
  assert.equal(require.resolve('react', { paths: [directory] }), react);
}
