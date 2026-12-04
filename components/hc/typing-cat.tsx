"use client"

import React from "react"
import { motion, useReducedMotion } from "motion/react"

export type CatMood = "working" | "sad"

const INK = "#22221f"
const PAPER = "#faf9f5"
const BLUE = "#668cf5"
const ORANGE = "#f58646"

/**
 * Waiting-page mascot. One-piece silhouette in the spirit of a flat black cat:
 * - legs are pivoted at the shoulder *inside* the body, so a paw never detaches;
 * - blinking is an eyelid sliding over a round eye, not a squashed circle;
 * - the body breathes, the head bobs on a neck pivot, the tail morphs along its curve.
 */
export function TypingCat({ mood = "working" }: { mood?: CatMood }) {
  const reduce = useReducedMotion()
  const still = Boolean(reduce) || mood === "sad"
  const sad = mood === "sad"

  return (
    <svg viewBox="0 0 400 300" className="relative z-10 h-auto w-full overflow-visible" role="img" aria-label="A black cat typing on a laptop">
      <defs>
        {[150, 190].map((cx) => (
          <clipPath key={cx} id={`eye-${cx}`}>
            <circle cx={cx} cy="112" r="17" />
          </clipPath>
        ))}
      </defs>

      {/* desk */}
      <path d="M38 262H372" stroke={INK} strokeWidth="2.5" strokeLinecap="round" />

      {/* tail: the curve itself bends, not a rigid rotation */}
      <motion.path
        fill="none"
        stroke={INK}
        strokeWidth="17"
        strokeLinecap="round"
        initial={false}
        animate={{
          d: still
            ? ["M112 254C70 262 50 246 52 220C53 204 62 194 70 190"]
            : [
                "M112 254C70 262 50 246 52 220C53 204 62 194 70 190",
                "M112 254C66 258 44 238 50 212C54 196 66 186 78 184",
                "M112 254C72 264 54 250 56 226C57 212 64 202 66 196",
              ],
        }}
        transition={still ? { duration: 0.6 } : { duration: 3.6, repeat: Infinity, repeatType: "mirror", ease: "easeInOut" }}
      />

      {/* breathing body + head */}
      <motion.g
        style={{ transformOrigin: "160px 262px", transformBox: "view-box" }}
        animate={still ? { scaleY: 1, scaleX: 1 } : { scaleY: [1, 1.018, 1], scaleX: [1, 0.992, 1] }}
        transition={{ duration: 3.2, repeat: still ? 0 : Infinity, ease: "easeInOut" }}
      >
        {/* far leg (behind body) */}
        <Leg shoulder={[178, 190]} paw={[222, 252]} phase={0.5} still={still} />

        {/* body */}
        <path d="M96 262C82 212 94 168 128 150C152 138 190 140 212 158C236 180 240 228 232 262Z" fill={INK} />

        {/* head on a neck pivot */}
        <motion.g
          style={{ transformOrigin: "166px 160px", transformBox: "view-box" }}
          animate={
            sad
              ? { rotate: -6, y: 6 }
              : still
                ? { rotate: 0, y: 0 }
                : { rotate: [0, 1.6, 0, -1.2, 0], y: [0, 1.5, 0, 1.5, 0] }
          }
          transition={sad || still ? { duration: 0.6 } : { duration: 1.4, repeat: Infinity, ease: "easeInOut" }}
        >
          {/* ears, with a twitch now and then */}
          <motion.g
            style={{ transformOrigin: "136px 70px", transformBox: "view-box" }}
            animate={sad ? { rotate: -24 } : still ? { rotate: 0 } : { rotate: [0, 0, -12, 4, 0] }}
            transition={sad || still ? { duration: 0.5 } : { duration: 4.6, repeat: Infinity, times: [0, 0.82, 0.87, 0.92, 1] }}
          >
            <path d="M114 96C112 74 116 52 124 30C136 42 146 54 154 66Z" fill={INK} />
            <path d="M126 46C130 52 136 58 140 64L124 70C123 62 124 54 126 46Z" fill={BLUE} />
          </motion.g>
          <motion.g style={{ transformOrigin: "200px 70px", transformBox: "view-box" }} animate={sad ? { rotate: 24 } : { rotate: 0 }} transition={{ duration: 0.5 }}>
            <path d="M180 66C190 52 202 40 216 30C222 50 224 72 220 94Z" fill={INK} />
            <path d="M196 60C202 52 208 46 212 42C214 52 214 60 212 68Z" fill={BLUE} />
          </motion.g>

          {/* head */}
          <path d="M112 116C108 84 132 62 168 62C204 62 228 84 224 116C220 146 196 164 168 164C140 164 116 146 112 116Z" fill={INK} />

          {/* eyes: round whites, pupils that glance at the screen, lids that slide down */}
          {[150, 190].map((cx, index) => (
            <g key={cx} clipPath={`url(#eye-${cx})`}>
              <circle cx={cx} cy="112" r="17" fill={PAPER} />
              <motion.circle
                r="10.5"
                fill={INK}
                initial={false}
                animate={still ? { cx: cx + 4, cy: sad ? 118 : 115 } : { cx: [cx + 5, cx + 7, cx + 5, cx + 2, cx + 5], cy: [116, 116, 115, 114, 116] }}
                transition={still ? { duration: 0.4 } : { duration: 5, repeat: Infinity, ease: "easeInOut" }}
              />
              <motion.circle
                r="3"
                fill={PAPER}
                initial={false}
                animate={still ? { cx: cx + 8, cy: 109 } : { cx: [cx + 9, cx + 11, cx + 9, cx + 6, cx + 9], cy: 109 }}
                transition={still ? { duration: 0.4 } : { duration: 5, repeat: Infinity, ease: "easeInOut" }}
              />
              {/* upper lid */}
              <motion.rect
                x={cx - 20}
                width="40"
                height="40"
                fill={INK}
                initial={false}
                animate={
                  sad
                    ? { y: 78 }
                    : still
                      ? { y: 56 }
                      : { y: [56, 56, 92, 56, 56, 92, 56] }
                }
                transition={
                  sad || still
                    ? { duration: 0.4 }
                    : { duration: 5.2, repeat: Infinity, delay: index * 0.03, times: [0, 0.6, 0.64, 0.68, 0.9, 0.93, 0.97], ease: "easeInOut" }
                }
              />
            </g>
          ))}

          {/* nose, mouth, whiskers */}
          <path d="M167 128l6 0l-3 4Z" fill={BLUE} />
          <path d={sad ? "M160 142q5 -5 10 0q5 -5 10 0" : "M160 137q5 5 10 0q5 5 10 0"} fill="none" stroke={PAPER} strokeWidth="2" strokeLinecap="round" />
          <g stroke={PAPER} strokeWidth="1.6" strokeLinecap="round" opacity="0.75">
            <path d="M214 128l24 -5M214 136l24 2M120 128l-22 -5M120 136l-22 2" />
          </g>
        </motion.g>

        {/* near leg (in front of body) */}
        <Leg shoulder={[198, 184]} paw={[246, 250]} phase={0} still={still} />
      </motion.g>

      {/* laptop seen from behind the lid, like across a desk */}
      <g>
        <path d="M200 258H366" stroke={INK} strokeWidth="9" strokeLinecap="round" />
        <path d="M262 256L284 150C314 146 350 146 380 152L366 258Z" fill={BLUE} stroke={INK} strokeWidth="3" strokeLinejoin="round" />
        <path d="M268 250L288 156" stroke={PAPER} strokeOpacity="0.35" strokeWidth="3" strokeLinecap="round" />
        <motion.g
          style={{ transformOrigin: "center", transformBox: "fill-box" }}
          animate={still ? { rotate: 0, scale: 1 } : { rotate: [0, 90], scale: [1, 1.12, 1] }}
          transition={still ? { duration: 0.3 } : { rotate: { duration: 5, repeat: Infinity, ease: "linear" }, scale: { duration: 1.6, repeat: Infinity, ease: "easeInOut" } }}
        >
          <path d="M326 186v24M314 198h24M317.5 189.5l17 17M334.5 189.5l-17 17" stroke={PAPER} strokeWidth="3.2" strokeLinecap="round" />
        </motion.g>
      </g>

      {/* typing sparks */}
      {!still ? (
        <motion.g
          stroke={ORANGE}
          strokeWidth="4"
          strokeLinecap="round"
          animate={{ opacity: [0, 1, 0], y: [4, -4, -8] }}
          transition={{ duration: 0.9, repeat: Infinity, ease: "easeOut" }}
        >
          <path d="M232 220L224 208M246 214L246 200M260 218L268 208" />
        </motion.g>
      ) : null}
    </svg>
  )
}

/** A front leg: a thick stroke from a shoulder hidden inside the body to the paw, rotated at the shoulder. */
function Leg({ shoulder, paw, phase, still }: { shoulder: [number, number]; paw: [number, number]; phase: number; still: boolean }) {
  const [sx, sy] = shoulder
  const [px, py] = paw
  // a slight elbow so the limb reads as a leg, not a stick
  const ex = sx + (px - sx) * 0.55 + 6
  const ey = sy + (py - sy) * 0.45
  return (
    <motion.g
      style={{ transformOrigin: `${sx}px ${sy}px`, transformBox: "view-box" }}
      animate={still ? { rotate: 0 } : { rotate: [0, -7, 0] }}
      transition={still ? { duration: 0.3 } : { duration: 0.34, repeat: Infinity, delay: phase * 0.34, ease: "easeInOut" }}
    >
      <path d={`M${sx} ${sy}Q${ex} ${ey} ${px} ${py}`} fill="none" stroke={INK} strokeWidth="21" strokeLinecap="round" />
      <path d={`M${px - 5} ${py + 2}l-1 6M${px + 1} ${py + 3}l0 6M${px + 7} ${py + 2}l1 6`} stroke={PAPER} strokeWidth="1.4" strokeLinecap="round" opacity="0.7" />
    </motion.g>
  )
}

/** Cut-paper shadows behind the cat. They breathe (scale) and drift slowly. */
export function BreathingShapes() {
  const reduce = useReducedMotion()
  const shapes = [
    { color: "#f58646", cls: "left-[2%] top-[10%] h-[64%] w-[56%]", r: "46% 54% 40% 60% / 52% 44% 56% 48%", d: 6.5, delay: 0 },
    { color: "#668cf5", cls: "right-[0%] top-[2%] h-[68%] w-[52%]", r: "40% 60% 56% 44% / 46% 54% 46% 54%", d: 7.5, delay: 1.2 },
    { color: "#e7ed72", cls: "left-[24%] bottom-[0%] h-[40%] w-[50%]", r: "58% 42% 50% 50% / 50% 60% 40% 50%", d: 8.5, delay: 2.4 },
  ]
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0">
      {shapes.map((shape, index) => (
        <motion.div
          key={index}
          className={`absolute mix-blend-multiply ${shape.cls}`}
          style={{ background: shape.color, opacity: 0.38, borderRadius: shape.r }}
          animate={reduce ? {} : { scale: [1, 1.08, 1], x: [0, index % 2 ? -10 : 10, 0], y: [0, index % 2 ? 8 : -8, 0], rotate: [0, index % 2 ? -4 : 4, 0] }}
          transition={{ duration: shape.d, delay: shape.delay, repeat: Infinity, ease: "easeInOut" }}
        />
      ))}
    </div>
  )
}
