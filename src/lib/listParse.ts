/**
 * Turns text from anywhere (a Viber or Messenger message, a note, a CSV file, a scanned paper list)
 * into separate shopping items: one per line or comma, without bullets, ticks, numbering,
 * chat timestamps or sender names.
 */

// "[13.12.2026 18:22] Mama: ..." (Viber copy), "13.12.26, 18:22 - Mama: ..." (WhatsApp), "Mama: ..." after a timestamp
const CHAT_PREFIX = /^\s*\[?\d{1,4}[./-]\d{1,2}[./-]\d{1,4},?\s+\d{1,2}:\d{2}(?::\d{2})?\]?\s*(?:-\s*)?(?:[^:\n]{1,30}:\s*)?/
// Bullets, ticks, checkboxes and list numbers at the start: "- ", "• ", "* ", "☐ ", "✔ ", "1. ", "2) "
const BULLET = /^\s*(?:[-–—•·*+>▪◦○●☐☑✓✔✅❌]|\[[ xX]?\]|\d{1,3}[.)])\s*/
const MAX_LEN = 60

export interface ParsedItem {
  name: string
  /** Already on the shopping list (case and spacing ignored). */
  duplicate: boolean
}

const key = (s: string) => s.toLocaleLowerCase('lt').replace(/\s+/g, ' ').trim()

function tidy(raw: string): string {
  let s = raw.replace(CHAT_PREFIX, '')
  // Strip stacked bullets ("- [ ] pienas")
  for (let i = 0; i < 3; i++) s = s.replace(BULLET, '')
  s = s.replace(/\s+/g, ' ').replace(/^[\s,.;:]+|[\s,.;:]+$/g, '')
  return s
}

/** Splits text into item names, in order, without empty lines and repeats. */
export function splitItems(text: string, opts: { split?: boolean } = {}): string[] {
  const split = opts.split ?? true
  const out: string[] = []
  const seen = new Set<string>()
  for (const line of text.split(/\r?\n/)) {
    const cleanLine = line.replace(CHAT_PREFIX, '')
    for (const part of split ? cleanLine.split(/[,;]|\s+\+\s+|\s+ir\s+(?=[^\d])/) : [cleanLine]) {
      const name = tidy(part)
      if (name.length < 2 || name.length > MAX_LEN) continue
      // Pure numbers, prices and times are not items
      if (/^[\d\s.,:€$%-]+$/.test(name)) continue
      const k = key(name)
      if (seen.has(k)) continue
      seen.add(k)
      out.push(name.charAt(0).toLocaleUpperCase('lt') + name.slice(1))
    }
  }
  return out
}

/** CSV: the first column of each row (skipping a header row named like "prekė"/"item"). */
export function csvItems(csv: string): string[] {
  const rows = csv.split(/\r?\n/).filter((r) => r.trim())
  const first = rows.map((r) => {
    const m = /^\s*"((?:[^"]|"")*)"|^([^,;\t]*)/.exec(r)
    return (m?.[1] ?? m?.[2] ?? '').replace(/""/g, '"').trim()
  })
  if (first.length && /^(prek|item|name|pavadinim|produkt)/i.test(first[0])) first.shift()
  // A CSV cell is one item, even with a comma inside
  return splitItems(first.join('\n'), { split: false })
}

/** Marks the items already on the list, so they start unticked in the review. */
export function markDuplicates(names: string[], onList: string[]): ParsedItem[] {
  const have = new Set(onList.map(key))
  return names.map((name) => ({ name, duplicate: have.has(key(name)) }))
}
