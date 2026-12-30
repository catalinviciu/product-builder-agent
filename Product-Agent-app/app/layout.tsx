import type { Metadata } from "next";
import { preload } from "react-dom";
import { ThemeProvider } from "next-themes";
import { ThemePreferenceProvider } from "./lib/ThemePreferenceContext";
import { TimeBasedTheme } from "./components/TimeBasedTheme";
import "./fonts.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "Product Agent",
  description: "Real-time product strategy extraction dashboard",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  // Starts loading the main font before the browser has read the styles
  preload("/fonts/dm-sans-latin.woff2", { as: "font", type: "font/woff2", crossOrigin: "anonymous" });

  return (
    <html lang="en" suppressHydrationWarning>
      <body className="font-sans antialiased">
        <ThemeProvider attribute="class" defaultTheme="dark" disableTransitionOnChange>
          <ThemePreferenceProvider>
            <TimeBasedTheme />
            {children}
          </ThemePreferenceProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
