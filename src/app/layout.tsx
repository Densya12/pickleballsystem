import type { Metadata, Viewport } from "next";
import { Inter, Space_Grotesk } from "next/font/google";
import { Suspense } from "react";
import { LocaleRoot } from "@/components/i18n/LocaleRoot";
import { SIDEBAR_SCRIPT } from "@/components/shell/sidebar-state";
import { ThemeSync } from "@/components/theme/ThemeSync";
import { APP_NAME } from "@/lib/brand";
import { en } from "@/lib/i18n/dictionary";
import { HTML_LANG_SCRIPT } from "@/lib/i18n/locale";
import { THEME_COLORS, THEME_SCRIPT } from "@/lib/theme/theme";
import "./globals.css";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
  display: "swap",
});

// latin-ext as well: the Wordmark's dotless ı (U+0131) must never fall back to another font.
const spaceGrotesk = Space_Grotesk({
  variable: "--font-space-grotesk",
  subsets: ["latin", "latin-ext"],
  weight: ["600"],
  display: "swap",
});

// Pages set only their own title; the template adds " · Pilaball" (D21).
export const metadata: Metadata = {
  title: { default: APP_NAME, template: `%s · ${APP_NAME}` },
  description: en.common.appDescription,
  applicationName: APP_NAME,
};

export const viewport: Viewport = {
  // D34: the page color of each theme. With an explicit Light or Dark choice,
  // ThemeSync sets both to that theme's color.
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: THEME_COLORS.light },
    { media: "(prefers-color-scheme: dark)", color: THEME_COLORS.dark },
  ],
  colorScheme: "light dark",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

/**
 * The layout stays static: the language cookie is read inside <Suspense>
 * (LocaleRoot), and inline scripts set <html lang> (D20), <html data-theme>
 * (D34, from localStorage) and the laptop sidebar's collapsed state (section G)
 * before the first paint. There is no CSP, so the scripts need no nonce. See node_modules/next/dist/docs/01-app/02-guides/preventing-flash-before-hydration.md.
 */
export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" suppressHydrationWarning className={`${inter.variable} ${spaceGrotesk.variable} h-full antialiased`}>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
        <script dangerouslySetInnerHTML={{ __html: HTML_LANG_SCRIPT }} />
        <script dangerouslySetInnerHTML={{ __html: SIDEBAR_SCRIPT }} />
      </head>
      <body className="min-h-full">
        <ThemeSync />
        <Suspense fallback={<div className="min-h-dvh bg-page" />}>
          <LocaleRoot>{children}</LocaleRoot>
        </Suspense>
      </body>
    </html>
  );
}
