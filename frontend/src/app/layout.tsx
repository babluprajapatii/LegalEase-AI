import localFont from 'next/font/local';
import '../styles/global.css';
import '../styles/verdant-editorial.css';
import { AuthProvider } from '../lib/auth-context';
import AppShell from '../components/AppShell';

const inter = localFont({
  src: './fonts/inter-latin.woff2',
  weight: '400 700',
  style: 'normal',
  display: 'swap',
  variable: '--font-inter',
  adjustFontFallback: 'Arial',
});

const playfairDisplay = localFont({
  src: './fonts/playfair-display-700-latin.woff2',
  weight: '700',
  style: 'normal',
  display: 'swap',
  variable: '--font-playfair-display',
  adjustFontFallback: 'Times New Roman',
});

const sourceSerif4 = localFont({
  src: [
    { path: './fonts/source-serif-4-latin.woff2', weight: '400', style: 'normal' },
    { path: './fonts/source-serif-4-italic-latin.woff2', weight: '400', style: 'italic' },
  ],
  display: 'swap',
  variable: '--font-source-serif-4',
  adjustFontFallback: 'Times New Roman',
});

const jetbrainsMono = localFont({
  src: './fonts/jetbrains-mono-500-latin.woff2',
  weight: '500',
  style: 'normal',
  display: 'swap',
  variable: '--font-jetbrains-mono',
  adjustFontFallback: false,
});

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
  const fontVars = `${inter.variable} ${playfairDisplay.variable} ${sourceSerif4.variable} ${jetbrainsMono.variable}`;
  return (
    <html lang="en" className={fontVars}>
      <head>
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
