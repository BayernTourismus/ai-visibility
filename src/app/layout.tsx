import type { Metadata } from 'next';
import './globals.css';
import './setup.css';
export const metadata: Metadata = {
  title: 'AI Visibility Observatory',
  description: 'KI-Sichtbarkeit verstehen. Modelle vergleichen und Empfehlungen prüfen.',
  robots: { index: false, follow: false },
};
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="de">
      <body>{children}</body>
    </html>
  );
}
