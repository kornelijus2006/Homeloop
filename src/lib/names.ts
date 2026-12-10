// Lithuanian name endings. No other imports, so the server function can use it too.

/** Lithuanian accusative for first names: "paimti Gabiją", "paklausti Tėtį". Good enough for common endings. */
export function accusative(name: string): string {
  const rules: [RegExp, string][] = [
    [/ias$/, 'ią'],
    [/as$/, 'ą'],
    [/is$/, 'į'],
    [/ys$/, 'į'],
    [/us$/, 'ų'],
    [/ė$/, 'ę'],
    [/a$/, 'ą'],
  ]
  for (const [re, end] of rules) if (re.test(name)) return name.replace(re, end)
  return name
}

/** Lithuanian genitive: "klausiame Tėčio", "niekas nepaims Gabijos". */
export function genitive(name: string): string {
  const rules: [RegExp, string][] = [
    [/tis$/, 'čio'],
    [/dis$/, 'džio'],
    [/ias$/, 'io'],
    [/as$/, 'o'],
    [/is$/, 'io'],
    [/ys$/, 'io'],
    [/us$/, 'aus'],
    [/ė$/, 'ės'],
    [/a$/, 'os'],
  ]
  for (const [re, end] of rules) if (re.test(name)) return name.replace(re, end)
  return name
}
