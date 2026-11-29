import type { Metadata } from 'next'
import { MiniTimer } from '@/components/nova/focus/mini-timer'

export const metadata: Metadata = { title: 'Kivo focus' }

export default function Page() {
  return <MiniTimer />
}
