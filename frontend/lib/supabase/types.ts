export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type SubscriptionTier = "free" | "per_doc" | "unlimited"

export type Database = {
  public: {
    Tables: {
      user_usage: {
        Row: {
          user_id: string
          documents_processed: number
          subscription_tier: SubscriptionTier
          stripe_customer_id: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          user_id: string
          documents_processed?: number
          subscription_tier?: SubscriptionTier
          stripe_customer_id?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          user_id?: string
          documents_processed?: number
          subscription_tier?: SubscriptionTier
          stripe_customer_id?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: []
      }
    }
    Views: Record<string, never>
    Functions: Record<string, never>
    Enums: {
      subscription_tier: SubscriptionTier
    }
  }
}

export type Tables = Database["public"]["Tables"]
export type UserUsageRow = Tables["user_usage"]["Row"]
