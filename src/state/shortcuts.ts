/** Keyboard shortcuts of the editor: which keys do what, and when to leave keys alone. */

export type ShortcutId =
  | 'undo' | 'redo' | 'brush' | 'eraser' | 'heal' | 'blur' | 'wand' | 'picker'
  | 'delete' | 'exit' | 'smaller' | 'bigger' | 'help'

export interface KeyPress {
  key: string
  code: string
  ctrlKey: boolean
  metaKey: boolean
  altKey: boolean
  shiftKey: boolean
}

const LETTERS: Record<string, ShortcutId> = {
  b: 'brush', e: 'eraser', h: 'heal', g: 'blur', w: 'wand', i: 'picker',
}

const OTHER_KEYS: Record<string, ShortcutId> = {
  Escape: 'exit', Delete: 'delete', Backspace: 'delete',
  '[': 'smaller', '-': 'smaller', ']': 'bigger', '+': 'bigger', '=': 'bigger', '?': 'help',
}

/** The letter typed, also with Caps Lock or on a keyboard without Latin letters */
function letterOf({ key, code }: KeyPress): string | null {
  if (/^[a-z]$/i.test(key)) return key.toLowerCase()
  if (key.length === 1 && key.charCodeAt(0) > 0x24f && /^Key[A-Z]$/.test(code)) return code[3].toLowerCase()
  return null
}

/** The shortcut for a key press, or null if it belongs to the browser or the page */
export function matchShortcut(press: KeyPress): ShortcutId | null {
  // AltGr reports as Ctrl+Alt on Windows and types the brackets on some keyboards
  const altGr = press.ctrlKey && press.altKey && press.key.length === 1
  if (altGr) return OTHER_KEYS[press.key] ?? null
  const letter = letterOf(press)
  if (press.ctrlKey || press.metaKey) {
    if (press.altKey) return null
    if (letter === 'z') return press.shiftKey ? 'redo' : 'undo'
    return letter === 'y' && !press.shiftKey ? 'redo' : null
  }
  if (letter) return press.altKey ? null : LETTERS[letter] ?? null
  // Option is how some Mac keyboards type brackets
  return OTHER_KEYS[press.key] ?? null
}

const BUTTON_LIKE_INPUTS = new Set(['range', 'checkbox', 'radio', 'color', 'button', 'submit', 'reset', 'file'])

interface FocusTarget {
  tagName: string
  type?: string
  isContentEditable?: boolean
}

/** True when keys go into this element. Sliders, checkboxes and buttons don't take letters. */
export function takesTyping(el: FocusTarget | null | undefined): boolean {
  if (!el) return false
  if (el.isContentEditable) return true
  const tag = el.tagName.toLowerCase()
  if (tag === 'input') return !BUTTON_LIKE_INPUTS.has(el.type ?? 'text')
  return tag === 'textarea' || tag === 'select'
}

export interface ShortcutEntry {
  keys: string[]
  description: string
}

export interface ShortcutGroup {
  title: string
  shortcuts: ShortcutEntry[]
}

/** What the shortcuts overlay lists. `mod` is Ctrl or the Mac's Command key. */
export function shortcutGroups(mod: string): ShortcutGroup[] {
  return [
    {
      title: 'General',
      shortcuts: [
        { keys: [mod, 'Z'], description: 'Undo' },
        { keys: [mod, 'Shift', 'Z'], description: 'Redo' },
        { keys: [mod, 'Y'], description: 'Redo' },
        { keys: [mod, 'V'], description: 'Open a copied image' },
        { keys: ['?'], description: 'Show or hide this list' },
      ],
    },
    {
      title: 'Drawing & Selection',
      shortcuts: [
        { keys: ['B'], description: 'Brush tool' },
        { keys: ['E'], description: 'Eraser for drawings' },
        { keys: ['H'], description: 'Heal tool' },
        { keys: ['G'], description: 'Blur brush tool' },
        { keys: ['W'], description: 'Magic wand tool' },
        { keys: ['I'], description: 'Color picker tool' },
        { keys: ['Del'], description: 'Delete selected area' },
        { keys: ['Escape'], description: 'Exit tool / Clear selection' },
        { keys: ['[', '−'], description: 'Smaller brush or tool' },
        { keys: [']', '+'], description: 'Bigger brush or tool' },
      ],
    },
    {
      title: 'View',
      shortcuts: [
        { keys: ['Scroll'], description: 'Zoom towards the pointer' },
        { keys: ['Space', 'Drag'], description: 'Move the photo when zoomed in' },
        { keys: ['Middle-drag'], description: 'Move the photo when zoomed in' },
        { keys: ['Dbl-click'], description: 'Fit photo to screen' },
      ],
    },
  ]
}
