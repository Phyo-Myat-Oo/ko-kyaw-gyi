import type { Metadata } from "next";
import "@fontsource-variable/dm-sans";
import "@fontsource/padauk/400.css";
import "@fontsource/padauk/700.css";
import "./globals.css";
import { AppLanguageProvider } from "@/lib/use-app-language";

export const metadata: Metadata = {
  title: "Ko Kyaw Gyi — Myanmar Futsal Matchmaking",
  description: "Find futsal matches, players, teams and verified venues across Yangon.",
  openGraph: {
    title: "Ko Kyaw Gyi — Find Your Next Match",
    description: "Myanmar's futsal matchmaking community. Find a game, fill your squad, and get on the court.",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "Ko Kyaw Gyi — Find Your Next Match",
    description: "Find futsal matches, teams and venues across Yangon.",
  },
};

export default function RootLayout({ children, modal }: Readonly<{ children: React.ReactNode; modal: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>
        <a className="skip-link" data-skip-link href="#main-content">Skip to main content</a>
        <AppLanguageProvider>{children}{modal}</AppLanguageProvider>
      </body>
    </html>
  );
}
