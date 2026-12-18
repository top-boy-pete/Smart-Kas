import { apiRequest } from "./api.js";
import { createMerchantDocumentDownloadUrl, isMerchantCloudinaryPublicId } from "./cloudinary.js";

export async function loadStaffRoles(userId) {
  return apiRequest("staff/roles");
}

export async function loadAdminAccounts() {
  return apiRequest("admin/accounts");
}

export async function setAdminAccountStatus(userId, status, reason) {
  return apiRequest("admin/account-status", {
    method: "POST",
    body: { userId, status, reason },
  });
}

export async function loadAdminOrders() {
  return apiRequest("admin/orders");
}

export async function loadAdminShipments() {
  return apiRequest("admin/shipments");
}

export async function updateAdminShipmentStatus(shipmentId, status, reason, carrier, trackingReference) {
  return apiRequest("admin/shipment-status", {
    method: "POST",
    body: { shipmentId, status, reason, carrier, trackingReference },
  });
}

export async function loadAdminCatalogOffers() {
  return apiRequest("admin/catalog-offers");
}

export async function moderateAdminOffer(offerId, active, reason) {
  return apiRequest("admin/catalog-moderation", {
    method: "POST",
    body: { offerId, active, reason },
  });
}

export async function loadMerchantApplications() {
  const rows = await apiRequest("admin/merchant-applications");
  return Promise.all(rows.map(async row => {
    const [identityDocumentUrl, businessDocumentUrl] = await Promise.all([
      row.identity_document_path
        ? createMerchantDocumentDownloadUrl(row.identity_document_path, row.identity_document_asset_id)
        : null,
      row.business_document_path
        ? createMerchantDocumentDownloadUrl(row.business_document_path, row.business_document_asset_id)
        : null,
    ]);
    return { ...row, identity_document_url: identityDocumentUrl, business_document_url: businessDocumentUrl };
  }));
}

export async function setMerchantReviewCheck(userId, checkKey, complete, notes = "") {
  return apiRequest("admin/merchant-review-check", {
    method: "POST",
    body: { userId, checkKey, complete, notes },
  });
}

export async function reviewMerchantApplication(userId, decision, reason = "") {
  return apiRequest("admin/merchant-decision", {
    method: "POST",
    body: { userId, decision, reason },
  });
}

export async function loadComplaints() {
  return apiRequest("admin/complaints");
}

export async function updateComplaint(id, status, priority, claimForSelf, note) {
  return apiRequest("admin/complaints/update", {
    method: "POST",
    body: { id, status, priority, claimForSelf, note },
  });
}

export async function loadFinancialApprovals() {
  return apiRequest("admin/financial-approvals");
}

export async function submitFinancialApproval(actionType, reference, amountMinorUnits, reason) {
  return apiRequest("admin/financial-approval", {
    method: "POST",
    body: { actionType, reference, amountMinorUnits, reason },
  });
}

export async function reviewFinancialApproval(id, decision, reason) {
  return apiRequest("admin/financial-approval/review", {
    method: "POST",
    body: { id, decision, reason },
  });
}

export async function loadAuditEvents() {
  return apiRequest("admin/audit-events");
}
