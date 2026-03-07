import { NextResponse } from "next/server"

import { createSupabaseServiceRoleClient } from "@/lib/supabase/service-role"
import { constructWebhookEvent } from "@/lib/billing/stripe-client"
import type { SubscriptionTier } from "@/lib/supabase/types"

/**
 * Stripe webhook handler.
 *
 * Handles:
 * - checkout.session.completed — updates user_usage with the new subscription tier
 *   and links the Stripe customer ID.
 *
 * The raw body is required for signature verification, so we disable Next.js
 * body parsing by reading from request.text().
 */
export async function POST(request: Request) {
  const signature = request.headers.get("stripe-signature")
  if (!signature) {
    return NextResponse.json({ error: "Missing stripe-signature header" }, { status: 400 })
  }

  const rawBody = await request.text()

  let event: { type: string; data: { object: Record<string, unknown> } }
  try {
    event = (await constructWebhookEvent(rawBody, signature)) as typeof event
  } catch (err) {
    console.error("Webhook signature verification failed:", err)
    return NextResponse.json({ error: "Invalid signature" }, { status: 400 })
  }

  if (event.type === "checkout.session.completed") {
    try {
      await handleCheckoutCompleted(event.data.object)
    } catch (err) {
      console.error("Failed to process checkout.session.completed:", err)
      return NextResponse.json({ error: "Webhook processing failed" }, { status: 500 })
    }
  }

  // Acknowledge receipt for any event type
  return NextResponse.json({ received: true })
}

async function handleCheckoutCompleted(session: Record<string, unknown>) {
  const clientReferenceId = session.client_reference_id as string | undefined
  const customerEmail =
    (session.customer_email as string | undefined) ??
    ((session.customer_details as Record<string, unknown> | undefined)?.email as
      | string
      | undefined) ??
    null
  const customerId = session.customer as string | undefined
  const metadata = session.metadata as Record<string, string> | undefined
  const plan = metadata?.plan as string | undefined

  if (!plan) {
    console.warn("checkout.session.completed missing plan metadata", { plan })
    return
  }

  const tier: SubscriptionTier = plan === "unlimited" ? "unlimited" : "per_doc"
  const supabase = createSupabaseServiceRoleClient()

  // Resolve the Supabase user ID — prefer client_reference_id (set during checkout),
  // fall back to paginated email lookup for legacy sessions.
  let userId: string | undefined = clientReferenceId

  if (!userId) {
    if (!customerEmail) {
      console.warn("checkout.session.completed has neither client_reference_id nor email")
      return
    }

    // Paginated scan — avoids loading all users into memory at once
    let page = 1
    const perPage = 50
    while (!userId) {
      const { data: pageData, error: pageError } = await supabase.auth.admin.listUsers({
        page,
        perPage,
      })
      if (pageError) throw new Error(`Failed to list users: ${pageError.message}`)
      const match = pageData.users.find((u) => u.email === customerEmail)
      if (match) {
        userId = match.id
      } else if (pageData.users.length < perPage) {
        break // No more pages
      } else {
        page++
      }
    }

    if (!userId) {
      console.warn("No user found for email from Stripe checkout:", customerEmail)
      return
    }
  }

  // Upsert user_usage row
  const { error: upsertError } = await supabase.from("user_usage").upsert(
    {
      user_id: userId,
      subscription_tier: tier,
      stripe_customer_id: customerId ?? null,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "user_id" }
  )

  if (upsertError) {
    throw new Error(`Failed to upsert user_usage: ${upsertError.message}`)
  }
}
