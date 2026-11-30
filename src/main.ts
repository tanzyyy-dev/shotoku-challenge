import './style.css'
import { AudioEngine, asset, fileFor } from './audio'
import { Game, maxReplays, musicFromQuestion, titleFor, titleTiers } from './game'
import catalog from './catalog.json'
import { resultImage } from './result-image'
import subtitles from './intro.json'

const app = document.querySelector<HTMLDivElement>('#app')!
const audio = new AudioEngine()
const seal = `<img class="seal" src="${asset('art/seal.svg')}" width="35" height="35" alt="">`
const arrow = '<span class="arrow" aria-hidden="true">→</span>'
const numerals = ['一', '二', '三', '四']
const narrationPausesMs = [1100, 1300]
let game: Game
let selected = ''
let judging = false
let screen: 'home' | 'opening' | 'title' | 'game' | 'result' = 'home'
let scene = 0
let volume = 80
let imageURL: string | undefined
let shareFile: File | undefined
let reviewButton: HTMLButtonElement | undefined
let musicRun: AbortController | undefined
let previousTune = ''

function musicDifficulty() {
  return screen === 'game' && Boolean(game.question) && game.streak + 1 >= musicFromQuestion
}

function stopBackgroundMusic() {
  musicRun?.abort()
  musicRun = undefined
  audio.stop('music')
}

function pickTune() {
  const choices = catalog.music.filter(entry => entry.id !== previousTune)
  const entry = choices[Math.floor(Math.random() * choices.length)]
  previousTune = entry.id
  return `${entry.id}-${Math.floor(Math.random() * entry.variants)}`
}

function startBackgroundMusic() {
  if (musicRun || document.hidden || !musicDifficulty()) return
  const run = new AbortController()
  musicRun = run
  void playBackgroundMusic(run)
}

async function playBackgroundMusic(run: AbortController) {
  const active = () => !run.signal.aborted && !document.hidden && musicDifficulty()
  let tune = pickTune()
  try {
    while (active()) {
      const next = pickTune()
      try {
        await audio.unlock()
        if (!active()) break
        if (await audio.play([tune], 'music', () => audio.preload([next]))) {
          tune = next
          continue
        }
      } catch { /* Retry with another tune if playback cannot start. */ }
      if (!active()) break
      tune = next
      await new Promise<void>(resolve => window.setTimeout(resolve, 800))
    }
  } finally {
    if (musicRun === run) musicRun = undefined
  }
}

document.addEventListener('visibilitychange', () => {
  if (screen !== 'game') return
  if (document.hidden) stopBackgroundMusic()
  else startBackgroundMusic()
})
window.addEventListener('pagehide', () => {
  if (screen === 'game') stopBackgroundMusic()
})
window.addEventListener('pageshow', startBackgroundMusic)

function escapeText(value: string) {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
}

function find<T extends HTMLElement = HTMLElement>(selector: string) {
  return app.querySelector<T>(selector)!
}

function focusMain() {
  window.scrollTo(0, 0)
  find('main').focus({ preventScroll: true })
}

function volumeControl() {
  return `<label class="volume" title="音量">
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true"><path d="M3 9h4l5-4v14l-5-4H3zM16 8a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14"/></svg>
    <span class="sr-only">音量</span><input type="range" min="0" max="100" value="${volume}" aria-valuetext="${volume}%">
  </label>`
}

function header(dark = false) {
  const title = screen === 'game' || screen === 'result' ? '聖徳太子ゲーム' : ''
  return `<header class="top ${dark ? 'top-dark' : ''}"><div class="brand">${seal}<span>${title}</span></div>${volumeControl()}</header>`
}

app.addEventListener('input', event => {
  const target = event.target as HTMLInputElement
  if (target.type !== 'range') return
  volume = Number(target.value)
  target.setAttribute('aria-valuetext', `${volume}%`)
  audio.setVolume(volume / 100)
})

function landing(ready: boolean, message = '') {
  screen = ready ? 'title' : 'home'
  app.innerHTML = `<div class="cover ${ready ? 'title-ready' : ''}">
    ${header(true)}
    <main class="cover-copy" tabindex="-1">
      <p class="chapter-tag"><span></span> 飛鳥の聴き分け遊び</p>
      <h1><span>聖徳太子</span><small>ゲーム</small></h1>
      <p class="cover-description">三つの単語を同時に聴き、<br>鳴らなかった一つを四択から選ぶ。</p>
      <div class="cover-actions">
        <button class="primary" id="launch">${ready ? '試練を始める' : '音を出してはじめる'} ${arrow}</button>
        ${ready ? '' : '<button class="quiet" id="skip">オープニングを飛ばす</button>'}
      </div>
      ${message ? `<p class="cover-note" role="status">${message}</p>` : ''}
      <p class="cover-meta">聴き直しは1ゲームで${maxReplays}回まで <span></span> 不正解で終了</p>
    </main>
  </div>`
  if (ready) focusMain()
  find('#launch').addEventListener('click', () => ready ? startGame() : void opening())
  app.querySelector('#skip')?.addEventListener('click', () => finishOpening())
}

function finishOpening(message = '') {
  scene++
  audio.stop()
  landing(true, message)
}

async function opening() {
  const current = ++scene
  screen = 'opening'
  app.innerHTML = `<div class="cover prologue">
    ${header(true)}
    <main class="opening-main" tabindex="-1">
      <div class="opening-ring" aria-hidden="true"></div>
      <p class="chapter-tag"><span></span> 序</p>
      <p id="subtitle" aria-live="polite">${subtitles[0]}</p>
      <button class="quiet" id="skip">オープニングを飛ばす ${arrow}</button>
    </main>
  </div>`
  focusMain()
  find('#skip').addEventListener('click', () => finishOpening())
  try {
    await audio.unlock()
    if (current !== scene) return
    audio.preload(subtitles.map((_, index) => `intro-${index}`))
    void audio.play(['opening'], 'music', undefined, true).catch(() => {})
    for (const [index, subtitle] of subtitles.entries()) {
      if (current !== scene) return
      if (document.hidden) break
      find('#subtitle').textContent = subtitle
      find('.cover').dataset.act = String(index)
      const completed = await audio.play([`intro-${index}`], 'opening')
      if (!completed) break
      const pause = narrationPausesMs[index]
      if (pause) await new Promise<void>(resolve => window.setTimeout(resolve, pause))
    }
  } catch {
    if (current === scene) finishOpening('語りを再生できませんでした。試練から始められます。')
    return
  }
  if (current === scene) finishOpening()
}

function startGame() {
  const oldURL = imageURL
  imageURL = undefined
  shareFile = undefined
  if (oldURL) setTimeout(() => URL.revokeObjectURL(oldURL), 1000)
  scene++
  stopBackgroundMusic()
  audio.stop()
  reviewButton = undefined
  previousTune = ''
  game = new Game()
  void audio.unlock().then(() => {
    preload()
    audio.preload(['answer-correct', 'answer-wrong'])
  }).catch(() => {})
  renderQuestion()
}

function preload() {
  const question = game.question
  if (question) audio.preload(question.tracks.map(fileFor))
}

function ripples(trackCount: number) {
  return `<div class="ripples" aria-hidden="true">${numerals.slice(0, trackCount).map((n, i) =>
    `<div class="ripple ripple-${i}"><i></i><i></i><i></i><b></b><span>${n}</span></div>`).join('')}</div>`
}

function renderQuestion() {
  screen = 'game'
  selected = ''
  judging = false
  const question = game.question!
  const checkpoint = question.checkpoint
  app.innerHTML = `<div class="play-shell"><div class="play-chrome">${header()}<p class="journey">${game.streak} 問連続正解</p></div>
    <main class="play-layout" tabindex="-1">
      <section class="listening${checkpoint ? ' checkpoint' : ''}" aria-labelledby="mode">
        <div class="stage-image" aria-hidden="true"></div>
        <div class="stage-head"><h1 id="mode">${checkpoint ? '関所' : 'ことば'}</h1>${musicDifficulty() ? '<p>伴奏あり</p>' : ''}</div>
        ${ripples(question.tracks.length)}
        <div class="stage-cue" id="stage-cue" aria-hidden="true" hidden></div>
        <div class="listen-actions">
          <button class="listen" id="play" type="button"><span class="triangle" aria-hidden="true"></span><span id="play-label">${checkpoint ? '四つ' : '三つ'}の単語を聴く</span></button>
          <p class="remaining" id="remaining">聴き直し あと${game.replaysRemaining}回</p>
        </div>
      </section>
      <section class="sheet" aria-labelledby="question">
        <div class="sheet-inner">
          <div class="question-count"><span>第 ${game.streak + 1} 問</span></div>
          <h2 id="question">${checkpoint ? '鳴った単語は？' : '鳴らなかった単語は？'}</h2>
          <div class="choices" role="group" aria-label="選択肢">
            ${question.choices.map(({label, id}, i) => `<button class="choice" type="button" data-choice="${id}" aria-pressed="false" disabled><span aria-hidden="true">${numerals[i]}</span><strong>${escapeText(label)}</strong><i aria-hidden="true"></i></button>`).join('')}
          </div>
          <p class="status" id="question-status" role="status">${checkpoint ? '四択のうち、鳴るのは一つだけ。' : '音を聴き終えると選べます。'}</p>
          <button class="primary confirm" type="button" id="confirm" disabled>回答を確定 ${arrow}</button>
        </div>
      </section>
    </main></div>`
  focusMain()
  find('#play').addEventListener('click', () => void playQuestion())
  for (const choice of app.querySelectorAll<HTMLButtonElement>('[data-choice]')) {
    choice.addEventListener('click', () => choose(choice.dataset.choice!))
  }
  find('#confirm').addEventListener('click', advance)
  preload()
  startBackgroundMusic()
}

function choose(id: string) {
  if (judging || !game.canAnswer) return
  selected = id
  for (const choice of app.querySelectorAll<HTMLButtonElement>('[data-choice]')) {
    choice.setAttribute('aria-pressed', String(choice.dataset.choice === id))
  }
  find<HTMLButtonElement>('#confirm').disabled = false
}

function updateQuestion(status: string, sounding = false, count?: number) {
  const stage = find('.listening')
  stage.classList.toggle('sounding', sounding)
  stage.classList.toggle('counting', count !== undefined)
  const cue = find('#stage-cue')
  cue.hidden = count === undefined
  if (count !== undefined) {
    cue.innerHTML = `<div class="count-mark"><span>${count}</span></div>`
  } else {
    cue.replaceChildren()
  }
  const playButton = find<HTMLButtonElement>('#play')
  playButton.disabled = !game.canPlay
  find('#play-label').textContent = count !== undefined ? 'まもなく再生' : sounding ? '再生中' : game.playing ? '読み込み中…' :
    !game.hasListened ? `${game.question?.checkpoint ? '四つ' : '三つ'}の単語を聴く` :
    game.replaysRemaining ? 'もう一度聴く' : '聴き直し終了'
  find('#remaining').textContent = `聴き直し あと${game.replaysRemaining}回`
  find<HTMLButtonElement>('#confirm').disabled = !game.canAnswer || !selected
  for (const button of app.querySelectorAll<HTMLButtonElement>('[data-choice]')) button.disabled = !game.canAnswer
  find('#question-status').textContent = status
}

function countdown(signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    let count = 3
    let timer: number
    const cancel = () => {
      clearTimeout(timer)
      reject(signal.reason)
    }
    const tick = () => {
      if (!count) {
        signal.removeEventListener('abort', cancel)
        resolve()
        return
      }
      updateQuestion(`${count}秒後に再生します。`, false, count)
      count--
      timer = window.setTimeout(tick, 1000)
    }
    signal.addEventListener('abort', cancel, { once: true })
    tick()
  })
}

async function playQuestion() {
  if (judging || !game.begin()) return
  const current = scene
  const activeGame = game
  const question = activeGame.question!
  const files = question.tracks.map(fileFor)
  const controller = new AbortController()
  const interruptPage = () => controller.abort()
  const interrupt = () => {
    if (document.hidden) interruptPage()
  }
  document.addEventListener('visibilitychange', interrupt)
  window.addEventListener('pagehide', interruptPage)

  updateQuestion('音を準備しています。')
  audio.stop('effects')
  let status = '音が止まりました。もう一度お試しください。'
  try {
    interrupt()
    await audio.unlock()
    startBackgroundMusic()
    await audio.prepare(files)
    controller.signal.throwIfAborted()
    await countdown(controller.signal)
    controller.signal.throwIfAborted()
    const completed = await audio.play(files, 'question', () => {
      updateQuestion(`${question.checkpoint ? '四つ' : '三つ'}の単語が同時に鳴っています。`, true)
    })
    activeGame.end(completed)
    if (completed) status = question.checkpoint
      ? '四択から、鳴った単語を一つ選んでください。'
      : '鳴らなかった単語を一つ選んでください。'
  } catch {
    activeGame.end(false)
    if (!controller.signal.aborted) status = '音を再生できませんでした。もう一度お試しください。'
  } finally {
    document.removeEventListener('visibilitychange', interrupt)
    window.removeEventListener('pagehide', interruptPage)
  }
  if (current === scene) {
    updateQuestion(status)
    if (document.activeElement === document.body) {
      const firstChoice = find<HTMLButtonElement>('[data-choice]')
      if (game.canAnswer) firstChoice.focus({ preventScroll: true })
      else find('#play').focus({ preventScroll: true })
    }
  }
}

async function advance() {
  const question = game.question
  if (judging || !question || !game.answer(selected)) return
  judging = true
  const current = scene
  const correct = selected === question.correct.id
  const verdict = correct ? '正解' : '不正解'
  const mark = correct
    ? '<path pathLength="1" d="M69 21C52 8 26 15 17 36c-9 21 3 44 24 48 22 5 46-11 46-34 0-14-6-25-14-30"/>'
    : '<path pathLength="1" d="M24 22q18 16 53 57"/><path pathLength="1" d="M78 21Q53 45 22 77"/>'
  if (!correct) stopBackgroundMusic()
  for (const button of app.querySelectorAll<HTMLButtonElement>('.choice, #play, #confirm')) {
    button.disabled = true
    if (button.dataset.choice === question.correct.id) button.dataset.verdict = 'correct'
    else if (button.dataset.choice === selected) button.dataset.verdict = 'wrong'
  }
  find('.listening').classList.add('judging')
  const cue = find('#stage-cue')
  cue.hidden = false
  cue.innerHTML = `<div class="answer-mark ${correct ? 'is-correct' : 'is-wrong'}"><svg viewBox="0 0 100 100">${mark}</svg><span>${verdict}</span></div>`
  find('#question-status').textContent = correct ? '正解！' : `不正解。正解は「${question.correct.label}」です。`
  void audio.play([correct ? 'answer-correct' : 'answer-wrong'], 'effects').catch(() => {})
  await new Promise<void>(resolve => window.setTimeout(resolve, correct ? 1050 : 1450))
  if (scene !== current) return
  if (!game.question) return renderResult()
  renderQuestion()
}

document.addEventListener('keydown', event => {
  if (screen !== 'game' || judging || event.altKey || event.ctrlKey || event.metaKey || event.repeat ||
      (event.target as HTMLElement).matches('input, textarea, select')) return
  const index = ['1', '2', '3', '4'].indexOf(event.key)
  if (index < 0 || !game.canAnswer) return
  event.preventDefault()
  const button = app.querySelectorAll<HTMLButtonElement>('[data-choice]')[index]
  button.click()
  button.focus()
})

function listenButton(label: string, files: string[], extra = '') {
  return `<button class="review-play ${extra}" type="button" data-audio="${files.join(',')}" aria-pressed="false"><span class="triangle" aria-hidden="true"></span><span>${escapeText(label)}</span></button>`
}

function renderResult() {
  screen = 'result'
  const current = ++scene
  const streak = game.streak
  const title = titleFor(streak)
  app.innerHTML = `<div class="result-shell">${header()}
    <main tabindex="-1">
      <section class="result-top" aria-labelledby="result-title">
        <div class="result-art" aria-hidden="true"></div>
        <div class="result-copy">
          <p class="chapter-tag"><span></span> 試練の結果</p>
          <h1 id="result-title">${title}</h1>
          <p class="score" aria-label="${streak}問連続正解"><strong>${streak}</strong><span>問連続正解</span></p>
          <div class="result-actions"><button class="primary" id="retry">もう一度挑む ${arrow}</button><a class="outline" id="download" download="shotoku-challenge.png" aria-disabled="true" tabindex="-1">結果画像を保存</a><button class="outline" id="share" hidden>画像を共有</button></div>
          <p class="status" id="image-status" role="status">結果画像を準備しています。</p>
        </div>
      </section>
      <section class="title-guide" aria-labelledby="title-guide-heading">
        <div class="review-head"><h2 id="title-guide-heading">称号一覧</h2><p>連続正解数で決まります。</p></div>
        <ul class="title-list">
          ${titleTiers.map((tier, index) => {
            const next = titleTiers[index + 1]
            const condition = next ? `${tier.minimum}〜${next.minimum - 1}問` : `${tier.minimum}問以上`
            return `<li ${tier.title === title ? 'aria-current="true"' : ''}>
              <span class="title-condition">${condition}</span><strong>${tier.title}</strong>
              ${tier.title === title ? '<span class="title-earned">今回獲得</span>' : ''}
            </li>`
          }).join('')}
        </ul>
      </section>
      <section class="review" aria-labelledby="review-heading">
        <div class="review-head"><h2 id="review-heading">答え合わせ</h2><p>再生を押すと、何度でも聴き直せます。</p></div>
        <p id="review-status" class="sr-only" role="status"></p>
        ${game.answers.map(({ question, choice }, index) => {
          const correct = choice.id === question.correct.id
          return `<details name="answers">
            <summary><span class="review-number">${String(index+1).padStart(2, '0')}</span><strong>${escapeText(question.correct.label)}</strong><span class="verdict ${correct ? 'correct' : ''}">${correct ? '○ 正解' : '× 不正解'}</span></summary>
            <div class="review-content">
              <dl><div><dt>あなたの回答</dt><dd>${escapeText(choice.label)}</dd></div><div><dt>${question.checkpoint ? '鳴った単語（関所）' : '鳴らなかった単語'}</dt><dd>${escapeText(question.correct.label)}</dd></div></dl>
              ${listenButton(`${question.checkpoint ? '四つ' : '三つ'}の単語を同時に聴く`, question.tracks.map(fileFor), 'mix')}
              <ul class="individuals">${question.tracks.map((track) => `<li>${listenButton(track.entry.label, [fileFor(track)])}</li>`).join('')}</ul>
            </div></details>`
        }).join('')}
      </section>
    </main></div>`
  focusMain()
  find('#retry').addEventListener('click', startGame)
  for (const detail of app.querySelectorAll('details')) {
    detail.addEventListener('toggle', () => {
      if (!detail.open && reviewButton && detail.contains(reviewButton)) stopReview()
    })
  }
  for (const button of app.querySelectorAll<HTMLButtonElement>('[data-audio]')) {
    button.addEventListener('click', () => void playReview(button))
  }
  void prepareImage(current, streak)
}

async function prepareImage(current: number, streak: number) {
  try {
    const blob = await resultImage(streak)
    if (scene !== current) return
    imageURL = URL.createObjectURL(blob)
    const link = find<HTMLAnchorElement>('#download')
    link.href = imageURL
    link.removeAttribute('aria-disabled')
    link.removeAttribute('tabindex')
    find('#image-status').textContent = ''
    shareFile = new File([blob], 'shotoku-challenge.png', { type: 'image/png' })
    if (navigator.canShare?.({ files: [shareFile] })) {
      const share = find<HTMLButtonElement>('#share')
      share.hidden = false
      share.addEventListener('click', () => {
        if (shareFile) void navigator.share({ files: [shareFile], title: '聖徳太子ゲーム' }).catch(error => {
          if (error.name !== 'AbortError') find('#image-status').textContent = '共有できませんでした。結果画像は保存できます。'
        })
      })
    }
  } catch {
    if (scene === current) find('#image-status').textContent = '結果画像を作成できませんでした。'
  }
}

function stopReview() {
  audio.stop('question')
  reviewButton?.setAttribute('aria-pressed', 'false')
  reviewButton = undefined
}

async function playReview(button: HTMLButtonElement) {
  const wasPlaying = reviewButton === button
  stopReview()
  if (wasPlaying) return
  reviewButton = button
  button.setAttribute('aria-pressed', 'true')
  find('#review-status').textContent = '音を準備しています。'
  try {
    await audio.unlock()
    if (reviewButton !== button) return
    await audio.play(button.dataset.audio!.split(','), 'question', () => {
      find('#review-status').textContent = '再生中です。'
    })
    if (reviewButton === button) find('#review-status').textContent = '再生が終わりました。'
  } catch {
    if (reviewButton === button) find('#review-status').textContent = '再生できませんでした。もう一度お試しください。'
  } finally {
    if (reviewButton === button) stopReview()
  }
}

landing(false)
