"use client"

import React from "react"
import { AnimatePresence, motion, useReducedMotion } from "motion/react"

export type CatMood = "queued" | "reading" | "writing" | "voicing" | "almost_ready" | "sad"

const INK = "#22221f"
const PAPER = "#faf9f5"
const BLUE = "#668cf5"
const ORANGE = "#f58646"

/**
 * The waiting-page mascot: a flat black cat typing on a blue laptop.
 * The laptop screen changes with the job status; the cat itself stays simple.
 */
export function TypingCat({ mood }: { mood: CatMood }) {
  const reduce = useReducedMotion()
  const still = reduce || mood === "sad"
  const loop = (duration: number, delay = 0) =>
    still ? { duration: 0 } : { duration, delay, repeat: Infinity, repeatType: "mirror" as const, ease: "easeInOut" as const }

  return (
    <svg viewBox="0 0 360 260" className="relative z-10 h-auto w-full" role="img" aria-label="A black cat typing on a laptop">
      {/* floor */}
      <path d="M24 232H336" stroke={INK} strokeWidth="2" strokeLinecap="round" />

      {/* tail */}
      <motion.path
        d="M96 222C52 226 40 196 58 176"
        fill="none"
        stroke={INK}
        strokeWidth="15"
        strokeLinecap="round"
        style={{ transformOrigin: "96px 222px", transformBox: "view-box" }}
        animate={still ? { rotate: mood === "sad" ? 8 : 0 } : { rotate: [-6, 10] }}
        transition={loop(1.6)}
      />

      {/* body */}
      <path d="M86 230C76 198 84 160 112 146C140 134 170 146 180 176C188 200 184 222 178 230Z" fill={INK} />

      {/* head group bobs a little while typing */}
      <motion.g
        animate={still ? { y: mood === "sad" ? 4 : 0 } : { y: [0, -2.5] }}
        transition={loop(0.9)}
        style={{ transformBox: "view-box" }}
      >
        {/* ears */}
        <motion.g
          style={{ transformOrigin: "114px 84px", transformBox: "view-box" }}
          animate={mood === "sad" ? { rotate: -22 } : still ? { rotate: 0 } : { rotate: [0, 0, -10, 0] }}
          transition={mood === "sad" || still ? { duration: 0.4 } : { duration: 3.2, repeat: Infinity, times: [0, 0.8, 0.88, 1] }}
        >
          <path d="M100 98L108 58L134 84Z" fill={INK} />
          <path d="M108 72L111 62L124 80Z" fill={BLUE} />
        </motion.g>
        <motion.g
          style={{ transformOrigin: "170px 84px", transformBox: "view-box" }}
          animate={mood === "sad" ? { rotate: 22 } : { rotate: 0 }}
          transition={{ duration: 0.4 }}
        >
          <path d="M156 84L184 58L188 100Z" fill={INK} />
          <path d="M166 80L180 64L182 76Z" fill={BLUE} />
        </motion.g>

        {/* head */}
        <ellipse cx="144" cy="114" rx="50" ry="42" fill={INK} />

        {/* eyes: blink + glance toward the screen */}
        {[124, 166].map((cx) => (
          <motion.g
            key={cx}
            style={{ transformOrigin: `${cx}px 110px`, transformBox: "view-box" }}
            animate={still ? { scaleY: mood === "sad" ? 0.55 : 1 } : { scaleY: [1, 1, 0.1, 1] }}
            transition={still ? { duration: 0.3 } : { duration: 4.2, repeat: Infinity, times: [0, 0.9, 0.94, 1] }}
          >
            <circle cx={cx} cy="110" r="14" fill={PAPER} />
            <motion.circle
              cx={cx + 3}
              cy="112"
              r="7"
              fill={INK}
              animate={still ? { cx: cx + 2 } : { cx: [cx + 3, cx + 6, cx + 3] }}
              transition={still ? { duration: 0.3 } : { duration: 2.6, repeat: Infinity, ease: "easeInOut" }}
            />
            <circle cx={cx + 6} cy="106" r="2.4" fill={PAPER} />
          </motion.g>
        ))}

        {/* mouth + whiskers */}
        <path d={mood === "sad" ? "M138 140Q145 135 152 140" : "M138 136Q145 142 152 136"} fill="none" stroke={PAPER} strokeWidth="2" strokeLinecap="round" />
        <path d="M186 124L206 120M186 132L207 134M102 124L84 120M102 132L83 134" stroke={PAPER} strokeWidth="1.6" strokeLinecap="round" opacity="0.85" />
      </motion.g>

      {/* laptop */}
      <g>
        <path d="M196 214H300L322 136H226Z" fill={BLUE} stroke={INK} strokeWidth="3" strokeLinejoin="round" />
        <path d="M180 218H304" stroke={INK} strokeWidth="7" strokeLinecap="round" />
        <Screen mood={mood} still={still} />
      </g>

      {/* paws on the keys */}
      <motion.path
        d="M170 176L198 206"
        stroke={INK}
        strokeWidth="13"
        strokeLinecap="round"
        style={{ transformOrigin: "170px 176px", transformBox: "view-box" }}
        animate={still ? { rotate: 0 } : { rotate: [0, -9] }}
        transition={loop(0.19)}
      />
      <motion.path
        d="M184 172L214 202"
        stroke={INK}
        strokeWidth="12"
        strokeLinecap="round"
        style={{ transformOrigin: "184px 172px", transformBox: "view-box" }}
        animate={still ? { rotate: 0 } : { rotate: [-9, 0] }}
        transition={loop(0.19)}
      />

      {/* sparks */}
      {!still ? (
        <motion.g
          stroke={ORANGE}
          strokeWidth="3.5"
          strokeLinecap="round"
          animate={{ opacity: [0.2, 1, 0.2], y: [2, -3, 2] }}
          transition={{ duration: 1.1, repeat: Infinity, ease: "easeInOut" }}
        >
          <path d="M276 118L284 106M292 124L304 118M260 114L260 101" />
        </motion.g>
      ) : null}
    </svg>
  )
}

function Screen({ mood, still }: { mood: CatMood; still: boolean }) {
  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.g key={mood} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.25 }}>
        {mood === "voicing" || mood === "almost_ready" ? (
          // waveform
          Array.from({ length: 9 }).map((_, i) => (
            <motion.rect
              key={i}
              x={236 + i * 8}
              width="4"
              rx="2"
              fill={PAPER}
              animate={still ? { y: 168, height: 8 } : { y: [172, 156 + (i % 3) * 4, 172], height: [6, 30 - (i % 3) * 6, 6] }}
              transition={{ duration: 0.7 + (i % 4) * 0.12, repeat: Infinity, ease: "easeInOut", delay: i * 0.05 }}
            />
          ))
        ) : mood === "writing" ? (
          <>
            <motion.path
              d="M236 152h34a6 6 0 0 1 6 6v10a6 6 0 0 1-6 6h-24l-8 7v-7h-2a6 6 0 0 1-6-6v-10a6 6 0 0 1 6-6Z"
              fill={ORANGE}
              animate={still ? {} : { scale: [0.85, 1, 0.85] }}
              style={{ transformOrigin: "254px 164px", transformBox: "view-box" }}
              transition={{ duration: 1.4, repeat: Infinity }}
            />
            <motion.path
              d="M276 176h28a6 6 0 0 1 6 6v8a6 6 0 0 1-6 6h-2v6l-7-6h-19a6 6 0 0 1-6-6v-8a6 6 0 0 1 6-6Z"
              fill={PAPER}
              animate={still ? {} : { scale: [1, 0.85, 1] }}
              style={{ transformOrigin: "290px 188px", transformBox: "view-box" }}
              transition={{ duration: 1.4, repeat: Infinity }}
            />
          </>
        ) : mood === "reading" ? (
          <motion.g animate={still ? {} : { y: [0, -14] }} transition={{ duration: 1.6, repeat: Infinity, ease: "linear" }}>
            {[0, 1, 2, 3, 4].map((i) => (
              <rect key={i} x={238} y={152 + i * 10} width={i % 2 ? 46 : 62} height="4" rx="2" fill={PAPER} opacity={0.85} />
            ))}
          </motion.g>
        ) : mood === "sad" ? (
          <path d="M252 164l20 20M272 164l-20 20" stroke={PAPER} strokeWidth="4" strokeLinecap="round" />
        ) : (
          [0, 1, 2].map((i) => (
            <motion.circle
              key={i}
              cx={252 + i * 14}
              cy="172"
              r="4"
              fill={PAPER}
              animate={still ? {} : { opacity: [0.3, 1, 0.3], y: [0, -4, 0] }}
              transition={{ duration: 1, repeat: Infinity, delay: i * 0.18 }}
            />
          ))
        )}
      </motion.g>
    </AnimatePresence>
  )
}

/** Translucent cut-paper shadows drifting behind the cat. */
export function FloatingShapes() {
  const reduce = useReducedMotion()
  const shapes = [
    { color: "#f58646", className: "left-[4%] top-[14%] h-[62%] w-[58%]", radius: ["46% 54% 38% 62%", "58% 42% 52% 48%"], x: [-14, 18], y: [-8, 12], r: [-10, 8], d: 11 },
    { color: "#668cf5", className: "right-[2%] top-[4%] h-[66%] w-[52%]", radius: ["38% 62% 56% 44%", "52% 48% 40% 60%"], x: [16, -12], y: [10, -10], r: [14, -6], d: 13 },
    { color: "#f2b295", className: "left-[26%] bottom-[2%] h-[42%] w-[46%]", radius: ["60% 40% 50% 50%", "44% 56% 60% 40%"], x: [-10, 12], y: [8, -6], r: [-4, 10], d: 15 },
  ]
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0">
      {shapes.map((shape, index) => (
        <motion.div
          key={index}
          className={`absolute mix-blend-multiply ${shape.className}`}
          style={{ background: shape.color, opacity: 0.42 }}
          initial={{ borderRadius: shape.radius[0] }}
          animate={
            reduce
              ? {}
              : { x: shape.x, y: shape.y, rotate: shape.r, borderRadius: shape.radius }
          }
          transition={{ duration: shape.d, repeat: Infinity, repeatType: "mirror", ease: "easeInOut" }}
        />
      ))}
    </div>
  )
}
