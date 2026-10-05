import type { Metadata, Viewport } from "next";
import "./globals.css";
import { ThemeProvider } from "@/components/layout/theme";
import { themeBootstrapScript, type ThemeMode } from "@/lib/theme-bootstrap";
import { ToastProvider } from "@/components/ui/toast";
import { readThemePreference } from "@/server/services/theme-preference";

export const metadata: Metadata = {
  title: { default: "TaskTreker", template: "%s · TaskTreker" },
  description: "Трекер задач для вайбкодера-фрилансера: задача = готовый промпт для ИИ-агента",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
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
          <ToastProvider>{children}</ToastProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}