"use client"

import type { ReactNode } from "react"
import Link from "next/link"

import { Button } from "@/components/ui/button"
import { useSubscription } from "@/hooks/use-subscription"
import { FREE_TIER_LIMIT } from "@/lib/billing/constants"

type SubscriptionGateProps = {
  children: ReactNode
}

export function SubscriptionGate({ children }: SubscriptionGateProps) {
  const { tier, documentsProcessed, canProcess, isLoading, error } = useSubscription()

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-8">
        <p className="text-sm text-muted-foreground">Checking subscription...</p>
      </div>
    )
  }

  if (error) {
    return (
      <div className="rounded-lg border border-destructive/50 bg-destructive/5 p-4">
        <p className="text-sm text-destructive">{error}</p>
      </div>
    )
  }

  if (!canProcess) {
    return (
      <div className="flex flex-col items-center gap-4 rounded-lg border border-border bg-muted/30 p-8 text-center">
        <div className="space-y-2">
          <h3 className="text-lg font-semibold">Free trial limit reached</h3>
          <p className="text-sm text-muted-foreground">
            You have used all {FREE_TIER_LIMIT} free document reviews.
            Upgrade your plan to continue analyzing contracts.
          </p>
        </div>
        <div className="flex flex-col gap-2 sm:flex-row">
          <Button asChild>
            <Link href="/settings">
              Upgrade to Per-Document ($29/doc)
            </Link>
          </Button>
          <Button variant="outline" asChild>
            <Link href="/settings">
              Upgrade to Unlimited ($499/mo)
            </Link>
          </Button>
        </div>
      </div>
    )
  }

  return (
    <>
      {tier === "free" && (
        <UsageCounter used={documentsProcessed} total={FREE_TIER_LIMIT} />
      )}
      {children}
    </>
  )
}

function UsageCounter({ used, total }: { used: number; total: number }) {
  return (
    <div className="mb-4 flex items-center justify-between rounded-lg border border-border bg-muted/20 px-4 py-2">
      <p className="text-sm text-muted-foreground">
        <span className="font-medium text-foreground">{used}</span> of{" "}
        <span className="font-medium text-foreground">{total}</span> free documents used
      </p>
      {used >= total - 1 && (
        <Link href="/settings" className="text-sm font-medium text-primary hover:underline">
          Upgrade
        </Link>
      )}
    </div>
  )
}
