/**
 * Ports of Pillow 13 image operations used by the v4 background reference
 * (cover-art/v4-gen/background.py), so the TypeScript background matches the
 * approved Python samples pixel for pixel (apart from the grain noise).
 *
 * - GaussianBlur(radius): 3 passes of an extended box blur with fractional radius
 *   (src/libImaging/BoxBlur.c, _gaussian_blur_radius).
 * - resize(..., BICUBIC): separable Keys cubic (a = -0.5) with 22-bit fixed-point
 *   coefficients (src/libImaging/Resample.c).
 */

type Buf = { data: Uint8Array; width: number; height: number; channels: number }

function gaussianBlurRadius(radius: number, passes: number): number {
  const sigma2 = (radius * radius) / passes
  const L = Math.sqrt(12.0 * sigma2 + 1.0)
  const l = Math.floor((L - 1.0) / 2.0)
  let a = (2 * l + 1) * (l * (l + 1) - 3 * sigma2)
  a /= 6 * (sigma2 - (l + 1) * (l + 1))
  return l + a
}

/** One extended box blur pass along a line (ImagingLineBoxBlur8). */
function lineBoxBlur(
  lineIn: (i: number) => number,
  lineOut: (i: number, v: number) => void,
  size: number,
  floatRadius: number,
) {
  const lastx = size - 1
  const radius = Math.floor(floatRadius)
  const ww = Math.floor(2 ** 24 / (floatRadius * 2 + 1)) >>> 0
  const fw = Math.floor((2 ** 24 - (radius * 2 + 1) * ww) / 2) >>> 0
  const edgeA = Math.min(radius + 1, size)
  const edgeB = Math.max(size - radius - 1, 0)
  // UINT32 arithmetic like the C code (wrapping).
  let acc = (lineIn(0) * (radius + 1)) >>> 0
  for (let x = 0; x < edgeA - 1; x += 1) acc = (acc + lineIn(x)) >>> 0
  acc = (acc + lineIn(lastx) * (radius - edgeA + 1)) >>> 0
  const step = (x: number, sub: number, add: number, farLeft: number, farRight: number) => {
    acc = (acc + lineIn(add) - lineIn(sub)) >>> 0
    const bulk = (Math.imul(acc, ww) + (lineIn(farLeft) + lineIn(farRight)) * fw) >>> 0
    lineOut(x, (bulk + 2 ** 23) >>> 24)
  }
  if (edgeA <= edgeB) {
    for (let x = 0; x < edgeA; x += 1) step(x, 0, x + radius, 0, x + radius + 1)
    for (let x = edgeA; x < edgeB; x += 1) step(x, x - radius - 1, x + radius, x - radius - 1, x + radius + 1)
    for (let x = edgeB; x <= lastx; x += 1) step(x, x - radius - 1, lastx, x - radius - 1, lastx)
  } else {
    for (let x = 0; x < edgeB; x += 1) step(x, 0, x + radius, 0, x + radius + 1)
    for (let x = edgeB; x < edgeA; x += 1) step(x, 0, lastx, 0, lastx)
    for (let x = edgeA; x <= lastx; x += 1) step(x, x - radius - 1, lastx, x - radius - 1, lastx)
  }
}

/** Pillow ImageFilter.GaussianBlur(radius). In place. */
export function pillowGaussianBlur(buf: Buf, radius: number, passes = 3): Buf {
  if (radius === 0) return buf
  const r = gaussianBlurRadius(radius, passes)
  const { width: w, height: h, channels: c, data } = buf
  const tmp = new Uint8Array(Math.max(w, h))
  for (let p = 0; p < passes; p += 1) {
    for (let ch = 0; ch < c; ch += 1) {
      // horizontal
      for (let y = 0; y < h; y += 1) {
        const base = y * w * c + ch
        lineBoxBlur(
          (i) => data[base + i * c]!,
          (i, v) => {
            tmp[i] = v
          },
          w,
          r,
        )
        for (let x = 0; x < w; x += 1) data[base + x * c] = tmp[x]!
      }
      // vertical
      for (let x = 0; x < w; x += 1) {
        const base = x * c + ch
        lineBoxBlur(
          (i) => data[base + i * w * c]!,
          (i, v) => {
            tmp[i] = v
          },
          h,
          r,
        )
        for (let y = 0; y < h; y += 1) data[base + y * w * c] = tmp[y]!
      }
    }
  }
  return buf
}

const PRECISION_BITS = 32 - 8 - 2

function bicubic(x: number): number {
  const a = -0.5
  if (x < 0) x = -x
  if (x < 1.0) return ((a + 2.0) * x - (a + 3.0)) * x * x + 1
  if (x < 2.0) return (((x - 5) * x + 8) * x - 4) * a
  return 0
}

function coeffs(inSize: number, outSize: number) {
  const support0 = 2.0
  let filterscale = inSize / outSize
  if (filterscale < 1.0) filterscale = 1.0
  const support = support0 * filterscale
  const ksize = Math.ceil(support) * 2 + 1
  const kk = new Int32Array(outSize * ksize)
  const bounds = new Int32Array(outSize * 2)
  const inv = 1.0 / filterscale
  const pre = new Float64Array(ksize)
  for (let xx = 0; xx < outSize; xx += 1) {
    const center = (xx + 0.5) * (inSize / outSize)
    let ww = 0
    let xmin = Math.trunc(center - support + 0.5)
    if (xmin < 0) xmin = 0
    let xmax = Math.trunc(center + support + 0.5)
    if (xmax > inSize) xmax = inSize
    xmax -= xmin
    for (let x = 0; x < xmax; x += 1) {
      const wgt = bicubic((x + xmin - center + 0.5) * inv)
      pre[x] = wgt
      ww += wgt
    }
    if (ww !== 0) for (let x = 0; x < xmax; x += 1) pre[x] = pre[x]! / ww
    for (let x = xmax; x < ksize; x += 1) pre[x] = 0
    for (let x = 0; x < ksize; x += 1) {
      const v = pre[x]!
      kk[xx * ksize + x] = v < 0 ? Math.trunc(-0.5 + v * 2 ** PRECISION_BITS) : Math.trunc(0.5 + v * 2 ** PRECISION_BITS)
    }
    bounds[xx * 2] = xmin
    bounds[xx * 2 + 1] = xmax
  }
  return { kk, bounds, ksize }
}

function clip8(v: number): number {
  const s = v >> PRECISION_BITS
  return s < 0 ? 0 : s > 255 ? 255 : s
}

/** Pillow Image.resize((outW, outH), Image.BICUBIC) for 8-bit images. */
export function pillowResizeBicubic(buf: Buf, outW: number, outH: number): Buf {
  const { width: inW, height: inH, channels: c } = buf
  // Upscaling: horizontal first unless the height shrinks more than twice the width.
  const horizontalFirst = !((inH - outH) > 0 && inH - outH > (inW - outW) * 2)
  let cur: Buf = buf
  const horiz = () => {
    if (cur.width === outW) return
    const { kk, bounds, ksize } = coeffs(cur.width, outW)
    const out = new Uint8Array(outW * cur.height * c)
    for (let y = 0; y < cur.height; y += 1) {
      for (let xx = 0; xx < outW; xx += 1) {
        const xmin = bounds[xx * 2]!
        const xmax = bounds[xx * 2 + 1]!
        for (let ch = 0; ch < c; ch += 1) {
          let ss = 2 ** (PRECISION_BITS - 1)
          for (let x = 0; x < xmax; x += 1) {
            ss += cur.data[(y * cur.width + x + xmin) * c + ch]! * kk[xx * ksize + x]!
          }
          out[(y * outW + xx) * c + ch] = clip8(ss)
        }
      }
    }
    cur = { data: out, width: outW, height: cur.height, channels: c }
  }
  const vert = () => {
    if (cur.height === outH) return
    const { kk, bounds, ksize } = coeffs(cur.height, outH)
    const out = new Uint8Array(cur.width * outH * c)
    for (let yy = 0; yy < outH; yy += 1) {
      const ymin = bounds[yy * 2]!
      const ymax = bounds[yy * 2 + 1]!
      for (let x = 0; x < cur.width; x += 1) {
        for (let ch = 0; ch < c; ch += 1) {
          let ss = 2 ** (PRECISION_BITS - 1)
          for (let y = 0; y < ymax; y += 1) {
            ss += cur.data[((y + ymin) * cur.width + x) * c + ch]! * kk[yy * ksize + y]!
          }
          out[(yy * cur.width + x) * c + ch] = clip8(ss)
        }
      }
    }
    cur = { data: out, width: cur.width, height: outH, channels: c }
  }
  if (horizontalFirst) {
    horiz()
    vert()
  } else {
    vert()
    horiz()
  }
  return cur
}
