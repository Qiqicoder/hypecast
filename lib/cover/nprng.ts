import { createHash } from "node:crypto"

/**
 * numpy-compatible seeded RNG (SeedSequence + PCG64 + uniform/normal/shuffle),
 * so the v4 background blend and grain match the Python reference samples in
 * cover-art/v4-gen for the same seed key. Ported from numpy 2.x sources:
 * numpy/random/bit_generator.pyx (SeedSequence), src/pcg64/pcg64.h,
 * src/distributions/distributions.c (ziggurat normal).
 */

const MASK32 = BigInt("0xffffffff")
const INIT_A = 0x43b0d7e5
const MULT_A = 0x931e8875
const INIT_B = 0x8b51f9dd
const MULT_B = 0x58f38ded
const MIX_MULT_L = 0xca01f9dd
const MIX_MULT_R = 0x4973f715
const XSHIFT = 16

function u32(n: number): number {
  return n >>> 0
}

function hashmix(value: number, hashConst: { v: number }): number {
  value = u32(value ^ hashConst.v)
  hashConst.v = u32(Math.imul(hashConst.v, MULT_A))
  value = u32(Math.imul(value, hashConst.v))
  value = u32(value ^ (value >>> XSHIFT))
  return value
}

function mix(x: number, y: number): number {
  let result = u32(Math.imul(MIX_MULT_L, x) - Math.imul(MIX_MULT_R, y))
  result = u32(result ^ (result >>> XSHIFT))
  return result
}

function intToUint32Array(n: bigint): number[] {
  const arr: number[] = []
  if (n === BigInt("0")) arr.push(0)
  while (n > BigInt("0")) {
    arr.push(Number(n & MASK32))
    n >>= BigInt("32")
  }
  return arr
}

function seedSequencePool(entropy: bigint): number[] {
  const entropyArray = intToUint32Array(entropy)
  const pool = [0, 0, 0, 0]
  const hashConst = { v: INIT_A }
  for (let i = 0; i < pool.length; i += 1) {
    pool[i] = i < entropyArray.length ? hashmix(entropyArray[i]!, hashConst) : hashmix(0, hashConst)
  }
  for (let src = 0; src < pool.length; src += 1) {
    for (let dst = 0; dst < pool.length; dst += 1) {
      if (src !== dst) pool[dst] = mix(pool[dst]!, hashmix(pool[src]!, hashConst))
    }
  }
  for (let src = pool.length; src < entropyArray.length; src += 1) {
    for (let dst = 0; dst < pool.length; dst += 1) {
      pool[dst] = mix(pool[dst]!, hashmix(entropyArray[src]!, hashConst))
    }
  }
  return pool
}

/** generate_state(4, uint64) -> 4 uint64 values. */
function generateState64(pool: number[], nWords64: number): bigint[] {
  const n = nWords64 * 2
  const state: number[] = []
  let hashConst = INIT_B
  for (let i = 0; i < n; i += 1) {
    let dataVal = pool[i % pool.length]!
    dataVal = u32(dataVal ^ hashConst)
    hashConst = u32(Math.imul(hashConst, MULT_B))
    dataVal = u32(Math.imul(dataVal, hashConst))
    dataVal = u32(dataVal ^ (dataVal >>> XSHIFT))
    state.push(dataVal)
  }
  const out: bigint[] = []
  for (let i = 0; i < nWords64; i += 1) {
    out.push(BigInt(state[i * 2]!) | (BigInt(state[i * 2 + 1]!) << BigInt("32")))
  }
  return out
}

const MASK128 = (BigInt("1") << BigInt("128")) - BigInt("1")
const PCG_MULT = (BigInt("2549297995355413924") << BigInt("64")) | BigInt("4865540595714422341")

export class NumpyRandom {
  private state = BigInt("0")
  private inc = BigInt("0")
  private hasUint32 = false
  private buffered = 0
  private hasGauss = false
  private gauss = 0

  constructor(seed: bigint) {
    const val = generateState64(seedSequencePool(seed), 4)
    const initstate = (val[0]! << BigInt("64")) | val[1]!
    const initseq = (val[2]! << BigInt("64")) | val[3]!
    this.state = BigInt("0")
    this.inc = ((initseq << BigInt("1")) | BigInt("1")) & MASK128
    this.step()
    this.state = (this.state + initstate) & MASK128
    this.step()
  }

  private step() {
    this.state = (this.state * PCG_MULT + this.inc) & MASK128
  }

  nextUint64(): bigint {
    this.step()
    const hi = this.state >> BigInt("64")
    const lo = this.state & BigInt("0xffffffffffffffff")
    const rot = Number(this.state >> BigInt("122"))
    const x = hi ^ lo
    if (rot === 0) return x
    return ((x >> BigInt(rot)) | (x << BigInt(64 - rot))) & BigInt("0xffffffffffffffff")
  }

  nextUint32(): number {
    if (this.hasUint32) {
      this.hasUint32 = false
      return this.buffered
    }
    const next = this.nextUint64()
    this.hasUint32 = true
    this.buffered = Number(next >> BigInt("32"))
    return Number(next & BigInt("0xffffffff"))
  }

  nextDouble(): number {
    return Number(this.nextUint64() >> BigInt("11")) / 2 ** 53
  }

  /** numpy Generator.uniform(low, high) */
  uniform(low: number, high: number): number {
    return low + (high - low) * this.nextDouble()
  }

  private randomInterval(max: number): number {
    if (max === 0) return 0
    let mask = max >>> 0
    mask |= mask >>> 1
    mask |= mask >>> 2
    mask |= mask >>> 4
    mask |= mask >>> 8
    mask |= mask >>> 16
    mask >>>= 0
    for (;;) {
      const value = (this.nextUint32() & mask) >>> 0
      if (value <= max) return value
    }
  }

  /** numpy Generator.permutation on a copy of a small list. */
  permutation<T>(items: T[]): T[] {
    const out = items.slice()
    for (let i = out.length - 1; i >= 1; i -= 1) {
      const j = this.randomInterval(i)
      const tmp = out[i]!
      out[i] = out[j]!
      out[j] = tmp
    }
    return out
  }

  private legacyStandardNormal(): number {
    for (;;) {
      const x1 = 2 * this.nextDouble() - 1
      const x2 = 2 * this.nextDouble() - 1
      const r2 = x1 * x1 + x2 * x2
      if (r2 < 1.0 && r2 !== 0.0) {
        const f = Math.sqrt((-2.0 * Math.log(r2)) / r2)
        this.gauss = f * x1
        this.hasGauss = true
        return f * x2
      }
    }
  }

  /** numpy Generator.normal(0, 1) (legacy polar method; ziggurat is used by numpy >= 1.17, see below). */
  standardNormal(): number {
    if (this.hasGauss) {
      this.hasGauss = false
      const v = this.gauss
      this.gauss = 0
      return v
    }
    return this.legacyStandardNormal()
  }
}

export async function seedFromKey(...parts: Array<string | number>): Promise<bigint> {
  const digest = createHash("sha256").update(parts.map(String).join("|")).digest()
  return digest.readBigUInt64LE(0)
}

export function seedFromKeySync(...parts: Array<string | number>): bigint {
  const digest = createHash("sha256").update(parts.map(String).join("|")).digest()
  return digest.readBigUInt64LE(0)
}
