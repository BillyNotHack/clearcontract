import { NextResponse } from "next/server"

import { createSupabaseRouteHandlerClient } from "@/lib/supabase/route-handler"
import { createCheckoutSession, type CheckoutPlan } from "@/lib/billing/stripe-client"

const VALID_PLANS: ReadonlySet<string> = new Set(["per_doc", "unlimited"])

type BillingRequestBody = {
  plan?: unknown
}

export async function POST(request: Request) {
  try {
    const supabase = await createSupabaseRouteHandlerClient()
    const { data: userData, error: authError } = await supabase.auth.getUser()

    if (authError || !userData.user) {
      return NextResponse.json({ error: "Authentication required" }, { status: 401 })
    }

    const body = (await request.json().catch(() => ({}))) as BillingRequestBody

    if (typeof body.plan !== "string" || !VALID_PLANS.has(body.plan)) {
      return NextResponse.json(
        { error: "Invalid plan. Must be 'per_doc' or 'unlimited'." },
        { status: 400 }
      )
    }

    const plan = body.plan as CheckoutPlan

    // Look up existing Stripe customer ID from user_usage
    const { data: usageRow } = await supabase
      .from("user_usage")
      .select("stripe_customer_id")
      .eq("user_id", userData.user.id)
      .single()

    const origin = new URL(request.url).origin
    const result = await createCheckoutSession({
      customerId: usageRow?.stripe_customer_id ?? null,
      customerEmail: userData.user.email ?? "",
      userId: userData.user.id,
      plan,
      successUrl: `${origin}/settings?checkout=success`,
      cancelUrl: `${origin}/settings?checkout=cancelled`,
    })

    return NextResponse.json({ url: result.url })
  } catch (err) {
    console.error("Billing checkout failed:", err)
    return NextResponse.json(
      { error: "Failed to create checkout session. Please try again." },
      { status: 500 }
    )
  }
}
