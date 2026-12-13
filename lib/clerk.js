// Accounts are on when both Clerk keys are present. Otherwise only the shared team password protects the site.
export const clerkOn = () => !!(process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY && process.env.CLERK_SECRET_KEY);
