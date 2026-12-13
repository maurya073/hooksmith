"use client";
import { useClerk } from "@clerk/nextjs";

export default function ClerkSignOut() {
  const { signOut } = useClerk();
  return <button type="button" onClick={() => signOut({ redirectUrl: "/login" })}>Sign out</button>;
}
