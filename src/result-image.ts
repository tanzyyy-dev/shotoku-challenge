import { asset } from './audio'
import { titleFor } from './game'

export async function resultImage(streak: number): Promise<Blob> {
  const title = titleFor(streak)
  const [art] = await Promise.all([
    new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image()
      img.onload = () => resolve(img)
      img.onerror = reject
      img.src = asset('art/court.webp')
    }),
    document.fonts.load('700 60px "Court Serif"', '聖徳太子ゲーム問連続正解' + title),
  ])
  const canvas = document.createElement('canvas')
  canvas.width = 1200
  canvas.height = 1200
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#211a15'
  ctx.fillRect(0, 0, 1200, 1200)
  ctx.drawImage(art, art.width * .22, 0, art.width * .78, art.height * .94, 0, 0, 1200, 965)
  const shade = ctx.createLinearGradient(0, 100, 0, 955)
  shade.addColorStop(0, '#211a151a')
  shade.addColorStop(.44, '#211a1599')
  shade.addColorStop(1, '#211a15')
  ctx.fillStyle = shade
  ctx.fillRect(0, 0, 1200, 965)
  ctx.lineWidth = 2
  ctx.strokeStyle = '#a78a57'
  ctx.strokeRect(48, 48, 1104, 1104)
  ctx.strokeStyle = '#a78a5760'
  ctx.strokeRect(57, 57, 1086, 1086)
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  const text = (value: string, size: number, x: number, y: number, color = '#f4e5c8') => {
    ctx.font = `700 ${size}px "Court Serif", serif`
    ctx.fillStyle = color
    ctx.fillText(value, x, y, 960)
  }
  text('聖徳太子ゲーム', 56, 600, 155)
  text(String(streak), 236, 600, 493)
  text('問連続正解', 58, 600, 665, '#ddb783')
  ctx.strokeStyle = '#a78a57'
  ctx.strokeRect(136, 769, 928, 182)
  ctx.strokeStyle = '#a78a5780'
  ctx.strokeRect(145, 778, 910, 164)
  text(title, 74, 600, 860)
  return new Promise((resolve, reject) => {
    canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('PNG encode failed')), 'image/png')
  })
}
