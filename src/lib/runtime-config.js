export const databaseConfigured = process.env.NEXT_PUBLIC_BACKEND_ENABLED === "true";
export const demoMode = !databaseConfigured
  && process.env.NODE_ENV !== "production"
  && process.env.NEXT_PUBLIC_DEMO_MODE !== "false";
