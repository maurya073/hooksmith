import "./globals.css";
import { ClerkProvider } from "@clerk/nextjs";
import { clerkOn } from "@/lib/clerk";

export const metadata = {
  title: "Hooksmith",
  description: "Reel scripts, sample clips and a posting plan for any small business.",
};

export default function RootLayout({ children }) {
  const page = (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&family=Space+Grotesk:wght@500;700&display=swap" rel="stylesheet" />
      </head>
      <body>{children}</body>
    </html>
  );
  return clerkOn() ? <ClerkProvider signInUrl="/login" signUpUrl="/sign-up" signInFallbackRedirectUrl="/" signUpFallbackRedirectUrl="/">{page}</ClerkProvider> : page;
}
