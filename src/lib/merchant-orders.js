import { apiRequest } from "./api.js";

export async function loadMerchantOrders() {
  const data = await apiRequest("merchant/orders");
  return data.map(order => ({
    id: order.suborder_id,
    reference: order.public_reference,
    status: order.status,
    subtotal: Number(order.subtotal_minor_units) / 100,
    deliveryFee: Number(order.delivery_fee_minor_units) / 100,
    createdAt: order.created_at,
    acceptedAt: order.accepted_at,
    area: order.delivery_area || "",
    landmark: order.delivery_landmark || "",
    items: (order.line_items || []).map(item => ({
      name: item.name,
      quantity: item.quantity_requested,
      acceptedQuantity: item.quantity_accepted,
      price: Number(item.unit_price_minor_units) / 100,
    })),
    shipmentStatus: order.shipment_status,
    handoffNote: order.merchant_handoff_note || "",
  }));
}

export async function updateMerchantOrderStatus(orderId, status, handoffNote = "") {
  await apiRequest("merchant/orders/update", {
    method: "POST",
    body: { orderId, status, handoffNote: handoffNote.trim() || null },
  });
}

export async function loadMerchantPayouts() {
  const data = await apiRequest("merchant/payouts");
  return data.map(payout => ({
    id: payout.payout_id,
    amount: Number(payout.amount_minor_units) / 100,
    status: payout.status,
    reference: payout.payout_reference || "",
    periodStart: payout.period_start,
    periodEnd: payout.period_end,
    failureReason: payout.failure_reason || "",
    createdAt: payout.created_at,
    paidAt: payout.paid_at,
  }));
}
