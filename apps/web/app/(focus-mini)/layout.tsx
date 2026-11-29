import { THEME_SCRIPT } from '@/components/theme/kivo-theme'

// The mini timer window (/focus/mini): no sidebar, no shell, just the timer.
export default function MiniLayout({ children }: { children: React.ReactNode }) {
  return <><script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />{children}</>
}
