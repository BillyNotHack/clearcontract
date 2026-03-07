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
 * - customer.subscription.deleted — downgrades user back to "free" tier when
 *   their subscription is cancelled or expires.
 * - invoice.payment_failed — logs the failure for observability.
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
    event = (await constructWebhookEvent(rawBody, signature)) as unknown as typeof event
  } catch (err) {
    console.error("Webhook signature verification failed:", err)
    return NextResponse.json({ error: "Invalid signature" }, { status: 400 })
  }

  try {
    switch (event.type) {
      case "checkout.session.completed":
        await handleCheckoutCompleted(event.data.object)
        break
      case "customer.subscription.deleted":
        await handleSubscriptionDeleted(event.data.object)
        break
      case "invoice.payment_failed":
        handlePaymentFailed(event.data.object)
        break
      default:
        // No-op for unhandled event types
        break
    }
  } catch (err) {
    console.error(`Failed to process ${event.type}:`, err)
    return NextResponse.json({ error: "Webhook processing failed" }, { status: 500 })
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

async function handleSubscriptionDeleted(subscription: Record<string, unknown>) {
  const customerId = subscription.customer as string | undefined

  if (!customerId) {
    console.warn("customer.subscription.deleted missing customer ID")
    return
  }

  const supabase = createSupabaseServiceRoleClient()

  // Downgrade the user back to the free tier
  const { error: updateError } = await supabase
    .from("user_usage")
    .update({
      subscription_tier: "free" as SubscriptionTier,
      updated_at: new Date().toISOString(),
    })
    .eq("stripe_customer_id", customerId)

  if (updateError) {
    throw new Error(`Failed to downgrade user for customer ${customerId}: ${updateError.message}`)
  }
}

function handlePaymentFailed(invoice: Record<string, unknown>) {
  const customerId = invoice.customer as string | undefined
  const invoiceId = invoice.id as string | undefined
  const amountDue = invoice.amount_due as number | undefined

  console.error("invoice.payment_failed", {
    customerId,
    invoiceId,
    amountDue,
  })
}
