"use client"

import { useState } from "react"
import Link from "next/link"
import Image from "next/image"
import { useRouter } from "next/navigation"

import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  DialogClose,
} from "@/components/ui/dialog"
import { useSubscription } from "@/hooks/use-subscription"
import type { SubscriptionTier } from "@/lib/supabase/types"
import { FREE_TIER_LIMIT } from "@/lib/billing/constants"

const TIER_LABELS: Record<SubscriptionTier, string> = {
  free: "Free Trial",
  per_doc: "Per Document",
  unlimited: "Unlimited",
}

const TIER_DESCRIPTIONS: Record<SubscriptionTier, string> = {
  free: `${FREE_TIER_LIMIT} free document reviews included`,
  per_doc: "$29 per document review",
  unlimited: "$499/month for unlimited reviews",
}

export default function SettingsPage() {
  const router = useRouter()
  const { tier, documentsProcessed, documentsRemaining, isLoading, error } = useSubscription()
  const [checkoutLoading, setCheckoutLoading] = useState<string | null>(null)
  const [deleteLoading, setDeleteLoading] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)

  const handleUpgrade = async (plan: "per_doc" | "unlimited") => {
    setCheckoutLoading(plan)
    setActionError(null)

    try {
      const response = await fetch("/api/billing", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ plan }),
      })

      if (!response.ok) {
        const data = (await response.json().catch(() => ({}))) as { error?: string }
        throw new Error(data.error ?? "Failed to start checkout")
      }

      const data = (await response.json()) as { url: string }
      window.location.href = data.url
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Checkout failed")
      setCheckoutLoading(null)
    }
  }

  const handleDeleteAccount = async () => {
    setDeleteLoading(true)
    setActionError(null)

    try {
      const response = await fetch("/api/account/delete", {
        method: "POST",
      })

      if (!response.ok) {
        const data = (await response.json().catch(() => ({}))) as { error?: string }
        throw new Error(data.error ?? "Account deletion failed")
      }

      // Redirect to home page after successful deletion
      router.replace("/")
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Account deletion failed")
      setDeleteLoading(false)
    }
  }

  if (isLoading) {
    return (
      <div className="flex min-h-screen flex-col bg-background">
        <SettingsHeader />
        <main className="container mx-auto max-w-2xl px-6 py-12">
          <p className="text-sm text-muted-foreground">Loading account settings...</p>
        </main>
      </div>
    )
  }

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <SettingsHeader />
      <main className="container mx-auto max-w-2xl px-6 py-12 space-y-6">
        {error && (
          <div className="rounded-lg border border-destructive/50 bg-destructive/5 px-4 py-3 text-sm text-destructive">
            {error}
          </div>
        )}

        {actionError && (
          <div className="rounded-lg border border-destructive/50 bg-destructive/5 px-4 py-3 text-sm text-destructive">
            {actionError}
          </div>
        )}

        {/* Current Plan */}
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <CardTitle className="text-xl">Current Plan</CardTitle>
              <Badge variant={tier === "unlimited" ? "default" : "secondary"}>
                {TIER_LABELS[tier]}
              </Badge>
            </div>
            <CardDescription>{TIER_DESCRIPTIONS[tier]}</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-3">
              <div className="flex items-center justify-between text-sm">
                <span className="text-muted-foreground">Documents processed</span>
                <span className="font-medium">{documentsProcessed}</span>
              </div>
              {tier === "free" && (
                <div className="flex items-center justify-between text-sm">
                  <span className="text-muted-foreground">Remaining</span>
                  <span className="font-medium">
                    {documentsRemaining} of {FREE_TIER_LIMIT}
                  </span>
                </div>
              )}
              {tier === "free" && (
                <div className="h-2 rounded-full bg-muted">
                  <div
                    className="h-2 rounded-full bg-primary transition-all"
                    style={{ width: `${(documentsProcessed / FREE_TIER_LIMIT) * 100}%` }}
                  />
                </div>
              )}
            </div>
          </CardContent>
        </Card>

        {/* Upgrade Options */}
        {tier !== "unlimited" && (
          <Card>
            <CardHeader>
              <CardTitle className="text-xl">Upgrade Plan</CardTitle>
              <CardDescription>Get more out of ClearContract</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {tier !== "per_doc" && (
                <div className="flex items-center justify-between rounded-lg border border-border p-4">
                  <div>
                    <p className="font-medium">Per Document</p>
                    <p className="text-sm text-muted-foreground">$29 per contract review</p>
                  </div>
                  <Button
                    onClick={() => handleUpgrade("per_doc")}
                    disabled={checkoutLoading !== null}
                    variant="outline"
                  >
                    {checkoutLoading === "per_doc" ? "Loading..." : "Select"}
                  </Button>
                </div>
              )}
              <div className="flex items-center justify-between rounded-lg border border-border p-4">
                <div>
                  <p className="font-medium">Unlimited</p>
                  <p className="text-sm text-muted-foreground">$499/month for unlimited reviews</p>
                </div>
                <Button
                  onClick={() => handleUpgrade("unlimited")}
                  disabled={checkoutLoading !== null}
                >
                  {checkoutLoading === "unlimited" ? "Loading..." : "Upgrade"}
                </Button>
              </div>
            </CardContent>
          </Card>
        )}

        {/* Danger Zone */}
        <Card className="border-destructive/30">
          <CardHeader>
            <CardTitle className="text-xl text-destructive">Danger Zone</CardTitle>
            <CardDescription>
              Permanently delete your account and all associated data.
              Since documents are never stored, this only removes your authentication and billing records.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Dialog>
              <DialogTrigger asChild>
                <Button variant="destructive" disabled={deleteLoading}>
                  Delete My Account
                </Button>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>Delete Account</DialogTitle>
                  <DialogDescription>
                    This action cannot be undone. Your account, usage history, and billing
                    information will be permanently deleted.
                  </DialogDescription>
                </DialogHeader>
                <DialogFooter>
                  <DialogClose asChild>
                    <Button variant="outline" disabled={deleteLoading}>
                      Cancel
                    </Button>
                  </DialogClose>
                  <Button
                    variant="destructive"
                    onClick={handleDeleteAccount}
                    disabled={deleteLoading}
                  >
                    {deleteLoading ? "Deleting..." : "Yes, delete my account"}
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
          </CardContent>
        </Card>
      </main>
    </div>
  )
}

function SettingsHeader() {
  return (
    <header className="border-b border-border bg-background">
      <div className="container mx-auto flex items-center justify-between gap-4 px-6 py-4">
        <Link href="/" className="flex items-center gap-3 text-lg font-semibold tracking-tight">
          <Image src="/logo.png" alt="ClearContract logo" width={32} height={32} />
          <span className="hidden sm:inline">ClearContract</span>
        </Link>
        <nav className="flex items-center gap-3">
          <Button variant="ghost" size="sm" asChild>
            <Link href="/review">Back to Review</Link>
          </Button>
        </nav>
      </div>
    </header>
  )
}
