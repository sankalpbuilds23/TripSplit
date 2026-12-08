import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "TripSplit — Collaborative Group Trip Planner & Smart Expense Settlement",
  description:
    "Plan multi-stop trips with varied travel modes, track shared expenses with deterministic late-joiner fairness rules, and settle debts with minimal transfers.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full flex flex-col bg-slate-50 text-slate-900">
        {children}
      </body>
    </html>
  );
}
