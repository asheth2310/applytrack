import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Applytrack: accessible job application tracker",
  description: "Track job applications from saved to offer. Keyboard, screen-reader and mobile friendly.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#111418" },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <a className="skip-link" href="#main">
          Skip to main content
        </a>
        <header className="site-header">
          <p className="brand">
            <span aria-hidden="true">◆</span> Applytrack
          </p>
        </header>
        <main id="main" tabIndex={-1}>
          {children}
        </main>
        <footer className="site-footer">
          <p>Built to WCAG 2.1 AA. Works with keyboard, screen readers and phones.</p>
        </footer>
      </body>
    </html>
  );
}
