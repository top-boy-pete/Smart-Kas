import assert from "node:assert/strict";
import test from "node:test";
import {
  canTransitionShipmentStatus, getShipmentStatusOptions, hasStaffRole, isValidAdminAccountStatus,
} from "./admin-workflow-utils.js";

test("technical control grants staff-section access while ordinary roles remain scoped", () => {
  assert.equal(hasStaffRole(["technical_control"], "finance_approver"), true);
  assert.equal(hasStaffRole(["support_agent"], "support_agent"), true);
  assert.equal(hasStaffRole(["support_agent"], "account_manager"), false);
});

test("shipment transitions follow the supported operations lifecycle", () => {
  assert.equal(canTransitionShipmentStatus("awaiting_collection", "at_hub"), true);
  assert.equal(canTransitionShipmentStatus("at_hub", "quality_checked"), true);
  assert.equal(canTransitionShipmentStatus("quality_checked", "dispatched"), true);
  assert.equal(canTransitionShipmentStatus("dispatched", "delivery_failed"), true);
  assert.equal(canTransitionShipmentStatus("delivery_failed", "dispatched"), true);
  assert.deepEqual(getShipmentStatusOptions("dispatched"), ["delivery_failed"]);
  assert.equal(canTransitionShipmentStatus("dispatched", "delivered"), false);
  assert.equal(canTransitionShipmentStatus("delivered", "dispatched"), false);
  assert.equal(canTransitionShipmentStatus("awaiting_collection", "delivered"), false);
});

test("account status controls accept only active or suspended", () => {
  assert.equal(isValidAdminAccountStatus("active"), true);
  assert.equal(isValidAdminAccountStatus("suspended"), true);
  assert.equal(isValidAdminAccountStatus("deleted"), false);
  assert.equal(isValidAdminAccountStatus("staff"), false);
});