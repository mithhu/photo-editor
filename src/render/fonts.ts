/**
 * Not every device has every font: phones lack Impact and Comic Sans, for one.
 * Each font falls back to the ones that look most like it.
 */
const STACKS: Record<string, string> = {
  impact: "Impact, Haettenschweiler, 'Anton', 'Oswald', 'Bebas Neue', 'Avenir Next Condensed', 'HelveticaNeue-CondensedBlack', 'Roboto Condensed', 'Arial Narrow Bold', 'Arial Black', sans-serif",
  georgia: "Georgia, 'Noto Serif', 'DejaVu Serif', 'Times New Roman', serif",
  'courier new': "'Courier New', Courier, 'Liberation Mono', 'Cousine', monospace",
  'comic sans ms': "'Comic Sans MS', 'Comic Sans', 'Comic Neue', 'Chalkboard SE', 'Chalkboard', 'Marker Felt', cursive",
  helvetica: "Helvetica, 'Helvetica Neue', Arial, sans-serif",
}
const GENERIC = /^(serif|sans-serif|monospace|cursive|fantasy|system-ui)$/

/** The fonts to try for a text, best first. Always ends in a kind of font every browser has. */
export function fontStack(family: string | undefined): string {
  if (!family) return 'sans-serif'
  const names = family.split(',').map((name) => name.trim().replace(/^['"]|['"]$/g, ''))
  const stack = STACKS[names[0].toLowerCase()]
  if (stack) return stack
  const quoted = names.map((name) => (/[^\w-]/.test(name) ? `'${name}'` : name)).join(', ')
  return GENERIC.test(names[names.length - 1]) ? quoted : `${quoted}, sans-serif`
}
