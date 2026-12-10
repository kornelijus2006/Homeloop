import { L, locale } from './i18n'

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

export function hhmm(iso: string | number): string {
  return new Date(iso).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' })
}

export function dayLabel(iso: string, now: number): string {
  const d = new Date(iso)
  const today = new Date(now)
  const diff = Math.round(
    (new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime() -
      new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime()) /
      86_400_000,
  )
  if (diff === 0) return L('Šiandien', 'Today')
  if (diff === 1) return L('Rytoj', 'Tomorrow')
  if (diff === -1) return L('Vakar', 'Yesterday')
  return d.toLocaleDateString(locale(), { weekday: 'long', month: 'long', day: 'numeric' })
}

/** "po 1 val. 5 min." / "prieš 3 min." (in English "in 1 h 5 min" / "3 min ago") */
export function relative(target: number, now: number): string {
  const min = Math.round((target - now) / 60_000)
  const abs = Math.abs(min)
  const h = Math.floor(abs / 60)
  const m = abs % 60
  const txt = L(h ? `${h} val.${m ? ` ${m} min.` : ''}` : `${m} min.`, h ? `${h} h${m ? ` ${m} min` : ''}` : `${m} min`)
  if (abs < 1) return L('dabar', 'now')
  return min > 0 ? L(`po ${txt}`, `in ${txt}`) : L(`prieš ${txt}`, `${txt} ago`)
}

export function km(n: number): string {
  return n < 10 ? n.toFixed(1).replace('.', L(',', '.')) + ' km' : Math.round(n) + ' km'
}
