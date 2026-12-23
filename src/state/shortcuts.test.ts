import { describe, expect, it } from 'vitest'
import { matchShortcut, shortcutGroups, takesTyping, type KeyPress } from './shortcuts'

const press = (key: string, mods: Partial<KeyPress> = {}): KeyPress => ({
  key,
  code: /^[a-z]$/i.test(key) ? `Key${key.toUpperCase()}` : '',
  ctrlKey: false,
  metaKey: false,
  altKey: false,
  shiftKey: false,
  ...mods,
})

describe('matchShortcut', () => {
  it('knows the tools, also with Caps Lock', () => {
    expect(matchShortcut(press('b'))).toBe('brush')
    expect(matchShortcut(press('W'))).toBe('wand')
    expect(matchShortcut(press('x'))).toBeNull()
  })

  it('works on a keyboard set to a non-Latin script', () => {
    expect(matchShortcut(press('ন', { code: 'KeyB' }))).toBe('brush')
    expect(matchShortcut(press('я', { code: 'KeyZ', ctrlKey: true }))).toBe('undo')
  })

  it('leaves browser shortcuts alone', () => {
    for (const key of ['b', 'e', 'h', 'g', 'w', 'i', '-', '=', '+', '[', ']', '?', 'Backspace', 'Escape']) {
      expect(matchShortcut(press(key, { ctrlKey: true }))).toBeNull()
      expect(matchShortcut(press(key, { metaKey: true }))).toBeNull()
    }
    expect(matchShortcut(press('z', { ctrlKey: true, altKey: true }))).toBeNull()
    expect(matchShortcut(press('e', { altKey: true }))).toBeNull()
  })

  it('undoes and redoes with Ctrl or Cmd', () => {
    for (const mod of [{ ctrlKey: true }, { metaKey: true }]) {
      expect(matchShortcut(press('z', mod))).toBe('undo')
      expect(matchShortcut(press('Z', { ...mod, shiftKey: true }))).toBe('redo')
      expect(matchShortcut(press('y', mod))).toBe('redo')
    }
    expect(matchShortcut(press('z'))).toBeNull()
  })

  it('accepts brackets typed with AltGr or Option', () => {
    expect(matchShortcut(press('[', { ctrlKey: true, altKey: true }))).toBe('smaller')
    expect(matchShortcut(press(']', { altKey: true }))).toBe('bigger')
  })
})

describe('takesTyping', () => {
  it('is true for text fields, lists and editable text', () => {
    for (const el of [
      { tagName: 'INPUT', type: 'text' }, { tagName: 'INPUT', type: 'number' }, { tagName: 'TEXTAREA' },
      { tagName: 'SELECT' }, { tagName: 'DIV', isContentEditable: true },
    ]) expect(takesTyping(el)).toBe(true)
  })

  it('is false for sliders and buttons, so undo works right after using one', () => {
    for (const el of [{ tagName: 'INPUT', type: 'range' }, { tagName: 'BUTTON', type: 'button' }, { tagName: 'BODY' }, null]) {
      expect(takesTyping(el)).toBe(false)
    }
  })
})

describe('shortcutGroups', () => {
  it('lists only single keys that do something', () => {
    const typed: Record<string, string> = { Del: 'Delete', '−': '-' }
    const notKeys = new Set(['Scroll', 'Space', 'Drag', 'Middle-drag', 'Dbl-click'])
    const keys = shortcutGroups('Ctrl').flatMap((g) => g.shortcuts).filter((s) => s.keys[0] !== 'Ctrl').flatMap((s) => s.keys)
    for (const key of keys.filter((k) => !notKeys.has(k))) {
      expect(matchShortcut(press(typed[key] ?? key)), key).not.toBeNull()
    }
  })
})
