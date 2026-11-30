import catalog from './catalog.json' with { type: 'json' }
import audioRejections from './audio-rejections.json' with { type: 'json' }

export const modes = ['words', 'people', 'music'] as const
export type Mode = typeof modes[number]
export const modeInfo = {
  words: { name: '単語', numeral: '一', label: 'ことば' },
  people: { name: '人物名', numeral: '二', label: 'ひとの名' },
  music: { name: '音楽', numeral: '三', label: '旋律' },
}

export type Entry = { id: string; label: string; variants: number }
export type Track = { entry: Entry; variant: number }
export type Question = { mode: Mode; tracks: Track[]; choices: Entry[]; fake: Entry }
export type Answer = { question: Question; choice: Entry }
export const total = 9
export const maxPlays = 2

export function shuffle<T>(values: readonly T[], random = Math.random): T[] {
  const result = [...values]
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[result[i], result[j]] = [result[j], result[i]]
  }
  return result
}

export function playableVariants(entry: Entry): number[] {
  return Array.from({ length: entry.variants }, (_, variant) => variant)
    .filter(variant => !Object.hasOwn(audioRejections.rejected, `${entry.id}-${variant}`))
}

function assignVariants(entries: readonly Entry[], random: () => number): number[] {
  const available = entries.map(entry => shuffle(playableVariants(entry), random))
  const assigned: number[] = []
  const used = new Set<number>()
  const assign = (index: number): boolean => {
    if (index === available.length) return true
    for (const variant of available[index]) {
      if (used.has(variant)) continue
      used.add(variant)
      assigned[index] = variant
      if (assign(index + 1)) return true
      used.delete(variant)
    }
    return false
  }

  if (assign(0)) return assigned
  return available.map(variants => variants[Math.floor(random() * variants.length)])
}

export function generateGame(random = Math.random): Question[] {
  return modes.flatMap(mode => {
    const pool = shuffle<Entry>(catalog[mode].filter(entry => playableVariants(entry).length > 0), random)
    if (pool.length < 15) throw new Error(`Not enough playable ${mode} entries for three questions`)
    return Array.from({ length: 3 }, (_, index) => {
      const [fake, ...heard] = pool.slice(index * 5, index * 5 + 5)
      const variants = assignVariants(heard, random)
      return {
        mode, fake,
        tracks: heard.map((entry, i) => ({ entry, variant: variants[i] })),
        choices: shuffle([...heard.slice(0, 3), fake], random),
      }
    })
  })
}

export class Game {
  readonly questions = generateGame()
  readonly answers: Answer[] = []
  plays = 0
  playing = false

  get question() { return this.questions[this.answers.length] }
  get canPlay() { return Boolean(this.question) && !this.playing && this.plays < maxPlays }
  get canAnswer() { return Boolean(this.question) && !this.playing && this.plays > 0 }

  begin() {
    if (!this.canPlay) return false
    this.playing = true
    return true
  }

  end(completed: boolean) {
    if (!this.playing) return
    this.playing = false
    if (completed) this.plays++
  }

  answer(id: string) {
    if (!this.canAnswer) return false
    const choice = this.question.choices.find(item => item.id === id)
    if (!choice) return false
    this.answers.push({ question: this.question, choice })
    this.plays = 0
    return true
  }
}

export function score(answers: readonly Answer[]) {
  const counts: Record<Mode, number> = { words: 0, people: 0, music: 0 }
  for (const { question, choice } of answers) {
    if (choice.id === question.fake.id) counts[question.mode]++
  }
  const points = counts.words + counts.people + counts.music
  const title = points === 9 ? '聖徳太子' : points === 8 ? '八方聴聞の才' :
    points >= 6 ? '聴聞の達人' : points >= 4 ? '宮廷の聞き手' : points >= 2 ? '修練の徒' : '聴聞の旅人'
  const best = modes.filter(mode => counts[mode] === Math.max(...Object.values(counts)))
  const trend = best.length === 3 ? '三つの試練で同じ成績でした。' :
    `${best.map(mode => modeInfo[mode].name).join('と')}の試練が最高得点でした。`
  const comment = points === 9 ? 'すべての試練を聞き通しました。' :
    points >= 6 ? '重なる音の中から、多くの手がかりを見つけました。' :
    '気になる問いを答え合わせで聞き直してみましょう。'
  return { counts, points, title, trend, comment, percent: Math.round(points / total * 100) }
}
