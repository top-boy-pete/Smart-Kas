import assert from "node:assert/strict";
import test from "node:test";
import {
  mapAuditEvent, prioritizeMerchantQuestions, summarizeMerchantSales,
} from "./legacy-parity-utils.js";

test("audit event mapping preserves the legacy snake_case API contract", () => {
  assert.deepEqual(mapAuditEvent({
    id: "event-1",
    area: "complaints",
    actorUserId: "user-1",
    actorRole: "support_agent",
    action: "complaint_updated",
    entityType: "complaint",
    entityId: "case-1",
    details: { status: "resolved" },
    createdAt: new Date("2026-12-09T12:00:00.000Z"),
  }), {
    id: "event-1",
    area: "complaints",
    actor_user_id: "user-1",
    actor_role: "support_agent",
    action: "complaint_updated",
    entity_type: "complaint",
    entity_id: "case-1",
    details: { status: "resolved" },
    created_at: new Date("2026-12-09T12:00:00.000Z"),
  });
});

test("merchant questions sort open-first, then by newest within each status", () => {
  const rows = [
    { id: "answered-new", status: "answered", createdAt: new Date("2026-12-09T12:00:00Z") },
    { id: "open-old", status: "open", createdAt: new Date("2026-12-08T12:00:00Z") },
    { id: "open-new", status: "open", createdAt: new Date("2026-12-09T11:00:00Z") },
    { id: "closed", status: "closed", createdAt: new Date("2026-12-09T13:00:00Z") },
  ];

  assert.deepEqual(prioritizeMerchantQuestions(rows).map(row => row.id), [
    "open-new", "open-old", "answered-new", "closed",
  ]);
  assert.equal(rows[0].id, "answered-new");
});

test("merchant sales exclude cancelled units and retain integer precision", () => {
  const since7 = new Date("2026-12-02T00:00:00Z");
  const sales = summarizeMerchantSales([
    {
      masterOrderId: "order-1",
      masterOrder: { createdAt: new Date("2026-12-09T12:00:00Z") },
      quantityRequested: 5,
      quantityCancelled: 2,
      unitPriceMinorUnits: 9007199254740993n,
    },
    {
      masterOrderId: "order-2",
      masterOrder: { createdAt: new Date("2026-11-30T12:00:00Z") },
      quantityRequested: 4,
      quantityCancelled: 1,
      unitPriceMinorUnits: 2000n,
    },
    {
      masterOrderId: "order-3",
      masterOrder: { createdAt: new Date("2026-12-09T12:00:00Z") },
      quantityRequested: 2,
      quantityCancelled: 2,
      unitPriceMinorUnits: 500n,
    },
  ], since7);

  assert.equal(sales.units7d, 3n);
  assert.equal(sales.units30d, 6n);
  assert.equal(sales.gross30d, 27021597764228979n);
  assert.equal(sales.orderCount, 3);
});
