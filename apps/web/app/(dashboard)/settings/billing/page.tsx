import { Suspense } from 'react'
import { headers } from 'next/headers'
import { multiCurrencyEnabled } from '@repo/api/billing/plans'
import { BillingPage } from '@/components/billing/billing-page'

// The buyer's country decides the currency shown (INR in India, USD elsewhere)
// once multi-currency is on; until then the page reads no header.
export default async function SettingsBillingPage() {
  const country = multiCurrencyEnabled() ? (await headers()).get('x-vercel-ip-country') : null
  return <Suspense fallback={null}><BillingPage country={country} /></Suspense>
}
