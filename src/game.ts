import catalog from './catalog.json' with { type: 'json' }
import audioRejections from './audio-rejections.json' with { type: 'json' }
import audioApprovals from './audio-approvals.json' with { type: 'json' }

export type Entry = { id: string; label: string; reading: string; variants: number }
export type Track = { entry: Entry; variant: number }
export type Question = { checkpoint: boolean; tracks: Track[]; choices: Entry[]; correct: Entry }
export type Answer = { question: Question; choice: Entry }
export const maxReplays = 5
export const musicFromQuestion = 50

export const titleTiers = [
  { minimum: 0, title: '凡人' },
  { minimum: 10, title: '聖徳太子の生まれ変わり' },
  { minimum: 30, title: '聖徳太子を超えし者' },
  { minimum: 50, title: '神の耳を持つ者' },
  { minimum: 100, title: '聴覚最強生物' },
] as const

export function titleFor(streak: number): string {
  return (titleTiers.findLast(tier => streak >= tier.minimum) ?? titleTiers[0]).title
}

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
    .filter(variant => {
      const id = `${entry.id}-${variant}`
      return Object.hasOwn(audioApprovals, id) && !Object.hasOwn(audioRejections.rejected, id)
    })
}

function selectTracks(pool: readonly Entry[], trackCount: number, random: () => number): Track[] {
  const assigned = new Map<number, Entry>()
  const assign = (entry: Entry, seen: Set<number>): boolean => {
    for (const variant of shuffle(playableVariants(entry), random)) {
      if (seen.has(variant)) continue
      seen.add(variant)
      const owner = assigned.get(variant)
      if (!owner || assign(owner, seen)) {
        assigned.set(variant, entry)
        return true
      }
    }
    return false
  }

  for (const entry of pool) {
    assign(entry, new Set())
    if (assigned.size === trackCount) break
  }
  if (assigned.size < trackCount) throw new Error(`Not enough distinct playable voices for ${trackCount} tracks`)
  return [...assigned].map(([variant, entry]) => ({ entry, variant }))
}

const words = catalog.words.filter(entry => playableVariants(entry).length > 0)

export function generateQuestion(random = Math.random, previous?: Question, number = 1): Question {
  const checkpoint = number % 10 === 0
  const recent = new Set(previous?.choices.map(entry => entry.id))
  const pool = shuffle(words.filter(entry => !recent.has(entry.id)), random)
  const tracks = selectTracks(pool, checkpoint ? 4 : 3, random)
  const heard = tracks.map(track => track.entry)
  const heardIds = new Set(heard.map(entry => entry.id))
  const unheard = shuffle(pool.filter(entry => !heardIds.has(entry.id)), random)
  const correct = checkpoint ? heard[Math.floor(random() * heard.length)] : unheard[0]
  const choices = checkpoint ? [correct, ...unheard.slice(0, 3)] : [...heard, correct]
  return { checkpoint, tracks, correct, choices: shuffle(choices, random) }
}

export class Game {
  question: Question | undefined = generateQuestion()
  readonly answers: Answer[] = []
  streak = 0
  replaysRemaining = maxReplays
  hasListened = false
  playing = false

  get canPlay() { return Boolean(this.question) && !this.playing && (!this.hasListened || this.replaysRemaining > 0) }
  get canAnswer() { return Boolean(this.question) && !this.playing && this.hasListened }

  begin() {
    if (!this.canPlay) return false
    this.playing = true
    return true
  }

  end(completed: boolean) {
    if (!this.playing) return
    this.playing = false
    if (!completed) return
    if (this.hasListened) this.replaysRemaining--
    this.hasListened = true
  }

  answer(id: string) {
    const question = this.question
    if (!question || !this.canAnswer) return false
    const choice = question.choices.find(item => item.id === id)
    if (!choice) return false
    this.answers.push({ question, choice })
    this.hasListened = false
    if (choice.id === question.correct.id) {
      this.streak++
      this.question = generateQuestion(Math.random, question, this.streak + 1)
    } else {
      this.question = undefined
    }
    return true
  }
}
