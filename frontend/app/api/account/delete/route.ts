import { NextResponse } from "next/server"

import { createSupabaseRouteHandlerClient } from "@/lib/supabase/route-handler"
import { createSupabaseServiceRoleClient } from "@/lib/supabase/service-role"
import { archiveStripeCustomer } from "@/lib/billing/stripe-client"

/**
 * GDPR account deletion endpoint (NFR-C5).
 *
 * Deletes:
 * 1. user_usage records (billing/usage data)
 * 2. Archives Stripe customer (if exists)
 * 3. Deletes Supabase auth user via admin API
 *
 * Since documents are never stored, deletion only affects auth + billing records.
 */
export async function POST(request: Request) {
  try {
    // Verify the requesting user is authenticated
    const supabase = await createSupabaseRouteHandlerClient()
    const { data: userData, error: authError } = await supabase.auth.getUser()

    if (authError || !userData.user) {
      return NextResponse.json({ error: "Authentication required" }, { status: 401 })
    }

    const userId = userData.user.id
    const serviceClient = createSupabaseServiceRoleClient()

    // 1. Fetch user_usage to get stripe_customer_id before deletion
    const { data: usageRow } = await serviceClient
      .from("user_usage")
      .select("stripe_customer_id")
      .eq("user_id", userId)
      .single()

    // 2. Archive Stripe customer if exists
    if (usageRow?.stripe_customer_id) {
      try {
        await archiveStripeCustomer(usageRow.stripe_customer_id)
      } catch (stripeErr) {
        // Log but don't block account deletion if Stripe archival fails
        console.error("Failed to archive Stripe customer:", stripeErr)
      }
    }

    // 3. Delete user_usage records
    const { error: deleteUsageError } = await serviceClient
      .from("user_usage")
      .delete()
      .eq("user_id", userId)

    if (deleteUsageError) {
      console.error("Failed to delete user_usage:", deleteUsageError)
      // Continue with auth deletion even if usage deletion fails
    }

    // 4. Delete Supabase auth user
    const { error: deleteUserError } = await serviceClient.auth.admin.deleteUser(userId)

    if (deleteUserError) {
      console.error("Failed to delete auth user:", deleteUserError)
      return NextResponse.json(
        { error: "Failed to delete account. Please contact support." },
        { status: 500 }
      )
    }

    // Sign out the current session
    await supabase.auth.signOut()

    return NextResponse.json({ success: true })
  } catch (err) {
    console.error("Account deletion failed:", err)
    return NextResponse.json(
      { error: "Account deletion failed. Please try again or contact support." },
      { status: 500 }
    )
  }
}
