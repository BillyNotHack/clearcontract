import type React from "react"
import "@/styles/globals.css"
import type { Metadata } from "next"
import { Analytics } from "@vercel/analytics/next"
import { ChunkRecovery } from "@/components/chunk-recovery"
import { ThemeProvider } from "@/components/theme-provider"
import { SupabaseAuthListener } from "@/components/supabase-auth-listener"

export const metadata: Metadata = {
  title: "ClearContract — AI Contract Review in Confidential Enclaves",
  description:
    "Review contracts without breaking privilege. AI analysis in verified enclaves.",
  generator: "ClearContract",
  icons: {
    icon: "/icon.png",
    shortcut: "/favicon.ico",
    apple: "/apple-icon.png",
  },
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body>
        <ThemeProvider attribute="class" forcedTheme="light" enableSystem={false} disableTransitionOnChange>
          <ChunkRecovery />
          <SupabaseAuthListener />
          {children}
        </ThemeProvider>
        <Analytics />
      </body>
    </html>
  )
}
