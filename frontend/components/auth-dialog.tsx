"use client"

import { useEffect, useMemo, useState, type FormEvent } from "react"
import { useRouter } from "next/navigation"
import Image from "next/image"
import { CheckCircle2 } from "lucide-react"

import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { createSupabaseBrowserClient } from "@/lib/supabase/client"
import { isAuthSessionMissingError } from "@/lib/supabase/errors"

type AuthDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
}

export function AuthDialog({ open, onOpenChange }: AuthDialogProps) {
  const router = useRouter()
  const { client: supabase, error: supabaseInitError } = useMemo(() => {
    try {
      return {
        client: createSupabaseBrowserClient(),
        error: null,
      }
    } catch (error) {
      const initializationError = error instanceof Error ? error : new Error("Failed to initialize Supabase client")
      if (process.env.NODE_ENV !== "production") {
        console.warn("Supabase auth dialog disabled:", initializationError)
      }
      return { client: null, error: initializationError }
    }
  }, [])

  const [authState, setAuthState] = useState<"checking" | "authenticated" | "unauthenticated">("checking")
  const [signInEmail, setSignInEmail] = useState("")
  const [signInPassword, setSignInPassword] = useState("")
  const [signInLoading, setSignInLoading] = useState(false)
  const [signInError, setSignInError] = useState<string | null>(supabaseInitError?.message ?? null)

  useEffect(() => {
    const client = supabase
    if (!open || !client) {
      setAuthState("unauthenticated")
      return
    }

    const authClient = client as NonNullable<typeof client>
    let mounted = true

    async function checkAuth() {
      try {
        const { data, error } = await authClient.auth.getUser()
        if (!mounted) return
        if (error) {
          if (isAuthSessionMissingError(error)) {
            setAuthState("unauthenticated")
            return
          }
          console.error("Failed to check auth status", error)
          setAuthState("unauthenticated")
          return
        }
        if (data.user) {
          setAuthState("authenticated")
        } else {
          setAuthState("unauthenticated")
        }
      } catch (error) {
        console.error("Unexpected error checking auth", error)
        if (mounted) {
          setAuthState("unauthenticated")
        }
      }
    }

    setAuthState("checking")
    void checkAuth()

    const {
      data: { subscription },
    } = authClient.auth.onAuthStateChange((_event: string, session: { user: unknown } | null) => {
      if (!mounted) return
      if (session?.user) {
        setAuthState("authenticated")
      } else {
        setAuthState("unauthenticated")
      }
    })

    return () => {
      mounted = false
      subscription.unsubscribe()
    }
  }, [open, supabase])

  useEffect(() => {
    if (authState === "authenticated") {
      const timer = setTimeout(() => {
        onOpenChange(false)
        router.push("/review")
      }, 1500)
      return () => clearTimeout(timer)
    }
  }, [authState, onOpenChange, router])

  const handleSignIn = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!supabase) {
      setSignInError("Supabase is not configured.")
      return
    }
    setSignInLoading(true)
    setSignInError(null)

    try {
      const { error: signInError } = await supabase.auth.signInWithPassword({
        email: signInEmail.trim().toLowerCase(),
        password: signInPassword,
      })

      if (signInError) {
        setSignInError(signInError.message)
        setSignInLoading(false)
        return
      }
    } catch (err) {
      console.error("Supabase sign-in failed", err)
      setSignInError(err instanceof Error ? err.message : "Unexpected error signing in")
      setSignInLoading(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-3 text-2xl font-semibold text-[#08070B]">
            <Image src="/logo.png" alt="ClearContract logo" width={32} height={32} className="mix-blend-multiply" />
            <span>Get Started</span>
          </DialogTitle>
        </DialogHeader>

        {authState === "checking" ? (
          <div className="flex items-center justify-center py-8">
            <div className="text-sm text-[#1F1E28]/60">Checking authentication...</div>
          </div>
        ) : authState === "authenticated" ? (
          <div className="flex flex-col items-center gap-4 py-8 text-center">
            <CheckCircle2 className="h-12 w-12 text-emerald-500" />
            <div>
              <p className="text-base font-medium text-[#08070B]">You're signed in!</p>
              <p className="mt-1 text-sm text-[#1F1E28]/70">Redirecting to secure session...</p>
            </div>
          </div>
        ) : (
          <div className="mt-4 space-y-4">
              {signInError ? (
                <div className="rounded-lg border border-[#fca5a5] bg-[#fee2e2] px-3 py-2 text-xs text-[#b91c1c]">
                  {signInError}
                </div>
              ) : null}

              {!supabase && !signInError ? (
                <div className="rounded-lg border border-[#fcd34d]/70 bg-[#fef3c7] px-3 py-2 text-xs text-[#92400e]">
                  Supabase environment variables are missing.
                </div>
              ) : null}

              <form onSubmit={handleSignIn} className="space-y-4">
                <div className="space-y-2">
                  <label htmlFor="dialog-email" className="text-xs font-medium uppercase tracking-[0.2em] text-[#1F1E28]/70">
                    Email
                  </label>
                  <input
                    id="dialog-email"
                    type="email"
                    value={signInEmail}
                    autoComplete="email"
                    onChange={(event) => setSignInEmail(event.target.value)}
                    required
                    className="w-full rounded-xl border border-[#d7d5eb] bg-white px-4 py-3 text-sm leading-relaxed text-[#08070B] shadow-sm transition focus:border-[#1B0986] focus:outline-none focus:ring-2 focus:ring-[#1B0986]/25"
                  />
                </div>
                <div className="space-y-2">
                  <label htmlFor="dialog-password" className="text-xs font-medium uppercase tracking-[0.2em] text-[#1F1E28]/70">
                    Password
                  </label>
                  <input
                    id="dialog-password"
                    type="password"
                    value={signInPassword}
                    autoComplete="current-password"
                    onChange={(event) => setSignInPassword(event.target.value)}
                    required
                    className="w-full rounded-xl border border-[#d7d5eb] bg-white px-4 py-3 text-sm leading-relaxed text-[#08070B] shadow-sm transition focus:border-[#1B0986] focus:outline-none focus:ring-2 focus:ring-[#1B0986]/25"
                  />
                </div>
                <Button
                  type="submit"
                  disabled={signInLoading || !supabase}
                  className="w-full rounded-xl bg-[#08070B] py-3 text-sm font-semibold text-white shadow-[0_16px_36px_-20px_rgba(15,11,56,0.65)] transition hover:bg-[#111015]"
                >
                  {signInLoading ? "Signing in…" : supabase ? "Sign in" : "Configure Supabase"}
                </Button>
              </form>
              <p className="text-xs text-[#1F1E28]/60">
                Problems accessing your account?{" "}
                <a href="mailto:contact@concrete-security.com" className="font-medium text-[#1B0986] hover:underline">
                  Contact support
                </a>
                .
              </p>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
