import type { Track } from './game'

type Channel = 'opening' | 'music' | 'question' | 'effects'
const levels: Record<Channel, number> = { opening: .72, music: .16, question: .87, effects: .27 }
const maxBuffers = 24
export const asset = (path: string) => import.meta.env.BASE_URL + path
export const fileFor = ({ entry, variant }: Track) => `${entry.id}-${variant}`

export class AudioEngine {
  private context?: AudioContext
  private master?: GainNode
  private buses = new Map<Channel, GainNode>()
  private buffers = new Map<string, Promise<AudioBuffer>>()
  private active = new Map<Channel, (ok: boolean) => void>()
  private revisions = new Map<Channel, number>()
  private volume = .8

  constructor() {
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.stop()
    })
    window.addEventListener('pagehide', () => this.stop())
  }

  private init() {
    if (this.context) return this.context
    const Constructor = window.AudioContext ??
      (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!Constructor) throw new Error('Web Audio unavailable')
    const context = new Constructor()
    const master = context.createGain()
    master.gain.value = this.volume
    master.connect(context.destination)
    for (const [name, level] of Object.entries(levels)) {
      const bus = context.createGain()
      bus.gain.value = level
      bus.connect(master)
      this.buses.set(name as Channel, bus)
    }
    context.addEventListener('statechange', () => {
      if (context.state !== 'running' && this.active.size) this.stop()
    })
    this.master = master
    this.context = context
    return context
  }

  async unlock() {
    const context = this.init()
    const running = () => context.state === 'running'
    if (running()) return
    let timer = 0
    try {
      await Promise.race([
        context.resume(),
        new Promise<never>((_, reject) => {
          timer = window.setTimeout(() => reject(new Error('Audio resume timeout')), 3000)
        }),
      ])
      if (!running()) throw new Error('Audio interrupted')
    } finally {
      clearTimeout(timer)
    }
  }

  setVolume(value: number) {
    this.volume = value
    if (this.master && this.context) this.master.gain.setTargetAtTime(value, this.context.currentTime, .025)
  }

  private load(name: string): Promise<AudioBuffer> {
    const existing = this.buffers.get(name)
    if (existing) {
      this.buffers.delete(name)
      this.buffers.set(name, existing)
      return existing
    }

    const context = this.init()
    const controller = new AbortController()
    const timeout = window.setTimeout(() => controller.abort(), 10000)
    const promise = fetch(asset(`audio/${name}.mp3`), { signal: controller.signal }).then(response => {
      if (!response.ok) throw new Error(`Audio HTTP ${response.status}`)
      return response.arrayBuffer()
    }).then(data => context.decodeAudioData(data)).catch(error => {
      if (this.buffers.get(name) === promise) this.buffers.delete(name)
      throw error
    }).finally(() => clearTimeout(timeout))
    this.buffers.set(name, promise)
    while (this.buffers.size > maxBuffers) {
      const oldest = this.buffers.keys().next()
      if (!oldest.done) this.buffers.delete(oldest.value)
    }
    return promise
  }

  preload(names: string[]) {
    if (this.context) for (const name of names) void this.load(name).catch(() => {})
  }

  async prepare(names: string[]) {
    await Promise.all(names.map(name => this.load(name)))
  }

  stop(channel?: Channel) {
    if (!channel) {
      for (const name of this.buses.keys()) this.stop(name)
      return
    }
    this.revisions.set(channel, (this.revisions.get(channel) ?? 0) + 1)
    this.active.get(channel)?.(false)
  }

  async play(names: string[], channel: Channel, started?: () => void, loop = false): Promise<boolean> {
    this.stop(channel)
    const version = this.revisions.get(channel)
    const context = this.init()
    const buffers = await Promise.all(names.map(name => this.load(name)))
    if (version !== this.revisions.get(channel) || document.hidden) return false
    if (context.state !== 'running') throw new Error('Audio interrupted')

    return new Promise<boolean>((resolve, reject) => {
      const nodes: AudioNode[] = []
      const sources: AudioBufferSourceNode[] = []
      let ended = 0
      let finished = false
      const finish = (ok: boolean) => {
        if (finished) return
        finished = true
        this.active.delete(channel)
        for (const source of sources) {
          source.onended = null
          if (!ok) try { source.stop() } catch { /* Already stopped. */ }
        }
        for (const node of nodes) node.disconnect()
        resolve(ok)
      }
      this.active.set(channel, finish)

      try {
        const time = context.currentTime + .055
        for (const [i, buffer] of buffers.entries()) {
          const source = context.createBufferSource()
          const gain = context.createGain()
          source.buffer = buffer
          source.loop = loop
          gain.gain.value = channel === 'question' ? (buffers.length === 1 ? .46 : .24) : .83
          source.connect(gain)
          sources.push(source)
          nodes.push(source, gain)
          if (buffers.length > 1 && typeof context.createStereoPanner === 'function') {
            const pan = context.createStereoPanner()
            pan.pan.value = [-.47, .4, -.2, .21][i]
            gain.connect(pan)
            pan.connect(this.buses.get(channel)!)
            nodes.push(pan)
          } else {
            gain.connect(this.buses.get(channel)!)
          }
          source.onended = () => { if (++ended === buffers.length) finish(true) }
          source.start(time)
        }
        started?.()
      } catch (error) {
        reject(error)
        finish(false)
      }
    })
  }
}
