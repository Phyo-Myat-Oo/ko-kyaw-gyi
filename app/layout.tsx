import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Pwal Kya Mal — Myanmar Futsal Matchmaking",
  description: "Find futsal matches, players, teams and verified venues across Yangon.",
  openGraph: {
    title: "Pwal Kya Mal — Find Your Next Match",
    description: "Myanmar's futsal matchmaking community. Find a game, fill your squad, and get on the court.",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "Pwal Kya Mal — Find Your Next Match",
    description: "Find futsal matches, teams and venues across Yangon.",
  },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="my">
      <body>{children}</body>
    </html>
  );
}
