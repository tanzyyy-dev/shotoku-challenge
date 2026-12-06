export function escapeText(value: string) {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
}

function hiragana(value: string) {
  return value.replace(/[ァ-ヶ]/g, char => String.fromCharCode(char.charCodeAt(0) - 0x60))
}

export function renderChoiceLabel(label: string, reading: string) {
  // Current word entries contain at most one contiguous run of kanji.
  // Keep kana outside that run (e.g. 消しゴム and お箸) as ordinary text.
  const match = /^([^\p{Script=Han}]*)(\p{Script=Han}+)([^\p{Script=Han}]*)$/u.exec(label)
  if (!match) return escapeText(label)
  const [, before, kanji, after] = match
  const prefix = hiragana(before)
  const suffix = hiragana(after)
  const kana = hiragana(reading)
  if (!kana.startsWith(prefix) || !kana.endsWith(suffix) || kana.length <= prefix.length + suffix.length) {
    return escapeText(label)
  }
  const rubyReading = kana.slice(prefix.length, kana.length - suffix.length)
  if (!/^[\p{Script=Hiragana}ー]+$/u.test(rubyReading)) return escapeText(label)
  return `${escapeText(before)}<ruby>${escapeText(kanji)}<rt>${escapeText(rubyReading)}</rt></ruby>${escapeText(after)}`
}
