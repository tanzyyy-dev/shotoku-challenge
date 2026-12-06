import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'

const play = (page: Page) => page.locator('#play')
const options = (page: Page) => page.locator('.choice')
const confirm = (page: Page) => page.getByRole('button', { name: '回答を確定' })
const start = (page: Page) => page.getByRole('button', { name: '試練を始める' }).click()

async function startWithoutIntro(page: Page) {
  await page.goto('./')
  await page.getByRole('button', { name: 'オープニングを飛ばす' }).click()
  await start(page)
}

test('narrated opening reaches the title and can also be skipped while playing', async ({ page }) => {
  await page.goto('./')
  expect(await page.evaluate(() => [localStorage.length, sessionStorage.length])).toEqual([0, 0])
  await page.getByRole('button', { name: '音を出してはじめる' }).click()
  await expect(page.locator('#subtitle')).toHaveText('今からおよそ千四百年前。')
  await expect(page.locator('#subtitle')).toContainText('十人の話')
  await expect(page.locator('#subtitle')).toContainText('いくつの音')
  await expect(page.getByRole('button', { name: '試練を始める' })).toBeVisible()
  await page.reload()
  await page.getByRole('button', { name: '音を出してはじめる' }).click()
  await page.getByRole('button', { name: 'オープニングを飛ばす' }).click()
  await start(page)
  await expect(page.getByRole('heading', { name: 'ことば' })).toBeVisible()
})

test('countdown, three synchronized words, streak ends on a miss, review, PNG and retry', async ({ page }, info) => {
  const errors: string[] = []
  const foreign: string[] = []
  const requested: string[] = []
  page.on('request', request => {
    const match = request.url().match(/(words-\d+)-\d+\.mp3$/)
    if (match) requested.push(match[1])
  })
  page.on('pageerror', error => errors.push(error.message))
  page.on('request', request => { if (!request.url().startsWith('http://127.0.0.1:4173/')) foreign.push(request.url()) })
  await page.addInitScript(() => {
    const original = AudioBufferSourceNode.prototype.start
    const times: number[] = []
    Object.defineProperty(window, 'audioStarts', { value: times })
    AudioBufferSourceNode.prototype.start = function(when?: number, offset?: number, duration?: number) {
      times.push(when ?? 0)
      return original.call(this, when, offset, duration)
    }
  })
  const chosen: string[] = []
  await startWithoutIntro(page)
  for (let i = 0; i < 2; i++) {
    await expect(page.locator('.question-count')).toContainText(`第 ${i+1} 問`)
    await expect(page.locator('.journey')).toHaveText(`${i} 問連続正解`)
    await expect(options(page)).toHaveCount(4)
    await expect(options(page).first()).toBeDisabled()
    await expect(confirm(page)).toBeDisabled()
    const timeCount = await page.evaluate(() => Reflect.get(window, 'audioStarts').length as number)
    await play(page).click()
    await expect(play(page)).toBeDisabled()
    await expect(confirm(page)).toBeDisabled()
    await expect(page.locator('#stage-cue')).toHaveText('3')
    await expect(page.locator('#stage-cue')).toHaveText('2')
    await expect(page.locator('#stage-cue')).toHaveText('1')
    expect(await page.evaluate(() => Reflect.get(window, 'audioStarts').length)).toBe(timeCount)
    await expect(options(page).first()).toBeEnabled()
    const times = await page.evaluate(() => Reflect.get(window, 'audioStarts') as number[])
    expect(times.length - timeCount).toBe(3)
    expect(new Set(times.slice(-3)).size).toBe(1)
    if (i === 0) {
      await page.keyboard.press('2')
      await expect(options(page).nth(1)).toHaveAttribute('aria-pressed', 'true')
    }
    await expect(page.locator('#remaining')).toHaveText(`聴き直し あと${i === 0 ? 5 : 3}回`)
    for (let replay = 0; replay < (i === 0 ? 2 : 3); replay++) {
      await play(page).click()
      await expect(confirm(page)).toBeDisabled()
      await expect(page.locator('#stage-cue')).toHaveText('3')
      await expect(options(page).first()).toBeEnabled()
    }
    await expect(page.locator('#remaining')).toHaveText(`聴き直し あと${i === 0 ? 3 : 0}回`)
    if (i === 1) {
      await expect(play(page)).toHaveText('聴き直し終了')
      await expect(play(page)).toBeDisabled()
    }
    const ids = await options(page).evaluateAll(buttons => buttons.map(button => (button as HTMLElement).dataset.choice!))
    const answer = ids.findIndex(id => requested.includes(id) === (i === 1))
    expect(answer).toBeGreaterThanOrEqual(0)
    await options(page).nth(answer).click()
    chosen.push(await options(page).nth(answer).locator('strong').evaluate(node => {
      const copy = node.cloneNode(true) as HTMLElement
      copy.querySelectorAll('rt').forEach(rt => rt.remove())
      return copy.textContent!
    }))
    await confirm(page).click()
  }
  await expect(page.getByRole('heading', { name: '答え合わせ' })).toBeVisible()
  const review = page.locator('details')
  await expect(review).toHaveCount(2)
  await expect(page.locator('.score')).toHaveAttribute('aria-label', '1問連続正解')
  for (const [i, choice] of chosen.entries()) {
    const detail = review.nth(i)
    await detail.locator('summary').click()
    await expect(detail.locator('dd').first()).toHaveText(choice)
    await expect(detail.locator('.individuals button')).toHaveCount(3)
    if (i === 0) {
      const mix = detail.locator('.mix')
      await mix.click()
      await expect(mix).toHaveAttribute('aria-pressed', 'true')
      await expect(page.locator('#review-status')).toHaveText('再生中です。')
      const individual = detail.locator('.individuals button').first()
      await individual.click()
      await expect(individual).toHaveAttribute('aria-pressed', 'true')
      await expect(mix).toHaveAttribute('aria-pressed', 'false')
      await expect(individual).toHaveAttribute('aria-pressed', 'false')
    }
    await detail.locator('summary').click()
  }
  const link = page.getByRole('link', { name: '結果画像を保存' })
  await expect(link).toHaveAttribute('href', /^blob:/)
  const [download] = await Promise.all([page.waitForEvent('download'), link.click()])
  const pngPath = info.outputPath('result.png')
  await download.saveAs(pngPath)
  const buffer = await readFile(pngPath)
  expect(buffer.subarray(0, 8)).toEqual(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
  expect(buffer.readUInt32BE(16)).toBe(1200)
  expect(buffer.readUInt32BE(20)).toBe(1200)
  await page.getByRole('button', { name: 'もう一度挑む' }).click()
  await expect(page.locator('.question-count')).toContainText('第 1 問')
  await expect(page.locator('#remaining')).toHaveText('聴き直し あと5回')
  await expect(options(page).first()).toBeDisabled()
  expect(await page.evaluate(() => [localStorage.length, sessionStorage.length, document.cookie])).toEqual([0, 0, ''])
  expect(errors).toEqual([])
  expect(foreign).toEqual([])
})

test('failed or interrupted playback preserves the replay budget', async ({ page }) => {
  let fail = true
  await page.route('**/audio/words-*.mp3', route => fail ? route.fulfill({ status: 503 }) : route.continue())
  await startWithoutIntro(page)
  await play(page).click()
  await expect(page.locator('#question-status')).toContainText('再生できませんでした')
  await expect(page.locator('#remaining')).toHaveText('聴き直し あと5回')
  await expect(options(page).first()).toBeDisabled()
  fail = false
  await play(page).click()
  await expect(options(page).first()).toBeEnabled()
  await expect(page.locator('#remaining')).toHaveText('聴き直し あと5回')

  // Dispatch a visibility change as soon as the running mix reaches the listening stage.
  await page.evaluate(() => {
    const stage = document.querySelector('.listening')!
    const observer = new MutationObserver(() => {
      if (!stage.classList.contains('sounding')) return
      observer.disconnect()
      Object.defineProperty(document, 'hidden', { value: true, configurable: true })
      document.dispatchEvent(new Event('visibilitychange'))
      Reflect.deleteProperty(document, 'hidden')
    })
    observer.observe(stage, { attributeFilter: ['class'] })
  })
  await play(page).click()
  await expect(page.locator('#question-status')).toContainText('音が止まりました')
  await expect(page.locator('#remaining')).toHaveText('聴き直し あと5回')
  await expect(options(page).first()).toBeEnabled()
})

test('responsive stage and action targets stay usable across the specified viewports', async ({ page, browserName }, info) => {
  test.skip(browserName !== 'chromium' || info.project.name !== 'chrome', 'Viewport matrix runs once in desktop Chrome')
  for (const [width, height] of [[360,640],[390,844],[430,932],[768,1024],[1024,768],[1280,720],[1440,900],[1920,1080],[640,360],[844,390]]) {
    await page.setViewportSize({ width, height })
    await page.goto('./')
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await page.getByRole('button', { name: 'オープニングを飛ばす' }).click()
    await start(page)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    for (const choice of await options(page).all()) {
      const label = choice.locator('strong')
      const base = await label.evaluate(node => {
        const copy = node.cloneNode(true) as HTMLElement
        copy.querySelectorAll('rt').forEach(rt => rt.remove())
        return copy.textContent!
      })
      if (/\p{Script=Han}/u.test(base)) {
        await expect(label.locator('ruby rt')).toBeVisible()
        await expect(label.locator('ruby rt')).toHaveText(/^[\p{Script=Hiragana}ー]+$/u)
      } else {
        await expect(label.locator('ruby')).toHaveCount(0)
      }
    }
    for (const button of [play(page), options(page).first(), confirm(page)]) {
      expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44)
    }
    if (height >= 640) {
      expect((await confirm(page).boundingBox())!.y + 44).toBeLessThanOrEqual(height + 2)
    }
  }
})
