"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import { useRouter } from "next/navigation"

import { createSupabaseBrowserClient } from "@/lib/supabase/client"
import { isAuthSessionMissingError } from "@/lib/supabase/errors"
import type { SubscriptionTier } from "@/lib/supabase/types"
import { FREE_TIER_LIMIT } from "@/lib/billing/constants"

export type UseSubscriptionResult = {
  /** Current subscription tier */
  tier: SubscriptionTier
  /** Total documents processed by this user */
  documentsProcessed: number
  /** Remaining documents the user can process (Infinity for unlimited) */
  documentsRemaining: number
  /** Whether the user can process another document */
  canProcess: boolean
  /** Whether subscription data is still loading */
  isLoading: boolean
  /** Error message if subscription fetch failed */
  error: string | null
  /** Refresh subscription data from the server */
  refresh: () => Promise<void>
}

export function useSubscription(): UseSubscriptionResult {
  const router = useRouter()
  const supabase = useMemo(() => {
    try {
      return createSupabaseBrowserClient()
    } catch {
      return null
    }
  }, [])

  const [tier, setTier] = useState<SubscriptionTier>("free")
  const [documentsProcessed, setDocumentsProcessed] = useState(0)
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const redirectToSignIn = useCallback(() => {
    router.replace("/sign-in?auth=required&redirect=" + encodeURIComponent(window.location.pathname))
  }, [router])

  const fetchUsage = useCallback(async () => {
    if (!supabase) {
      setIsLoading(false)
      setError("Supabase is not configured")
      return
    }

    setIsLoading(true)
    setError(null)

    try {
      // Verify the user is authenticated
      const { data: userData, error: userError } = await supabase.auth.getUser()

      if (userError) {
        if (isAuthSessionMissingError(userError)) {
          redirectToSignIn()
          return
        }
        throw userError
      }

      if (!userData.user) {
        redirectToSignIn()
        return
      }

      // Fetch usage data
      const { data, error: fetchError } = await supabase
        .from("user_usage")
        .select("subscription_tier, documents_processed")
        .eq("user_id", userData.user.id)
        .single()

      if (fetchError) {
        // PGRST116 = "no rows returned" — user hasn't been provisioned yet, treat as free tier
        if (fetchError.code === "PGRST116") {
          setTier("free")
          setDocumentsProcessed(0)
        } else {
          throw fetchError
        }
      } else if (data) {
        setTier(data.subscription_tier as SubscriptionTier)
        setDocumentsProcessed(data.documents_processed)
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to load subscription data"
      console.error("useSubscription: fetch failed", err)
      setError(message)
    } finally {
      setIsLoading(false)
    }
  }, [supabase, redirectToSignIn])

  useEffect(() => {
    void fetchUsage()
  }, [fetchUsage])

  // Listen for auth state changes — redirect on sign-out or expired token
  useEffect(() => {
    if (!supabase) return

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT") {
        redirectToSignIn()
      }
      if (event === "TOKEN_REFRESHED") {
        // Re-fetch usage when the token is refreshed
        void fetchUsage()
      }
    })

    return () => {
      subscription.unsubscribe()
    }
  }, [supabase, redirectToSignIn, fetchUsage])

  const documentsRemaining = useMemo(() => {
    if (tier === "unlimited") return Infinity
    if (tier === "per_doc") return Infinity // per-doc users pay per use, no cap
    return Math.max(0, FREE_TIER_LIMIT - documentsProcessed)
  }, [tier, documentsProcessed])

  const canProcess = useMemo(() => {
    if (tier === "unlimited" || tier === "per_doc") return true
    return documentsProcessed < FREE_TIER_LIMIT
  }, [tier, documentsProcessed])

  return {
    tier,
    documentsProcessed,
    documentsRemaining,
    canProcess,
    isLoading,
    error,
    refresh: fetchUsage,
  }
}
