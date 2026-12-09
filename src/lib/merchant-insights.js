import { apiRequest } from "./api.js";

export async function loadMerchantInsights() {
  const data = await apiRequest("merchant/insights");
  return data.map(row => ({
    offerId: row.offer_id,
    productId: row.product_id,
    name: row.product_name,
    category: row.category_name || "Uncategorized",
    unit: row.product_unit,
    size: row.product_size,
    price: Number(row.current_price_minor_units) / 100,
    stock: row.available_quantity,
    units7d: Number(row.units_ordered_7d),
    units30d: Number(row.units_ordered_30d),
    orders30d: Number(row.orders_30d),
    gross30d: Number(row.gross_sales_minor_units_30d) / 100,
    comparisonCount: Number(row.comparison_count),
    comparisonMin: row.comparison_min_minor_units == null ? null : Number(row.comparison_min_minor_units) / 100,
    comparisonMedian: row.comparison_median_minor_units == null ? null : Number(row.comparison_median_minor_units) / 100,
    comparisonMax: row.comparison_max_minor_units == null ? null : Number(row.comparison_max_minor_units) / 100,
  }));
}

export async function loadMerchantQuestions() {
  const data = await apiRequest("merchant/questions");
  return data.map(row => ({
    id: row.question_id,
    offerId: row.offer_id,
    productName: row.product_name,
    question: row.question,
    answer: row.answer || "",
    status: row.status,
    createdAt: row.created_at,
    answeredAt: row.answered_at,
  }));
}

export async function askMerchantQuestion(offerId, question) {
  await apiRequest("merchant/questions", {
    method: "POST",
    body: { offerId, question: question.trim() },
  });
}

export async function answerMerchantQuestion(questionId, answer) {
  await apiRequest("merchant/questions/answer", {
    method: "POST",
    body: { questionId, answer: answer.trim() },
  });
}

export async function loadCustomerMerchantQuestions() {
  const data = await apiRequest("customer/questions");
  return data.map(row => ({
    id: row.question_id,
    productName: row.product_name,
    question: row.question,
    answer: row.answer || "",
    status: row.status,
    createdAt: row.created_at,
    answeredAt: row.answered_at,
  }));
}
