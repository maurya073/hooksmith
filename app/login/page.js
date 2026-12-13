import AuthCard from "@/components/AuthCard";
import { clerkOn } from "@/lib/clerk";
import TeamOnly from "@/components/TeamOnly";

export const dynamic = "force-dynamic";
export default function Login() { return clerkOn() ? <AuthCard mode="in" /> : <TeamOnly />; }
