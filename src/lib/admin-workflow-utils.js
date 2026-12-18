const shipmentTransitions = {
  awaiting_collection: ["at_hub"],
  at_hub: ["quality_checked"],
  quality_checked: ["dispatched"],
  dispatched: ["delivery_failed"],
  delivery_failed: ["dispatched"],
};

export function hasStaffRole(roles, role) {
  return roles.includes("technical_control") || roles.includes(role);
}

export function canTransitionShipmentStatus(currentStatus, nextStatus) {
  return shipmentTransitions[currentStatus]?.includes(nextStatus) ?? false;
}

export function getShipmentStatusOptions(currentStatus) {
  return shipmentTransitions[currentStatus] || [];
}

export function isValidAdminAccountStatus(status) {
  return status === "active" || status === "suspended";
}