import './style.css'
import { AudioEngine, asset, fileFor } from './audio'
import { Game, modes, maxPlays, modeInfo, score, total, type Track } from './game'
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
let screen: 'home' | 'opening' | 'title' | 'game' | 'result' = 'home'
let scene = 0
let volume = 80
let imageURL: string | undefined
let shareFile: File | undefined
let reviewButton: HTMLButtonElement | undefined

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
      <p class="cover-description">四つの音を聴き、<br>鳴らなかった一つを見破る。</p>
      <div class="cover-actions">
        <button class="primary" id="launch">${ready ? '試練を始める' : '音を出してはじめる'} ${arrow}</button>
        ${ready ? '' : '<button class="quiet" id="skip">オープニングを飛ばす</button>'}
      </div>
      ${message ? `<p class="cover-note" role="status">${message}</p>` : ''}
      <p class="cover-meta">単語・人物名・音楽 <span></span> 全9問</p>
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
  audio.stop()
  reviewButton = undefined
  game = new Game()
  void audio.unlock().then(() => preload(0)).catch(() => {})
  renderQuestion()
}

function preload(index: number) {
  const question = game.questions[index]
  if (question) audio.preload(question.tracks.map(fileFor))
}

function ripples() {
  return `<div class="ripples" aria-hidden="true">${numerals.map((n, i) =>
    `<div class="ripple ripple-${i}"><i></i><i></i><i></i><b></b><span>${n}</span></div>`).join('')}</div>`
}

function journey() {
  return `<nav class="journey" aria-label="出題の進行">${modes.map((mode, chapter) => {
    const current = game.question.mode === mode
    const marks = Array.from({length: 3}, (_, i) => {
      const index = chapter * 3 + i
      return `<i class="${index < game.answers.length ? 'done' : index === game.answers.length ? 'current' : ''}"></i>`
    }).join('')
    return `<div class="journey-part ${current ? 'current' : ''}" ${current ? 'aria-current="step"' : ''}><span>${modeInfo[mode].name}</span><div aria-hidden="true">${marks}</div></div>`
  }).join('')}</nav>`
}

function renderQuestion(transition = false) {
  screen = 'game'
  selected = ''
  const question = game.question
  const info = modeInfo[question.mode]
  app.innerHTML = `<div class="play-shell"><div class="play-chrome">${header()}${journey()}</div>
    <main class="play-layout ${transition ? 'chapter-change' : ''}" data-mode="${question.mode}" tabindex="-1">
      <section class="listening" aria-labelledby="mode">
        <div class="stage-image" aria-hidden="true"></div>
        <div class="stage-head"><p>第${info.numeral}の試練</p><h1 id="mode">${info.label}</h1></div>
        ${ripples()}
        <div class="listen-actions">
          <button class="listen" id="play" type="button"><span class="triangle" aria-hidden="true"></span><span id="play-label">四つの音を聴く</span></button>
          <p class="remaining" id="remaining">あと2回</p>
        </div>
      </section>
      <section class="sheet" aria-labelledby="question">
        <div class="sheet-inner">
          <div class="question-count"><span>第 ${game.answers.length+1} 問</span><span>/ ${total}</span></div>
          <h2 id="question">鳴らなかった音は？</h2>
          <div class="choices" role="group" aria-label="選択肢">
            ${question.choices.map(({label, id}, i) => `<button class="choice" type="button" data-choice="${id}" aria-pressed="false" disabled><span aria-hidden="true">${numerals[i]}</span><strong>${escapeText(label)}</strong><i aria-hidden="true"></i></button>`).join('')}
          </div>
          <p class="status" id="question-status" role="status">音を聴き終えると選べます。</p>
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
  preload(game.answers.length)
}

function choose(id: string) {
  if (!game.canAnswer) return
  selected = id
  for (const choice of app.querySelectorAll<HTMLButtonElement>('[data-choice]')) {
    choice.setAttribute('aria-pressed', String(choice.dataset.choice === id))
  }
  find<HTMLButtonElement>('#confirm').disabled = false
}

function updateQuestion(status: string, sounding = false) {
  find('.listening').classList.toggle('sounding', sounding)
  find<HTMLButtonElement>('#play').disabled = !game.canPlay
  find('#play-label').textContent = sounding ? '再生中' : game.playing ? '読み込み中…' :
    game.plays === maxPlays ? '再生終了' : game.plays ? 'もう一度聴く' : '四つの音を聴く'
  find('#remaining').textContent = `あと${maxPlays - game.plays}回`
  find<HTMLButtonElement>('#confirm').disabled = !game.canAnswer || !selected
  for (const button of app.querySelectorAll<HTMLButtonElement>('[data-choice]')) button.disabled = !game.canAnswer
  find('#question-status').textContent = status
}

async function playQuestion() {
  if (!game.begin()) return
  const current = scene
  const question = game.question
  updateQuestion('音を準備しています。')
  audio.stop('effects')
  audio.stop('music')
  let status = '音が止まりました。もう一度お試しください。'
  try {
    await audio.unlock()
    const completed = await audio.play(question.tracks.map(fileFor), 'question', () => {
      updateQuestion('四つの音が同時に鳴っています。', true)
      preload(game.answers.length + 1)
    })
    game.end(completed)
    if (completed) status = '鳴らなかった項目を一つ選んでください。'
  } catch {
    game.end(false)
    status = '音を再生できませんでした。もう一度お試しください。'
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

function advance() {
  const mode = game.question.mode
  if (!game.answer(selected)) return
  audio.stop()
  if (!game.question) return renderResult()
  const transition = game.question.mode !== mode
  renderQuestion(transition)
  if (transition) void audio.play(['turn'], 'effects').catch(() => {})
}

document.addEventListener('keydown', event => {
  if (screen !== 'game' || event.altKey || event.ctrlKey || event.metaKey || event.repeat ||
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
  const result = score(game.answers)
  app.innerHTML = `<div class="result-shell">${header()}
    <main tabindex="-1">
      <section class="result-top" aria-labelledby="result-title">
        <div class="result-art" aria-hidden="true"></div>
        <div class="result-copy">
          <p class="chapter-tag"><span></span> 試練の結果</p>
          <h1 id="result-title">${result.title}</h1>
          <p class="score" aria-label="${total}問中${result.points}問正解"><strong>${result.points}</strong><span>/ ${total} 問正解</span></p>
          <p class="percent">正答率 ${result.percent}%</p>
          <dl class="mode-scores">${modes.map(mode => `<div><dt>${modeInfo[mode].name}</dt><dd><b>${result.counts[mode]}</b> / 3</dd></div>`).join('')}</dl>
          <p class="result-note">${result.trend}<br>${result.comment}</p>
          <div class="result-actions"><button class="primary" id="retry">もう一度挑む ${arrow}</button><a class="outline" id="download" download="shotoku-challenge.png" aria-disabled="true" tabindex="-1">結果画像を保存</a><button class="outline" id="share" hidden>画像を共有</button></div>
          <p class="status" id="image-status" role="status">結果画像を準備しています。</p>
        </div>
      </section>
      <section class="review" aria-labelledby="review-heading">
        <div class="review-head"><h2 id="review-heading">答え合わせ</h2><p>再生を押すと、何度でも聴き直せます。</p></div>
        <p id="review-status" class="sr-only" role="status"></p>
        ${game.answers.map(({ question, choice }, index) => {
          const correct = choice.id === question.fake.id
          return `<details name="answers">
            <summary><span class="review-number">${String(index+1).padStart(2, '0')}</span><span>${modeInfo[question.mode].name}</span><strong>${escapeText(question.fake.label)}</strong><span class="verdict ${correct ? 'correct' : ''}">${correct ? '○ 正解' : '× 不正解'}</span></summary>
            <div class="review-content">
              <dl><div><dt>あなたの回答</dt><dd>${escapeText(choice.label)}</dd></div><div><dt>鳴らなかった音</dt><dd>${escapeText(question.fake.label)}</dd></div></dl>
              ${listenButton('四つの音を同時に聴く', question.tracks.map(fileFor), 'mix')}
              <ul class="individuals">${question.tracks.map((track: Track) => `<li>${listenButton(track.entry.label, [fileFor(track)])}</li>`).join('')}</ul>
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
  void prepareImage(current, result)
}

async function prepareImage(current: number, result: ReturnType<typeof score>) {
  try {
    const blob = await resultImage(result)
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
