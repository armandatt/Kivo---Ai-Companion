import type { Metadata } from 'next'
import { MiniTimer } from '@/components/nova/focus/mini-timer'

export const metadata: Metadata = { title: 'Kio focus' }

export default function Page() {
  return <MiniTimer />
}
