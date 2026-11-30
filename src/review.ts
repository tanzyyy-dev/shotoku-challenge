import './review.css'
import catalog from './catalog.json'
import versions from 'virtual:review-audio'
import { playableVariants } from './game'

type Decision = 'ok' | 'ng'
type RecordData = { sha256: string; decision: Decision; reason: string }
type Records = Record<string, RecordData>
type Clip = { id: string; word: string; reading: string; sha256: string }

const format = 'shotoku-word-audio-review/v1'
const storageKey = 'shotoku-word-audio-review'
const currentKey = storageKey + ':current'
const autoplayKey = storageKey + ':autoplay'
const clips: Clip[] = catalog.words.flatMap(word => playableVariants(word).map(variant => {
  const id = `${word.id}-${variant}`
  const sha256 = versions[id]
  if (!sha256) throw new Error(`Missing review audio: ${id}`)
  return { id, word: word.label, reading: word.reading, sha256 }
}))
const byId = new Map(clips.map(clip => [clip.id, clip]))

const get = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const audio = get<HTMLAudioElement>('audio')
const filter = get<HTMLSelectElement>('filter')
const search = get<HTMLInputElement>('search')
const jump = get<HTMLSelectElement>('jump')
const reason = get<HTMLInputElement>('reason')
const autoplay = get<HTMLInputElement>('autoplay')
const ok = get<HTMLButtonElement>('ok')
const ng = get<HTMLButtonElement>('ng')
const play = get<HTMLButtonElement>('play')
const previous = get<HTMLButtonElement>('previous')
const next = get<HTMLButtonElement>('next')
const reset = get<HTMLButtonElement>('reset')
const download = get<HTMLButtonElement>('download')
const importFile = get<HTMLInputElement>('import')
const saveStatus = get('save-status')

function readLocal(key: string) {
  try { return localStorage.getItem(key) } catch { return null }
}

function parseRecords(input: unknown) {
  const valid: Records = {}
  let skipped = 0
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('Invalid records')
  for (const [id, value] of Object.entries(input)) {
    const clip = byId.get(id)
    if (!clip || !value || typeof value !== 'object' || value.sha256 !== clip.sha256 ||
        !['ok', 'ng'].includes(value.decision) || typeof value.reason !== 'string') {
      skipped++
      continue
    }
    valid[id] = { sha256: clip.sha256, decision: value.decision, reason: value.reason.slice(0, 300) }
  }
  return { valid, skipped }
}

function loadRecords(): Records {
  try {
    return parseRecords(JSON.parse(readLocal(storageKey) ?? '{}')).valid
  } catch { return {} }
}

let records = loadRecords()
let queue: Clip[] = []
let current: Clip | undefined
let started = false
let completed = false
autoplay.checked = readLocal(autoplayKey) === '1'

function persist(key: string, value: string, message?: string) {
  try {
    localStorage.setItem(key, value)
    if (message) saveStatus.textContent = message
  } catch {
    saveStatus.textContent = 'このブラウザに保存できません。ページを閉じる前に判定ファイルを保存してください。'
  }
}

function normalize(text: string) {
  return text.normalize('NFKC').toLowerCase().replace(/[ァ-ヶ]/g, c => String.fromCharCode(c.charCodeAt(0) - 96)).trim()
}

function refreshQueue(preferred = current?.id, fallback = 0) {
  const query = normalize(search.value)
  queue = clips.filter(({ id, word, reading }) => {
    const decision = records[id]?.decision ?? 'pending'
    return (filter.value === 'all' || filter.value === decision) &&
      normalize(`${word} ${reading} ${id}.mp3`).includes(query)
  })
  const candidate = queue.find(clip => clip.id === preferred) ?? queue[Math.min(fallback, queue.length - 1)]
  jump.replaceChildren(...queue.map(({ id, word }) => new Option(
    `${word} · ${id} · ${records[id]?.decision.toUpperCase() ?? '未判定'}`, id,
  )))
  jump.disabled = !queue.length
  showClip(candidate)
  const decisions = Object.values(records)
  const passed = decisions.filter(record => record.decision === 'ok').length
  const progress = get<HTMLProgressElement>('progress')
  progress.max = clips.length
  progress.value = decisions.length
  get('counts').textContent = `全${clips.length}件　未判定 ${clips.length - decisions.length}　OK ${passed}　NG ${decisions.length - passed}`
  download.disabled = decisions.length === 0
}

function updateActions() {
  const reviewed = current ? Boolean(records[current.id]) : false
  ok.disabled = !completed && !reviewed
  ng.disabled = !started && !reviewed
  reset.disabled = !reviewed
}

function showClip(clip: Clip | undefined) {
  get('empty').hidden = Boolean(clip)
  get('clip').hidden = !clip
  if (clip?.id !== current?.id) {
    audio.pause()
    started = completed = false
    get('audio-status').textContent = ''
    current = clip
    if (clip) audio.src = `${import.meta.env.BASE_URL}audio/${clip.id}.mp3?v=${clip.sha256}`
    else audio.removeAttribute('src')
    audio.load()
  }
  if (!clip) return
  jump.value = clip.id
  const position = queue.indexOf(clip)
  previous.disabled = position === 0
  next.disabled = position === queue.length - 1
  get('position').textContent = `${position + 1} / ${queue.length}`
  get('word').textContent = clip.word === clip.reading ? clip.word : `${clip.word}（${clip.reading}）`
  const verdict = records[clip.id]?.decision.toUpperCase() ?? '未判定'
  get('filename').textContent = `${clip.id}.mp3　｜　${verdict}`
  reason.value = records[clip.id]?.reason ?? ''
  updateActions()
  persist(currentKey, clip.id)
}

function replay() {
  if (!current) return
  const clip = current
  audio.currentTime = 0
  get('audio-status').textContent = ''
  void audio.play().catch(error => {
    if (current === clip && error.name !== 'AbortError') {
      get('audio-status').textContent = '音声を再生できませんでした。再生を押してもう一度お試しください。'
    }
  })
}

function move(offset: number) {
  if (!current) return
  const candidate = queue[queue.indexOf(current) + offset]
  if (!candidate) return
  showClip(candidate)
  if (autoplay.checked) replay()
}

function decide(decision: Decision) {
  if (!current || (decision === 'ok' ? ok.disabled : ng.disabled)) return
  const clip = current
  const index = queue.indexOf(clip)
  const following = queue[index + 1]
  records[clip.id] = { sha256: clip.sha256, decision, reason: reason.value.trim() }
  persist(storageKey, JSON.stringify(records), `${clip.word}を${decision.toUpperCase()}で保存しました。`)
  refreshQueue(following?.id ?? clip.id, index === queue.length - 1 ? 0 : index)
  if (current && current !== clip) {
    play.focus({ preventScroll: true })
    if (autoplay.checked) replay()
  }
}

audio.addEventListener('playing', () => { started = true; updateActions() })
audio.addEventListener('ended', () => { completed = true; updateActions() })
audio.addEventListener('error', () => {
  if (current) get('audio-status').textContent = '音源を読み込めませんでした。'
})
play.addEventListener('click', replay)
previous.addEventListener('click', () => move(-1))
next.addEventListener('click', () => move(1))
ok.addEventListener('click', () => decide('ok'))
ng.addEventListener('click', () => decide('ng'))
reset.addEventListener('click', () => {
  if (!current) return
  delete records[current.id]
  persist(storageKey, JSON.stringify(records), '未判定に戻しました。')
  refreshQueue()
})
reason.addEventListener('change', () => {
  if (!current || !records[current.id]) return
  records[current.id].reason = reason.value.trim()
  persist(storageKey, JSON.stringify(records), 'メモを保存しました。')
})
filter.addEventListener('change', () => refreshQueue())
search.addEventListener('input', () => refreshQueue())
jump.addEventListener('change', () => {
  showClip(byId.get(jump.value))
  if (autoplay.checked) replay()
})
autoplay.addEventListener('change', () => persist(autoplayKey, autoplay.checked ? '1' : '0'))

download.addEventListener('click', () => {
  const report = {
    format,
    exportedAt: new Date().toISOString(),
    scope: 'active-word-clips',
    total: clips.length,
    records: Object.fromEntries(clips.filter(clip => records[clip.id]).map(clip => [
      clip.id, { file: clip.id + '.mp3', word: clip.word, reading: clip.reading, ...records[clip.id] },
    ])),
  }
  const url = URL.createObjectURL(new Blob([JSON.stringify(report, null, 2) + '\n'], { type: 'application/json' }))
  const link = document.createElement('a')
  link.href = url
  link.download = 'shotoku-audio-review.json'
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 30_000)
})

importFile.addEventListener('change', async () => {
  const file = importFile.files?.[0]
  importFile.value = ''
  if (!file) return
  try {
    const data = JSON.parse(await file.text())
    if (data?.format !== format) throw new Error('Invalid format')
    const { valid, skipped } = parseRecords(data.records)
    const fresh = Object.entries(valid).filter(([id]) => !Object.hasOwn(records, id))
    const duplicates = Object.keys(valid).length - fresh.length
    records = { ...records, ...Object.fromEntries(fresh) }
    persist(storageKey, JSON.stringify(records), `${fresh.length}件を読み込みました。保存済み ${duplicates}件、対象外・音源変更など ${skipped}件。`)
    refreshQueue()
  } catch {
    saveStatus.textContent = '判定ファイルを読み込めませんでした。このページから保存したJSONを選んでください。'
  }
})

document.addEventListener('keydown', event => {
  if (event.altKey || event.ctrlKey || event.metaKey || event.repeat ||
      !(event.target instanceof HTMLElement) ||
      event.target.closest('input, select, textarea, audio, [contenteditable]')) return
  if (event.code === 'Space' && !event.target.closest('button:not(#play), a')) {
    event.preventDefault()
    replay()
  } else if (event.key === '1' || event.key === '2') {
    event.preventDefault()
    decide(event.key === '1' ? 'ok' : 'ng')
  } else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
    event.preventDefault()
    move(event.key === 'ArrowLeft' ? -1 : 1)
  }
})

const saved = readLocal(currentKey)
if (saved && records[saved]) filter.value = 'all'
refreshQueue(saved ?? undefined)
