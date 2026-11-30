import { createHash } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { defineConfig } from 'vite'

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
      return `export default ${JSON.stringify(versions)}`
    },
  }],
  build: {
    rollupOptions: {
      input: { game: resolve('index.html'), review: resolve('review.html') },
    },
  },
})
