import { describe, expect, it } from 'vitest'
import {
  FONT_SIZE_DEFAULT,
  FONT_SIZE_MAX,
  FONT_SIZE_MIN,
  FONT_SIZE_STEP,
  formatFontSize,
  normalizeFontSize,
  parseFontSize,
  stepFontSize,
} from './fontSize'

describe('正文字号 fontSize', () => {
  it('默认 18px，范围 12–32、步进 0.5', () => {
    expect(FONT_SIZE_DEFAULT).toBe(18)
    expect(FONT_SIZE_MIN).toBe(12)
    expect(FONT_SIZE_MAX).toBe(32)
    expect(FONT_SIZE_STEP).toBe(0.5)
  })

  it('旧四档 sm/md/lg/xl 映射到原像素值', () => {
    expect(parseFontSize('sm')).toBe(16)
    expect(parseFontSize('md')).toBe(18)
    expect(parseFontSize('lg')).toBe(20.5)
    expect(parseFontSize('xl')).toBe(23)
  })

  it('数字串解析到 0.5 网格，越界夹到上下限', () => {
    expect(parseFontSize('19')).toBe(19)
    expect(parseFontSize('21.5')).toBe(21.5)
    expect(parseFontSize('21.3')).toBe(21.5)
    expect(parseFontSize('100')).toBe(32)
    expect(parseFontSize('-5')).toBe(12)
  })

  it('空串 / 脏值回落默认', () => {
    expect(parseFontSize(null)).toBe(18)
    expect(parseFontSize(undefined)).toBe(18)
    expect(parseFontSize('')).toBe(18)
    expect(parseFontSize('   ')).toBe(18)
    expect(parseFontSize('nope')).toBe(18)
    expect(parseFontSize('Infinity')).toBe(18)
    expect(normalizeFontSize(Number.NaN)).toBe(18)
  })

  it('加减一步 0.5px 并夹住边界', () => {
    expect(stepFontSize(18, 1)).toBe(18.5)
    expect(stepFontSize(18, -1)).toBe(17.5)
    expect(stepFontSize(12, -1)).toBe(12)
    expect(stepFontSize(32, 1)).toBe(32)
    expect(stepFontSize(32, -1)).toBe(31.5)
  })

  it('格式化去掉多余的 0，用于显示与 --read', () => {
    expect(formatFontSize(18)).toBe('18px')
    expect(formatFontSize(20.5)).toBe('20.5px')
    expect(formatFontSize(100)).toBe('32px')
  })
})
