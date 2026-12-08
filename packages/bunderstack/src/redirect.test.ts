import { expect, test } from 'bun:test'

import { safeRedirectPath } from './redirect'

test('only paths that stay on the origin are kept', () => {
  expect(safeRedirectPath('/app')).toBe('/app')
  expect(safeRedirectPath('/boards/1?tab=a#top')).toBe('/boards/1?tab=a#top')
  expect(safeRedirectPath('/%5Cnot-a-host')).toBe('/%5Cnot-a-host')
  for (const offsite of [
    'https://evil.example',
    '//evil.example',
    '/\\evil.example',
    '/\\/evil.example',
    '/\t/evil.example',
    '/\n/evil.example',
    'javascript:alert(1)',
    'evil.example',
    '',
    undefined,
    ['/app'],
  ]) {
    expect(safeRedirectPath(offsite)).toBeUndefined()
  }
})
