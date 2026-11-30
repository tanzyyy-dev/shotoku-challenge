import { createHash } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { defineConfig } from 'vite'
import audioApprovals from './src/audio-approvals.json' with { type: 'json' }

const reviewAudio = 'virtual:review-audio'
const audioDir = new URL('./public/audio/', import.meta.url)

export default defineConfig({
  base: './',
  plugins: [{
    name: 'review-audio-versions',
    resolveId(id) {
      if (id === reviewAudio) return '\0' + id
    },
    load(id) {
      if (id !== '\0' + reviewAudio) return
      const versions = Object.fromEntries(readdirSync(audioDir)
        .filter(name => /^words-\d+-\d+\.mp3$/.test(name))
        .map(name => [
          name.slice(0, -4),
          createHash('sha256').update(readFileSync(new URL(name, audioDir))).digest('hex'),
        ]))
      const changed = Object.entries(audioApprovals).filter(([id, hash]) => versions[id] !== hash)
      if (changed.length) this.error(`Approved audio changed or is missing: ${changed.map(([id]) => id).join(', ')}`)
      return `export default ${JSON.stringify(versions)}`
    },
  }],
  build: {
    rollupOptions: {
      input: { game: resolve('index.html'), review: resolve('review.html') },
    },
  },
})
