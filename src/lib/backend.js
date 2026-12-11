import { apiRequest } from "./api.js";

export async function loadAccountProfile() {
  const { account } = await apiRequest("auth");
  if (!account) throw new Error("Your session is no longer active. Sign in again.");
  return account;
}
