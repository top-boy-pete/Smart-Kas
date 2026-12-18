import assert from "node:assert/strict";
import test from "node:test";
import { mapCustomerOrders } from "./customer-orders.js";

test("customer order mapping reports the least-progressed merchant shipment", () => {
  const [order] = mapCustomerOrders([{
    reference: "KA-1001",
    status: "processing",
    created_at: "2026-12-17T10:00:00.000Z",
    updated_at: "2026-12-17T10:15:00.000Z",
    area: "Masaka North",
    items: [{
      product_id: "offer-1",
      name: "Rice",
      category: "Grains",
      quantity: 2,
      unit_price_minor_units: "125000",
    }],
    suborders: [
      { merchant: "Trader A", status: "at_hub", shipment_status: "quality_checked" },
      { merchant: "Trader B", status: "at_hub", shipment_status: "dispatched" },
    ],
  }]);

  assert.equal(order.id, "KA-1001");
  assert.equal(order.status, 1);
  assert.equal(order.statusLabel, "Quality check at the hub");
  assert.equal(order.items[0].price, 1250);
  assert.equal(order.items[0].quantity, 2);
  assert.deepEqual(order.suborders.map(item => item.merchant), ["Trader A", "Trader B"]);
});

test("customer order mapping covers waiting, delivery exceptions, and completed orders", () => {
  const orders = mapCustomerOrders([
    {
      reference: "KA-1002",
      status: "paid",
      created_at: "2026-12-17T10:00:00.000Z",
      updated_at: "2026-12-17T10:00:00.000Z",
      items: [],
      suborders: [{ merchant: "Trader A", status: "awaiting_merchant", shipment_status: null }],
    },
    {
      reference: "KA-1003",
      status: "processing",
      created_at: "2026-12-17T10:00:00.000Z",
      updated_at: "2026-12-17T10:00:00.000Z",
      items: [],
      suborders: [{ merchant: "Trader A", status: "at_hub", shipment_status: "delivery_failed" }],
    },
    {
      reference: "KA-1004",
      status: "fulfilled",
      created_at: "2026-12-17T10:00:00.000Z",
      updated_at: "2026-12-17T10:00:00.000Z",
      items: [],
      suborders: [{ merchant: "Trader A", status: "delivered", shipment_status: "delivered" }],
    },
  ]);

  assert.equal(orders[0].statusLabel, "Awaiting trader");
  assert.equal(orders[1].statusLabel, "Delivery attempt needs attention");
  assert.equal(orders[2].status, 3);
  assert.equal(orders[2].statusLabel, "Delivered");
});
