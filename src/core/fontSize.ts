/**
 * 正文字号调节（「显示 ⚙」里的字号）。
 *
 * 旧版只有 sm / md / lg / xl 四档，跳档太粗（Word 的字号是细步进、可连续调）。
 * 这里统一成像素值 + 0.5px 步进（12–32px）：滑杆 / 加减按钮 / 显示文案共用一份口径，
 * 旧本机存的四档字符串仍按原像素值兼容（16 / 18 / 20.5 / 23）。
 *
 * 视图只管渲染 `--read`（见 `ReaderShell`），不自己解析旧值或算边界。
 */

/** 正文字号下限（px）。 */
export const FONT_SIZE_MIN = 12

/** 正文字号上限（px）。 */
export const FONT_SIZE_MAX = 32

/** 每次调节的步进（px）：滑杆与 A− / A+ 按钮共用。 */
export const FONT_SIZE_STEP = 0.5

/** 默认正文字号（px），对应旧版 `md`。 */
export const FONT_SIZE_DEFAULT = 18

/** 旧版四档存值 → 原来的像素值，老用户刷新后字号不跳。 */
const LEGACY_FONT_SIZES: Record<string, number> = {
  sm: 16,
  md: 18,
  lg: 20.5,
  xl: 23,
}

/** 夹到 [MIN, MAX] 并对齐 0.5px 网格；非有限数回落默认。 */
export function normalizeFontSize(px: number): number {
  if (!Number.isFinite(px)) return FONT_SIZE_DEFAULT
  const clamped = Math.min(FONT_SIZE_MAX, Math.max(FONT_SIZE_MIN, px))
  const snapped = Math.round((clamped - FONT_SIZE_MIN) / FONT_SIZE_STEP) * FONT_SIZE_STEP + FONT_SIZE_MIN
  return Math.round(snapped * 100) / 100
}

/**
 * 本机存值 → 字号（px）。
 * 兼容旧四档 `sm/md/lg/xl`、新数字串；空白 / 坏值回落默认，越界夹到上下限。
 */
export function parseFontSize(raw: string | null | undefined): number {
  if (raw == null) return FONT_SIZE_DEFAULT
  const trimmed = raw.trim()
  if (!trimmed) return FONT_SIZE_DEFAULT
  const legacy = LEGACY_FONT_SIZES[trimmed.toLowerCase()]
  if (legacy !== undefined) return legacy
  const n = Number(trimmed)
  return Number.isFinite(n) ? normalizeFontSize(n) : FONT_SIZE_DEFAULT
}

/** 加减一步（0.5px），到边界就停住。 */
export function stepFontSize(current: number, direction: 1 | -1): number {
  return normalizeFontSize(normalizeFontSize(current) + direction * FONT_SIZE_STEP)
}

/** 给 CSS `--read` 与界面读数共用：18px / 20.5px。 */
export function formatFontSize(px: number): string {
  return `${normalizeFontSize(px)}px`
}
