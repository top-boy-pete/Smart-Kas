import { apiRequest } from "./api.js";

const shipmentProgress = {
  at_hub: 1,
  quality_checked: 1,
  dispatched: 2,
  delivery_failed: 2,
  delivered: 3,
};

function suborderProgress(suborder) {
  if (suborder.status === "delivered") return 3;
  return shipmentProgress[suborder.shipment_status]
    ?? (suborder.status === "at_hub" ? 1 : 0);
}

function orderStatusLabel(status, suborders, progress) {
  if (status === "pending_payment") return "Payment pending";
  if (status === "refunded") return "Refunded";
  if (status === "partially_refunded") return "Partially refunded";
  if (status === "fulfilled" || (suborders.length && suborders.every(item => suborderProgress(item) === 3))) return "Delivered";
  if (suborders.some(item => item.shipment_status === "delivery_failed")) return "Delivery attempt needs attention";
  if (progress >= 2) return "On the way";
  if (progress === 1) return "Quality check at the hub";
  if (suborders.some(item => item.status === "preparing")) return "Being prepared";
  if (suborders.some(item => item.status === "accepted")) return "Accepted by trader";
  if (suborders.some(item => item.status === "awaiting_merchant")) return "Awaiting trader";
  return "Order received";
}

export function mapCustomerOrders(rows) {
  return rows.map(order => {
    const suborders = order.suborders || [];
    const progress = order.status === "fulfilled"
      ? 3
      : suborders.length ? Math.min(...suborders.map(suborderProgress)) : 0;
    return {
      id: order.reference,
      reference: order.reference,
      status: progress,
      statusLabel: orderStatusLabel(order.status, suborders, progress),
      createdAt: order.created_at,
      updatedAt: new Intl.DateTimeFormat("en-NG", {
        dateStyle: "medium",
        timeStyle: "short",
      }).format(new Date(order.updated_at)),
      area: order.area || "",
      items: order.items.map(item => ({
        productId: item.product_id,
        name: item.name,
        category: item.category || "",
        quantity: item.quantity,
        price: Number(item.unit_price_minor_units) / 100,
      })),
      suborders: suborders.map(suborder => ({
        merchant: suborder.merchant,
        status: suborder.status,
        shipmentStatus: suborder.shipment_status,
      })),
    };
  });
}

export async function loadCustomerOrders() {
  return mapCustomerOrders(await apiRequest("customer/orders"));
}
