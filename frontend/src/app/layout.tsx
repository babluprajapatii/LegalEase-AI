import '../styles/global.css';
import '../styles/verdant-editorial.css';
import { AuthProvider } from '../lib/auth-context';
import AppShell from '../components/AppShell';

export const metadata = {
  title: 'LegalEase-AI — AI-Powered Legal Document Assistant',
  description:
    'Upload and understand your legal documents with AI-powered analysis. LegalEase-AI reads contracts, leases, and agreements, then explains them in plain language.',
  openGraph: {
    title: 'LegalEase-AI — Understand before you sign',
    description:
      'Educational legal document comprehension: plain-language summaries, clause highlights, source citations, and grounded Q&A.',
    type: 'website',
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&family=JetBrains+Mono:wght@500&family=Playfair+Display:wght@700&family=Source+Serif+4:ital,wght@0,400;1,400&display=swap"
          rel="stylesheet"
        />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
      </head>
      <body>
        <a href="#main-content" className="ve-skip-link">
          Skip to main content
        </a>
        <AuthProvider>
          <AppShell>{children}</AppShell>
        </AuthProvider>
      </body>
    </html>
  );
}
