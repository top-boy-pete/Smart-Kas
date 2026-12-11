export function mapAuditEvent(row) {
  return {
    id: row.id,
    area: row.area,
    actor_user_id: row.actorUserId,
    actor_role: row.actorRole,
    action: row.action,
    entity_type: row.entityType,
    entity_id: row.entityId,
    details: row.details,
    created_at: row.createdAt,
  };
}

export function prioritizeMerchantQuestions(rows) {
  const statusOrder = { open: 0, answered: 1, closed: 2 };
  return [...rows].sort((a, b) => (statusOrder[a.status] ?? 2) - (statusOrder[b.status] ?? 2) || b.createdAt - a.createdAt);
}

export function summarizeMerchantSales(lines, since7) {
  const activeQuantity = line => BigInt(Math.max(line.quantityRequested - line.quantityCancelled, 0));
  const units7d = lines.reduce((sum, line) => (
    line.masterOrder.createdAt >= since7 ? sum + activeQuantity(line) : sum
  ), 0n);
  const units30d = lines.reduce((sum, line) => sum + activeQuantity(line), 0n);
  const gross30d = lines.reduce((sum, line) => (
    sum + line.unitPriceMinorUnits * activeQuantity(line)
  ), 0n);
  const orderCount = new Set(lines.map(line => line.masterOrderId)).size;
  return { units7d, units30d, gross30d, orderCount };
}
