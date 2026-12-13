import AuthCard from "@/components/AuthCard";
import { clerkOn } from "@/lib/clerk";
import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";
export default function SignUpPage() { if (!clerkOn()) redirect("/login"); return <AuthCard mode="up" />; }
