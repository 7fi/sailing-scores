/**
 * Draws simple pennant-shaped PNGs for seed data only. Real burgees are uploaded images;
 * nothing here is stored except the resulting PNG bytes.
 */
import { crc32, deflateSync } from 'node:zlib'

type RGB = [number, number, number]
export type SeedPattern = 'hoist' | 'stripe' | 'split' | 'border' | 'disc'

const hex = (h: string): RGB => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)) as RGB

function chunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4)
  len.writeUInt32BE(data.length)
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data])
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(body))
  return Buffer.concat([len, body, crc])
}

/** Encode RGBA pixels as a PNG. */
function encodePng(width: number, height: number, rgba: Uint8Array): Buffer {
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0)
  ihdr.writeUInt32BE(height, 4)
  ihdr.set([8, 6, 0, 0, 0], 8) // 8-bit RGBA, no interlace
  const raw = Buffer.alloc((width * 4 + 1) * height)
  for (let y = 0; y < height; y++) {
    raw[y * (width * 4 + 1)] = 0 // filter: none
    raw.set(rgba.subarray(y * width * 4, (y + 1) * width * 4), y * (width * 4 + 1) + 1)
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

/** A 3:2 triangular burgee in two colors, anti-aliased by 4×4 supersampling. */
export function drawBurgee(primary: string, secondary: string, pattern: SeedPattern, width = 120): Buffer {
  const height = Math.round((width * 2) / 3)
  const [p, s, edge] = [hex(primary), hex(secondary), [90, 100, 115] as RGB]
  const px = new Uint8Array(width * height * 4)
  const N = 4
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let [r, g, b, a] = [0, 0, 0, 0]
      for (let sy = 0; sy < N; sy++) {
        for (let sx = 0; sx < N; sx++) {
          // Normalized coords: hoist at u=0, fly tip at u=1, v in [-1, 1] from center.
          const u = (x + (sx + 0.5) / N) / width
          const v = ((y + (sy + 0.5) / N) / height) * 2 - 1
          const half = 1 - u // triangle half-height at this u
          if (Math.abs(v) > half) continue
          const inset = half - Math.abs(v)
          let c: RGB = p
          if (inset < 0.035 || u < 0.012) c = edge
          else if (pattern === 'hoist' && u < 0.3) c = s
          else if (pattern === 'stripe' && Math.abs(v) < 0.28) c = s
          else if (pattern === 'split' && v > 0) c = s
          else if (pattern === 'border' && (inset < 0.16 || u < 0.08)) c = s
          else if (pattern === 'disc' && (u - 0.26) ** 2 * 2.25 + v ** 2 < 0.09) c = s
          r += c[0]
          g += c[1]
          b += c[2]
          a++
        }
      }
      const i = (y * width + x) * 4
      if (a) px.set([r / a, g / a, b / a, (a / (N * N)) * 255], i)
    }
  }
  return encodePng(width, height, px)
}
