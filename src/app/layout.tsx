import type { Metadata, Viewport } from "next";
import "./globals.css";
import { Toaster } from "@/components/ui/sonner";
import { BackgroundLayer } from "@/components/layout/background-layer";
import { ThemeProvider } from "@/components/theme/theme-provider";

export const metadata: Metadata = {
  title: "AI Physio",
  description: "AI-powered physiotherapy clinic and rehabilitation platform",
  manifest: "/manifest.webmanifest",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#090D16",
};

const THEME_INIT_SCRIPT = `(function(){try{var t=localStorage.getItem('ai-physio-theme');var c=(t==='light')?'light':'dark';var r=document.documentElement;r.classList.remove('dark','light');r.classList.add(c);r.style.colorScheme=c;}catch(e){document.documentElement.classList.add('dark');}})();`;

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className="dark" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="min-h-screen bg-transparent text-foreground antialiased">
        <ThemeProvider>
          <BackgroundLayer />
          {children}
          <Toaster />
        </ThemeProvider>
      </body>
    </html>
  );
}
