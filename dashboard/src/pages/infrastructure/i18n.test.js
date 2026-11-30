import { describe, it, expect, afterEach } from 'vitest';
import { __ } from './i18n';

afterEach(() => { delete globalThis.window; });

describe('__', () => {
  it('returns the text when no table is loaded', () => expect(__('Update now')).toBe('Update now'));
  it('fills {0} and {1} from the arguments', () => expect(__('{0} of {1}', [3, 'five'])).toBe('3 of five'));
  it('leaves a missing argument empty', () => expect(__('a {1} b', ['x'])).toBe('a  b'));
  it('uses the translation table when the page has one', () => {
    globalThis.window = { __messages: { 'Update now': 'Aktualisieren' } };
    expect(__('Update now')).toBe('Aktualisieren');
  });
});
