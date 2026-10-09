import type { Metadata, Viewport } from "next";
import "./globals.css";
import { ThemeProvider } from "@/components/layout/theme";
import { PwaRegister } from "@/components/layout/pwa-register";
import { themeBootstrapScript, type ThemeMode } from "@/lib/theme-bootstrap";
import { ToastProvider } from "@/components/ui/toast";
import { OfflineProvider } from "@/components/offline/offline-provider";
import { readThemePreference } from "@/server/services/theme-preference";

export const metadata: Metadata = {
  title: { default: "TaskTreker", template: "%s · TaskTreker" },
  description: "Трекер задач для вайбкодера-фрилансера: задача = готовый промпт для ИИ-агента",
  manifest: "/manifest.webmanifest",
  icons: {
    icon: [
      { url: "/icons/icon.svg", type: "image/svg+xml" },
      // PNG-дубли для браузеров/ленчеров без SVG-фавикона (см. npm run icons:gen).
      { url: "/icons/icon-192.png", type: "image/png", sizes: "192x192" },
    ],
    apple: "/icons/apple-touch-icon.png",
  },
  appleWebApp: { capable: true, title: "TaskTreker", statusBarStyle: "default" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#0b0f17",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // Тема нужна и на /login, поэтому читаем настройку напрямую, без сессии.
  const theme: ThemeMode = await readThemePreference();

  return (
    <html lang="ru" suppressHydrationWarning>
      <head>
        {/* Тема применяется до первой отрисовки, чтобы не было вспышки. */}
        <script dangerouslySetInnerHTML={{ __html: themeBootstrapScript(theme) }} />
      </head>
      <body className="font-sans antialiased">
        <ThemeProvider initialTheme={theme}>
          <ToastProvider>
            <OfflineProvider>
              <PwaRegister />
              {children}
            </OfflineProvider>
          </ToastProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}