// Where a caret in a <textarea> is on screen, for a menu that opens there:
// a hidden copy of the textarea with the same text and styles, measured.

const COPIED = ['boxSizing', 'width', 'height', 'overflowX', 'overflowY', 'borderTopWidth', 'borderRightWidth', 'borderBottomWidth', 'borderLeftWidth',
  'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft', 'fontStyle', 'fontVariant', 'fontWeight', 'fontStretch', 'fontSize', 'lineHeight',
  'fontFamily', 'textAlign', 'textTransform', 'textIndent', 'letterSpacing', 'wordSpacing', 'tabSize'] as const

export function caretPoint(el: HTMLTextAreaElement, at: number): { x: number; y: number; lineHeight: number } {
  const style = window.getComputedStyle(el)
  const div = document.createElement('div')
  for (const p of COPIED) (div.style as unknown as Record<string, string>)[p] = style[p]
  div.style.position = 'absolute'; div.style.visibility = 'hidden'; div.style.whiteSpace = 'pre-wrap'; div.style.overflowWrap = 'break-word'; div.style.top = '0'; div.style.left = '-9999px'
  div.textContent = el.value.slice(0, at)
  const mark = document.createElement('span')
  mark.textContent = el.value.slice(at) || '.'
  div.appendChild(mark)
  document.body.appendChild(div)
  const box = el.getBoundingClientRect()
  const lineHeight = parseFloat(style.lineHeight) || 20
  const point = { x: box.left + mark.offsetLeft - el.scrollLeft, y: box.top + mark.offsetTop - el.scrollTop + lineHeight, lineHeight }
  document.body.removeChild(div)
  return point
}
