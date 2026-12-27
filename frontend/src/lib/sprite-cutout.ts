/**
 * Removes solid near-white background from edge-connected pixels of chibi sprite JPGs
 * while keeping bright highlights inside the character outline intact.
 * Results are cached in memory as transparent PNG data URLs.
 */
const cutoutCache = new Map<string, string>()
const pendingCache = new Map<string, Promise<string>>()

export function getTransparentSpriteUrl(src: string): Promise<string> {
  const existing = cutoutCache.get(src)
  if (existing) return Promise.resolve(existing)

  const pending = pendingCache.get(src)
  if (pending) return pending

  const promise = new Promise<string>(resolve => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.referrerPolicy = 'no-referrer'
    img.onload = () => {
      try {
        const size = 320
        const canvas = document.createElement('canvas')
        canvas.width = size
        canvas.height = size
        const ctx = canvas.getContext('2d', { willReadFrequently: true })
        if (!ctx) {
          resolve(src)
          return
        }
        ctx.drawImage(img, 0, 0, size, size)
        const imageData = ctx.getImageData(0, 0, size, size)
        const data = imageData.data

        const visited = new Uint8Array(size * size)
        const queue = new Int32Array(size * size)
        let head = 0
        let tail = 0

        const isNearWhite = (idx: number) => {
          const r = data[idx] ?? 0
          const g = data[idx + 1] ?? 0
          const b = data[idx + 2] ?? 0
          return (
            r >= 228 &&
            g >= 228 &&
            b >= 228 &&
            Math.max(r, g, b) - Math.min(r, g, b) <= 20
          )
        }

        const enqueue = (x: number, y: number) => {
          const p = y * size + x
          if (visited[p]) return
          if (!isNearWhite(p * 4)) return
          visited[p] = 1
          queue[tail++] = p
        }

        for (let x = 0; x < size; x++) {
          enqueue(x, 0)
          enqueue(x, size - 1)
        }
        for (let y = 0; y < size; y++) {
          enqueue(0, y)
          enqueue(size - 1, y)
        }

        while (head < tail) {
          const p = queue[head++] ?? 0
          const px = p % size
          const py = (p - px) / size
          data[p * 4 + 3] = 0

          if (px > 0) enqueue(px - 1, py)
          if (px < size - 1) enqueue(px + 1, py)
          if (py > 0) enqueue(px, py - 1)
          if (py < size - 1) enqueue(px, py + 1)
        }

        // Feather 1px fringe adjacent to removed background for clean anti-aliased edges
        for (let y = 1; y < size - 1; y++) {
          for (let x = 1; x < size - 1; x++) {
            const p = y * size + x
            if (visited[p]) continue
            const idx = p * 4
            const r = data[idx] ?? 0
            const g = data[idx + 1] ?? 0
            const b = data[idx + 2] ?? 0
            const bright = (r + g + b) / 3
            if (bright > 212) {
              const touchesBg =
                visited[p - 1] || visited[p + 1] || visited[p - size] || visited[p + size]
              if (touchesBg) {
                data[idx + 3] = Math.max(0, Math.round(((255 - bright) / 43) * 255))
              }
            }
          }
        }

        ctx.putImageData(imageData, 0, 0)
        const url = canvas.toDataURL('image/png')
        cutoutCache.set(src, url)
        resolve(url)
      } catch {
        resolve(src)
      }
    }
    img.onerror = () => resolve(src)
    img.src = src
  })

  pendingCache.set(src, promise)
  return promise
}
