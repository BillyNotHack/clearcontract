/**
 * Thin Stripe abstraction layer.
 *
 * All Stripe SDK calls are funneled through this module so that:
 * 1. The Stripe package can be dynamically imported (not bundled client-side).
 * 2. Tests can mock this module without needing a real Stripe secret key.
 *
 * IMPORTANT: This module runs server-side only. Never import it from client components.
 */

export type CheckoutPlan = "per_doc" | "unlimited"

export type CreateCheckoutSessionParams = {
  customerId: string | null
  customerEmail: string
  userId: string
  plan: CheckoutPlan
  successUrl: string
  cancelUrl: string
}

export type CheckoutSessionResult = {
  sessionId: string
  url: string
}

/** Price IDs — sourced from env so they can differ per environment. */
function getPriceId(plan: CheckoutPlan): string {
  if (plan === "per_doc") {
    const id = process.env.STRIPE_PRICE_ID_PER_DOC
    if (!id) throw new Error("STRIPE_PRICE_ID_PER_DOC is not configured")
    return id
  }
  const id = process.env.STRIPE_PRICE_ID_UNLIMITED
  if (!id) throw new Error("STRIPE_PRICE_ID_UNLIMITED is not configured")
  return id
}

export async function createCheckoutSession(
  params: CreateCheckoutSessionParams
): Promise<CheckoutSessionResult> {
  const stripe = await getStripeInstance()

  const session = await stripe.checkout.sessions.create({
    mode: params.plan === "unlimited" ? "subscription" : "payment",
    line_items: [
      {
        price: getPriceId(params.plan),
        quantity: 1,
      },
    ],
    ...(params.customerId
      ? { customer: params.customerId }
      : { customer_email: params.customerEmail }),
    client_reference_id: params.userId,
    success_url: params.successUrl,
    cancel_url: params.cancelUrl,
    metadata: {
      plan: params.plan,
    },
  })

  if (!session.url) {
    throw new Error("Stripe did not return a checkout URL")
  }

  return {
    sessionId: session.id,
    url: session.url,
  }
}

export async function archiveStripeCustomer(customerId: string): Promise<void> {
  const stripe = await getStripeInstance()
  await stripe.customers.update(customerId, {
    metadata: { archived: "true", archived_at: new Date().toISOString() },
  })
}

export async function constructWebhookEvent(
  payload: string | Buffer,
  signature: string
): Promise<ReturnType<typeof import("stripe").default.prototype.webhooks.constructEvent>> {
  const secret = process.env.STRIPE_WEBHOOK_SECRET
  if (!secret) throw new Error("STRIPE_WEBHOOK_SECRET is not configured")

  const stripe = await getStripeInstance()
  return stripe.webhooks.constructEvent(payload, signature, secret)
}

// ---------------------------------------------------------------------------
// Internal: lazy-loaded Stripe instance
// ---------------------------------------------------------------------------

type StripeInstance = import("stripe").default

let _stripeInstance: StripeInstance | null = null

async function getStripeInstance(): Promise<StripeInstance> {
  if (_stripeInstance) return _stripeInstance

  const secretKey = process.env.STRIPE_SECRET_KEY
  if (!secretKey) throw new Error("STRIPE_SECRET_KEY is not configured")

  // Dynamic import so the stripe package is only loaded server-side
  const { default: Stripe } = await import("stripe")
  _stripeInstance = new Stripe(secretKey, {
    apiVersion: "2025-04-30.basil",
    typescript: true,
  })

  return _stripeInstance
}
