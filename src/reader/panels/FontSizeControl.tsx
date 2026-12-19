import {
  FONT_SIZE_MAX,
  FONT_SIZE_MIN,
  FONT_SIZE_STEP,
  formatFontSize,
  normalizeFontSize,
  stepFontSize,
} from '../../core/fontSize'

export interface FontSizeControlProps {
  value: number
  onChange: (value: number) => void
}

/** 「显示 ⚙」里的正文字号：A− / 滑杆 / A+ 连续调节（0.5px 步进），右侧显示当前 px。 */
export default function FontSizeControl({ value, onChange }: FontSizeControlProps) {
  const size = normalizeFontSize(value)
  return (
    <div className="font-size-row">
      <span className="font-size-label">字号</span>
      <button
        type="button"
        className="font-size-step"
        title="减小字号"
        aria-label="减小字号"
        disabled={size <= FONT_SIZE_MIN}
        onClick={() => onChange(stepFontSize(size, -1))}
      >
        A−
      </button>
      <input
        type="range"
        className="font-size-range"
        min={FONT_SIZE_MIN}
        max={FONT_SIZE_MAX}
        step={FONT_SIZE_STEP}
        value={size}
        title="正文字号"
        aria-label="正文字号"
        onChange={(e) => onChange(normalizeFontSize(Number(e.target.value)))}
      />
      <button
        type="button"
        className="font-size-step"
        title="增大字号"
        aria-label="增大字号"
        disabled={size >= FONT_SIZE_MAX}
        onClick={() => onChange(stepFontSize(size, 1))}
      >
        A+
      </button>
      <span className="font-size-value" title="当前正文字号">
        {formatFontSize(size)}
      </span>
    </div>
  )
}
