export type KnownPerson = { name: string; first: string; aliases: string[]; related: boolean; id: string }
export type PersonMatch = { from: number; to: number; name: string }

const word = /[\p{L}\p{M}\p{N}_'’-]/u

// Keep matching separate from the input event. Only the shell's known
// people participate, and a tie leaves the original text alone.
export function detectPeople(text: string, people: KnownPerson[], earlier: ReadonlySet<string> = new Set()) {
  const candidates = new Map<string, KnownPerson[]>()
  for (const person of people) {
    for (const token of new Set([person.name, person.first, ...person.aliases])) {
      if (!token) continue
      const rows = candidates.get(token) ?? []
      rows.push(person)
      candidates.set(token, rows)
    }
  }
  const tokens = [...candidates.keys()].sort((a, b) => b.length - a.length)
  const matches: PersonMatch[] = []
  for (let i = 0; i < text.length; i++) {
    if (!/\p{Lu}/u.test(text[i]) || (i && (word.test(text[i-1]) || '%#@!'.includes(text[i-1])))) continue
    const token = tokens.find(t => text.startsWith(t, i) && !word.test(text[i + t.length] ?? ''))
    if (!token) continue
    let choices = candidates.get(token)!
    for (const prefer of [(p: KnownPerson) => p.name === token, (p: KnownPerson) => earlier.has(p.name), (p: KnownPerson) => p.related]) {
      const preferred = choices.filter(prefer)
      if (preferred.length) choices = preferred
      if (choices.length === 1) break
    }
    if (choices.length === 1) matches.push({ from: i, to: i + token.length, name: choices[0].name })
    i += token.length - 1
  }
  return matches
}
