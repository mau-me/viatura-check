import type { Metadata, Viewport } from "next";
import { Barlow, Barlow_Semi_Condensed } from "next/font/google";
import { ThemeProvider } from "next-themes";
import { cn } from "@/lib/utils";
import { Toaster } from "@/components/ui/sonner";
import { SessionProvider } from "@/components/app/SessionProvider";
import "./globals.css";

const barlow = Barlow({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-barlow",
  display: "swap",
});
const barlowSemiCondensed = Barlow_Semi_Condensed({
  subsets: ["latin"],
  weight: ["500", "600", "700"],
  variable: "--font-barlow-semi-condensed",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Controle de Viatura",
  description: "Checklist de carga e devolução de viatura",
  manifest: "/manifest.json",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "Viatura",
  },
  icons: {
    icon: [{ url: "/brasao_cipe_polo_sem_fundo.png", sizes: "any", type: "image/png" }],
    apple: [{ url: "/brasao_cipe_polo_sem_fundo.png", sizes: "any", type: "image/png" }],
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#1f4d33" },
    { media: "(prefers-color-scheme: dark)", color: "#141a15" },
  ],
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="pt-BR" suppressHydrationWarning>
      <body
        className={cn(
          "min-h-dvh font-sans antialiased",
          barlow.variable,
          barlowSemiCondensed.variable
        )}
      >
        <div aria-hidden className="marpat-fundo pointer-events-none fixed inset-0 -z-10" />
        <ThemeProvider
          attribute="class"
          defaultTheme="system"
          enableSystem
          disableTransitionOnChange
        >
          <SessionProvider>
            {children}
            <Toaster position="bottom-center" />
          </SessionProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
