jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock')
);

import { ViewContent } from '../src/ViewContent';

test('creates loaded view content from inline descriptors', () => {
  const content = ViewContent.fromDescriptor({
    type: 'text',
    text: 'Hello'
  });

  expect(content.isLoaded).toBe(true);
  expect(content.type).toBe('text');
  expect(content.get<string>('text')).toBe('Hello');
});
