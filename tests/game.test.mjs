import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import catalog from '../src/catalog.json' with { type: 'json' }
import { Game, generateGame, modes, score } from '../src/game.ts'

test('20,000 draws preserve the heard, hidden and fake items and distribute the fake across all positions', () => {
  const positions = [0, 0, 0, 0]
  let state = 0x654321
  const random = () => ((state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 2 ** 32)
  for (let play = 0; play < 20_000; play++) {
    const questions = generateGame(random)
    assert.deepEqual(questions.map(question => question.mode), modes.flatMap(mode => [mode, mode, mode]))
    const used = new Set()
    for (const { fake, tracks, choices } of questions) {
      assert.equal(new Set(tracks.map(track => track.entry.id)).size, 4)
      assert.equal(new Set(tracks.map(track => track.variant)).size, 4)
      assert.ok(tracks.every(({entry, variant}) => variant >= 0 && variant < entry.variants))
      assert.equal(new Set(choices.map(choice => choice.id)).size, 4)
      const ids = tracks.map(track => track.entry.id)
      assert.ok(!ids.includes(fake.id))
      assert.deepEqual(choices.filter(choice => !ids.includes(choice.id)), [fake])
      const position = choices.findIndex(choice => choice.id === fake.id)
      positions[position]++
      for (const id of [...ids, fake.id]) {
        assert.ok(!used.has(id))
        used.add(id)
      }
    }
  }
  assert.ok(positions.every(value => Math.abs(value / 180_000 - .25) < .005))
})

test('playback and confirmation transitions, retries and all possible scores', () => {
  for (let points = 0; points <= 9; points++) {
    const game = new Game()
    assert.equal(game.answer(game.question.fake.id), false)
    assert.equal(game.begin(), true)
    assert.equal(game.begin(), false)
    assert.equal(game.answer(game.question.fake.id), false)
    game.end(false)
    assert.equal(game.plays, 0)
    assert.equal(game.begin(), true)
    game.end(true)
    assert.equal(game.begin(), true)
    assert.equal(game.canAnswer, false)
    game.end(true)
    assert.equal(game.begin(), false)
    assert.equal(game.answer('invalid'), false)
    for (let i = 0; i < 9; i++) {
      const question = game.question
      const choice = i < points ? question.fake : question.choices.find(item => item.id !== question.fake.id)
      assert.equal(game.answer(choice.id), true)
      assert.equal(game.answers[i].choice.id, choice.id)
      assert.equal(game.plays, 0)
      assert.equal(game.answer(question.fake.id), false)
      if (i < 8) {
        game.begin()
        game.end(true)
      }
    }
    const result = score(game.answers)
    assert.equal(result.points, points)
    assert.equal(result.percent, Math.round(points/9*100))
    assert.deepEqual(Object.values(result.counts), [0, 3, 6].map(start => Math.min(3, Math.max(0, points-start))))
  }
  const retry = new Game()
  assert.equal(retry.answers.length, 0)
  assert.equal(retry.plays, 0)
  assert.equal(retry.canAnswer, false)
})

test('all content has the expected files, unique labels and sufficient variants', () => {
  for (const mode of modes) {
    const group = catalog[mode]
    assert.ok(group.length >= (mode === 'music' ? 30 : 95))
    assert.equal(new Set(group.map(entry => entry.label)).size, group.length)
    if (mode !== 'music') assert.equal(new Set(group.map(entry => entry.reading)).size, group.length)
    for (const entry of group) {
      assert.equal(entry.variants, mode === 'music' ? 4 : 6)
      for (let i = 0; i < entry.variants; i++) {
        assert.ok(existsSync(new URL(`../public/audio/${entry.id}-${i}.mp3`, import.meta.url)), `${entry.id}-${i}`)
      }
    }
  }
})
