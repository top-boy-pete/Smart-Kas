import { apiRequest } from "./api.js";
import { normalizeCreditReadinessProfile } from "./merchant-credit-profile-utils.js";

export {
  buildFinancialStatementCsv, getFinancialDateRange, getNigeriaDateKey,
  merchantExpenseCategories, summarizeFinancialActivity,
} from "./merchant-finance-utils.js";

export async function loadMerchantFinancialActivity(startDate, endDate) {
  const rows = await apiRequest(`merchant/financial?startDate=${encodeURIComponent(startDate)}&endDate=${encodeURIComponent(endDate)}`);
  return rows.map(activity => ({
    id: activity.activity_id,
    type: activity.activity_type,
    date: activity.transaction_date,
    occurredAt: activity.occurred_at,
    reference: activity.reference || "",
    description: activity.description,
    amount: Number(activity.amount_minor_units) / 100,
    status: activity.status,
  })).sort((a, b) => new Date(b.occurredAt) - new Date(a.occurredAt));
}

function amountToMinorUnits(amount) {
  const parsedAmount = Number(amount);
  const amountMinorUnits = Math.round(parsedAmount * 100);
  if (!Number.isSafeInteger(amountMinorUnits) || amountMinorUnits <= 0 || amountMinorUnits > 1000000000000) {
    throw new Error("Enter an amount greater than zero and within the supported limit.");
  }
  if (Math.abs(parsedAmount * 100 - amountMinorUnits) > 0.000001) {
    throw new Error("Enter an amount with no more than two decimal places.");
  }
  return amountMinorUnits;
}

export async function addMerchantExpense({ category, description, amount, date }) {
  const amountMinorUnits = amountToMinorUnits(amount);
  return apiRequest("merchant/financial/expense", {
    method: "POST",
    body: { category, description: description.trim(), amountMinorUnits, date },
  });
}

export async function addMerchantBusinessActivity({
  type, description, amount, date, counterparty = "", reference = "",
}) {
  const amountMinorUnits = amountToMinorUnits(amount);
  return apiRequest("merchant/financial/business-activity", {
    method: "POST",
    body: {
      type, description: description.trim(), amountMinorUnits, date,
      counterparty: counterparty.trim() || null, reference: reference.trim() || null,
    },
  });
}

export async function loadMerchantFinancialOrderItems(suborderId) {
  const data = await apiRequest(`merchant/financial/order-items?id=${encodeURIComponent(suborderId)}`);
  return data.map(item => ({
    name: item.product_name,
    quantity: Number(item.quantity),
    unitPrice: Number(item.unit_price_minor_units) / 100,
    total: Number(item.line_total_minor_units) / 100,
  }));
}

export async function loadMerchantCreditReadinessProfile() {
  const data = await apiRequest("merchant/credit-readiness");
  return normalizeCreditReadinessProfile(data);
}
