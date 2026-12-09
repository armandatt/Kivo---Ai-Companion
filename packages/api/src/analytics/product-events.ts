// ─── Product funnel steps (Dec 2026) ─────────────────────────────────────────
// One row per account and step (ProductEvent): onboarding started, finished.
// Recording never fails the request it rides on: a missing table (before the
// schema push) or any other error is logged and ignored.

import { prisma } from "@repo/db/client";

export type ProductStep = "onboarding_started" | "onboarding_finished";

export async function recordStep(userId: string, name: ProductStep, version: number | null = null): Promise<void> {
  try {
    await prisma.productEvent.upsert({ where: { userId_name: { userId, name } }, create: { userId, name, version }, update: {} });
  } catch (err) {
    console.error(`[product-events] ${name} not recorded:`, (err as Error).message.split("\n")[0]);
  }
}
