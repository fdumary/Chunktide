import type { Metadata } from "next";
import { AppStateProvider } from "@/components/app-state";
import "./globals.css";

export const metadata: Metadata = {
  title: "Chunktide",
  description: "Read academic texts one clear block at a time.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>
        <AppStateProvider>{children}</AppStateProvider>
      </body>
    </html>
  );
}
