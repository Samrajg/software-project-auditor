import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Software Project Auditor",
  description: "Upload, extract, and inspect software project archives",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="h-full">
      <body className="min-h-full flex flex-col bg-white text-black">
        {children}
      </body>
    </html>
  );
}
