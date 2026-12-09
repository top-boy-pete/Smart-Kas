import { apiRequest } from "./api.js";

export async function loadCustomerCart(userId) {
  return apiRequest("cart");
}

export async function mergeGuestCart(userId, items) {
  return apiRequest("cart/merge", { method: "POST", body: { items } });
}

export async function saveCustomerCart(userId, items) {
  return apiRequest("cart", { method: "PUT", body: { items } });
}
