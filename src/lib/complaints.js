import { apiRequest } from "./api.js";

export async function createComplaint(customerId, subject, description) {
  return apiRequest("complaints", {
    method: "POST",
    body: { subject: subject.trim(), description: description.trim() },
  });
}

export async function loadCustomerComplaints(customerId) {
  return apiRequest("complaints");
}
