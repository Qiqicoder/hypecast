/**
 * Feature flag for the 12/4 @ interaction (save / later / mix / drop, angle lenses, 07 reply templates).
 *
 * AT_INTERACTION_V2
 *   unset / "true" / "1" / "on"  → v2 behavior (default)
 *   "false" / "0" / "off"        → legacy behavior: every mention under a post is an instant take
 *                                  (keywords ignored), old R0/R1/T2/T3/D1/S1 reply texts, no stack writes.
 * Read on every request, so changing the env var takes effect on the next invocation after the
 * deployment picks it up (on Vercel: update the variable, then redeploy the same commit; no rollback needed).
 */
export function atInteractionV2Enabled(): boolean {
  const raw = process.env.AT_INTERACTION_V2?.trim().toLowerCase()
  if (!raw) return true
  return !["false", "0", "off", "no"].includes(raw)
}
