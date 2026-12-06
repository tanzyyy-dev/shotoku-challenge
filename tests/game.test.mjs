import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import catalog from '../src/catalog.json' with { type: 'json' }
import audioRejections from '../src/audio-rejections.json' with { type: 'json' }
import { Game, generateQuestion, maxReplays, playableVariants } from '../src/game.ts'
import { renderChoiceLabel } from '../src/choice-label.ts'

test('20,000 draws preserve distinct approved voices and exactly one correct choice under both rules', () => {
  const positions = [0, 0, 0, 0]
  let state = 0x654321
  const random = () => ((state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 2 ** 32)
  let previous
  for (let draw = 0; draw < 20_000; draw++) {
    const question = generateQuestion(random, previous, draw + 1)
    const { checkpoint, correct, tracks, choices } = question
    assert.equal(checkpoint, (draw + 1) % 10 === 0)
    assert.equal(tracks.length, checkpoint ? 4 : 3)
    assert.equal(new Set(tracks.map(track => track.entry.id)).size, tracks.length)
    assert.equal(new Set(tracks.map(track => track.variant)).size, tracks.length)
    for (const { entry, variant } of tracks) {
      assert.ok(playableVariants(entry).includes(variant))
      assert.ok(!Object.hasOwn(audioRejections.rejected, `${entry.id}-${variant}`))
    }
    assert.equal(choices.length, 4)
    assert.equal(new Set(choices.map(choice => choice.id)).size, 4)
    assert.ok(choices.every(choice => choice.id.startsWith('words-') && playableVariants(choice).length > 0))
    assert.deepEqual(choices.filter(choice => tracks.some(track => track.entry.id === choice.id) === checkpoint), [correct])
    assert.ok(choices.every(choice => !previous?.choices.some(entry => entry.id === choice.id)))
    positions[choices.indexOf(correct)]++
    previous = question
  }
  assert.ok(positions.every(value => Math.abs(value / 20_000 - .25) < .015))
})

test('five replays per game across questions, continued streak, and immediate loss', () => {
  const game = new Game()
  assert.equal(game.streak, 0)
  assert.equal(game.answer(game.question.correct.id), false)
  assert.equal(game.begin(), true)
  assert.equal(game.begin(), false)
  assert.equal(game.canAnswer, false)
  game.end(false)
  assert.equal(game.hasListened, false)
  assert.equal(game.replaysRemaining, maxReplays)
  assert.equal(maxReplays, 5)

  for (let i = 0; i < 101; i++) {
    assert.equal(game.begin(), true)
    game.end(true)
    assert.equal(game.replaysRemaining, i === 0 ? 5 : i === 1 ? 3 : 0)
    assert.equal(game.answer('invalid'), false)
    if (i < 2) {
      assert.equal(game.begin(), true)
      game.end(false)
      assert.equal(game.replaysRemaining, i === 0 ? 5 : 3)
      for (let replay = 0; replay < (i === 0 ? 2 : 3); replay++) {
        assert.equal(game.begin(), true)
        game.end(true)
      }
      assert.equal(game.replaysRemaining, i === 0 ? 3 : 0)
    }
    assert.equal(game.canPlay, i === 0)
    const question = game.question
    assert.equal(question.checkpoint, (i + 1) % 10 === 0)
    assert.equal(game.answer(question.correct.id), true)
    assert.equal(game.streak, i + 1)
    assert.equal(game.hasListened, false)
    assert.notEqual(game.question, question)
  }
  assert.equal(game.begin(), true)
  game.end(true)
  const incorrect = game.question.tracks[0].entry.id
  assert.equal(game.answer(incorrect), true)
  assert.equal(game.question, undefined)
  assert.equal(game.streak, 101)
  assert.equal(game.answers.length, 102)
  assert.equal(game.begin(), false)
  assert.equal(game.answer(incorrect), false)
  const retry = new Game()
  assert.equal(retry.streak, 0)
  assert.equal(retry.replaysRemaining, 5)
  assert.equal(retry.canAnswer, false)
})

test('word catalog has unique choices, existing files, and enough playable voices', () => {
  const words = catalog.words
  assert.ok(words.length >= 95)
  assert.equal(new Set(words.map(entry => entry.label)).size, words.length)
  assert.equal(new Set(words.map(entry => entry.reading)).size, words.length)
  assert.ok(words.filter(entry => playableVariants(entry).length >= 3).length >= 7)
  for (const entry of words) {
    assert.equal(entry.variants, 6)
    for (let i = 0; i < entry.variants; i++) {
      assert.ok(existsSync(new URL(`../public/audio/${entry.id}-${i}.mp3`, import.meta.url)), `${entry.id}-${i}`)
    }
  }
})

test('choice labels use existing readings for all kanji and keep kana unannotated', () => {
  assert.equal(renderChoiceLabel('学校', 'がっこう'), '<ruby>学校<rt>がっこう</rt></ruby>')
  assert.equal(renderChoiceLabel('消しゴム', 'けしごむ'), '<ruby>消<rt>け</rt></ruby>しゴム')
  assert.equal(renderChoiceLabel('お箸', 'おはし'), 'お<ruby>箸<rt>はし</rt></ruby>')
  assert.equal(renderChoiceLabel('バス', 'ばす'), 'バス')
  assert.equal(renderChoiceLabel('うさぎ', 'うさぎ'), 'うさぎ')
  assert.equal(renderChoiceLabel('<&>', '<&>'), '&lt;&amp;&gt;')
  assert.equal(renderChoiceLabel('学校', '<script>'), '学校')
  for (const { label, reading } of catalog.words) {
    const html = renderChoiceLabel(label, reading)
    if (/\p{Script=Han}/u.test(label)) {
      assert.match(html, /<ruby>\p{Script=Han}+<rt>[\p{Script=Hiragana}ー]+<\/rt><\/ruby>/u, label)
      assert.equal(html.replace(/<rt>.*?<\/rt>|<\/?ruby>/g, ''), label)
    } else {
      assert.equal(html, label)
    }
  }
})
