import { createHash, createHmac, randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { prisma } from "@/src/lib/prisma";
import { getNigeriaDateKey } from "@/src/lib/merchant-finance-utils";
import {
  mapAuditEvent, prioritizeMerchantQuestions, summarizeMerchantSales,
} from "@/src/lib/legacy-parity-utils";
import {
  canTransitionShipmentStatus, isValidAdminAccountStatus,
} from "@/src/lib/admin-workflow-utils";
import {
  assertSameOrigin, requireAccountType, requireStaffRole, requireUser,
} from "@/src/lib/server-auth";

export const runtime = "nodejs";

const merchantPolicyVersion = "merchant-draft-2026-11-10-v1";
const assetPattern = /^[0-9a-f-]{36}\/(product|identity|business)\/[0-9a-f-]{36}$/i;
const staffRoles = [
  "merchant_reviewer", "support_agent", "account_manager", "operations_viewer",
  "catalog_reviewer", "finance_reviewer", "finance_approver", "audit_viewer",
];

function json(body, status = 200) {
  const serialized = JSON.stringify(body, (_key, value) => typeof value === "bigint" ? value.toString() : value);
  return new Response(serialized, {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

function fail(message, status = 400) {
  const error = new Error(message);
  error.status = status;
  throw error;
}

async function requestBody(request) {
  try {
    return await request.json();
  } catch {
    fail("Request body must be valid JSON.");
  }
}

function requireMerchant(user) {
  requireAccountType(user, "merchant");
  if (!user.merchantProfile || user.merchantProfile.verificationStatus !== "verified") {
    fail("Verified merchant account required.", 403);
  }
  return user.merchantProfile;
}

function requireCloudinaryConfig() {
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
  const apiKey = process.env.CLOUDINARY_API_KEY;
  const apiSecret = process.env.CLOUDINARY_API_SECRET;
  if (!cloudName || !apiKey || !apiSecret) fail("Cloudinary server credentials are not configured.", 503);
  return { cloudName, apiKey, apiSecret };
}

function signCloudinary(parameters, apiSecret) {
  const canonical = Object.entries(parameters)
    .filter(([, value]) => value !== "")
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([key, value]) => `${key}=${value}`)
    .join("&");
  return createHash("sha1").update(`${canonical}${apiSecret}`).digest("hex");
}

async function verifyCloudinaryAsset(publicId, assetId, kind, config) {
  const deliveryType = kind === "product" ? "upload" : "authenticated";
  const encodedId = publicId.split("/").map(encodeURIComponent).join("/");
  const response = await fetch(
    `https://api.cloudinary.com/v1_1/${encodeURIComponent(config.cloudName)}/resources/image/${deliveryType}/${encodedId}`,
    {
      headers: {
        Authorization: `Basic ${Buffer.from(`${config.apiKey}:${config.apiSecret}`).toString("base64")}`,
      },
      cache: "no-store",
    },
  );
  const asset = await response.json().catch(() => null);
  if (!response.ok || asset?.asset_id !== assetId || asset?.public_id !== publicId || asset?.type !== deliveryType) {
    fail("Cloudinary could not verify the uploaded asset. Upload the file again and retry.", 422);
  }
}

async function writeAudit(tx, user, area, action, entityType, entityId, details = {}) {
  await tx.auditEvent.create({
    data: {
      area,
      actorUserId: user.id,
      actorRole: user.staffRoles.map(item => item.role).join(",") || user.accountType,
      action,
      entityType,
      entityId,
      details,
    },
  });
}

function mediaPathForKind(publicId, userId, kind) {
  return typeof publicId === "string"
    && assetPattern.test(publicId)
    && publicId.startsWith(`${userId}/${kind}/`);
}

function normalizeCategory(name = "") {
  const value = name.toLowerCase();
  if (value.includes("produce")) return "Produce";
  if (value.includes("grain") || value.includes("rice")) return "Grains";
  if (value.includes("pantry")) return "Pantry";
  if (value.includes("protein") || value.includes("fish") || value.includes("meat")) return "Protein";
  if (value.includes("household")) return "Household";
  return "All items";
}

async function cloudinaryAction(request, user, body) {
  const kind = body.kind;
  const { cloudName, apiKey, apiSecret } = requireCloudinaryConfig();

  if (body.action === "sign-upload") {
    if (!["product", "identity", "business"].includes(kind)) fail("Unsupported merchant asset type.");
    if (kind === "product") requireMerchant(user);
    else requireAccountType(user, "merchant");
    const uploadPreset = kind === "product"
      ? process.env.CLOUDINARY_PRODUCT_UPLOAD_PRESET
      : process.env.CLOUDINARY_DOCUMENT_UPLOAD_PRESET;
    if (!uploadPreset) fail(`The Cloudinary ${kind} upload preset is not configured.`, 503);
    const publicId = `${user.id}/${kind}/${randomUUID()}`;
    const timestamp = Math.floor(Date.now() / 1000);
    const deliveryType = kind === "product" ? "upload" : "authenticated";
    const parameters = {
      overwrite: "false",
      public_id: publicId,
      timestamp: String(timestamp),
      type: deliveryType,
      upload_preset: uploadPreset,
    };
    return {
      apiKey,
      cloudName,
      deliveryType,
      publicId,
      signature: signCloudinary(parameters, apiSecret),
      timestamp,
      uploadPreset,
    };
  }

  if (body.action === "delete-asset") {
    const { publicId } = body;
    if (!["product", "identity", "business"].includes(kind) || !mediaPathForKind(publicId, user.id, kind)) {
      fail("Invalid merchant asset identifier.");
    }
    if (kind === "product") {
      const offer = await prisma.merchantOffer.findFirst({ where: { merchantUserId: user.id, product: { attributes: { path: "$.image_path", equals: publicId } } } });
      if (offer) fail("Remove the photo from the listing before deleting it.", 409);
    } else {
      const application = await prisma.merchantProfile.findUnique({ where: { userId: user.id } });
      if ([application?.identityDocumentPath, application?.businessDocumentPath].includes(publicId)) {
        fail("Replace the verification document before deleting it.", 409);
      }
    }
    const timestamp = Math.floor(Date.now() / 1000);
    const deliveryType = kind === "product" ? "upload" : "authenticated";
    const parameters = { invalidate: "true", public_id: publicId, timestamp: String(timestamp), type: deliveryType };
    const form = new URLSearchParams({
      ...parameters,
      api_key: apiKey,
      signature: signCloudinary(parameters, apiSecret),
    });
    const response = await fetch(`https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/image/destroy`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: form,
    });
    const result = await response.json().catch(() => null);
    if (!response.ok || !["ok", "not found"].includes(result?.result)) {
      fail(result?.error?.message || `Cloudinary asset deletion failed with status ${response.status}.`, 502);
    }
    return { deleted: true };
  }

  if (body.action === "document-download") {
    const publicId = body.publicId;
    const assetId = body.assetId;
    if (typeof assetId !== "string" || typeof publicId !== "string" || !assetPattern.test(publicId)
      || !(publicId.includes("/identity/") || publicId.includes("/business/"))) {
      fail("Invalid verification document reference.");
    }
    const owner = publicId.split("/")[0];
    const application = await prisma.merchantProfile.findUnique({ where: { userId: owner } });
    const referenced = application && [
      [application.identityDocumentPath, application.identityDocumentAssetId],
      [application.businessDocumentPath, application.businessDocumentAssetId],
    ].some(([path, id]) => path === publicId && id === assetId);
    const isOwner = owner === user.id;
    const isReviewer = user.staffRoles.some(item => item.role === "merchant_reviewer");
    if (!referenced || (!isOwner && !isReviewer)) fail("You cannot access this verification document.", 403);
    const timestamp = Math.floor(Date.now() / 1000);
    const expiresAt = timestamp + 300;
    const parameters = { asset_id: assetId, attachment: "true", expires_at: String(expiresAt), timestamp: String(timestamp) };
    const query = new URLSearchParams({
      ...parameters,
      api_key: apiKey,
      signature: signCloudinary(parameters, apiSecret),
    });
    return { url: `https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/asset/download?${query}` };
  }
  fail("Unsupported Cloudinary action.");
}

async function getData(request, path, user) {
  if (path === "catalog") {
    const products = await prisma.product.findMany({
      where: {
        status: "active",
        offers: { some: { isActive: true, availableQuantity: { gt: 0 }, merchant: { verificationStatus: "verified" } } },
      },
      include: {
        category: true,
        offers: {
          where: { isActive: true, availableQuantity: { gt: 0 }, merchant: { verificationStatus: "verified" } },
          include: { merchant: true },
        },
      },
      orderBy: { createdAt: "desc" },
      take: 100,
    });
    return products.flatMap(product => product.offers.map(offer => {
      const attributes = product.attributes || {};
      const variants = product.variantAttributes || {};
      const category = normalizeCategory(product.category?.name);
      return {
        id: offer.id,
        productId: product.id,
        name: product.name,
        category,
        description: product.description || "",
        brand: attributes.brand || "",
        origin: attributes.origin || "",
        specifications: attributes.specifications || "",
        size: variants.size || "",
        condition: product.condition,
        price: Number(offer.priceMinorUnits) / 100,
        unit: variants.unit || attributes.unit || "per item",
        seller: offer.merchant.storeName,
        rating: null,
        note: offer.authenticityNotes || "Verified trader",
        imagePath: attributes.image_path || null,
        stock: offer.availableQuantity,
      };
    }));
  }

  if (path === "staff/roles") return user.staffRoles.map(item => item.role);

  if (path === "cart") {
    requireAccountType(user, "consumer");
    const items = await prisma.customerCartItem.findMany({
      where: { customerId: user.id },
      orderBy: { updatedAt: "desc" },
    });
    return items.map(item => ({ offer_id: item.offerId, quantity: item.quantity }));
  }

  if (path === "complaints") {
    requireAccountType(user, "consumer");
    const rows = await prisma.complaintCase.findMany({
      where: { customerId: user.id },
      select: { id: true, subject: true, status: true, createdAt: true, updatedAt: true },
      orderBy: { createdAt: "desc" },
    });
    return rows.map(row => ({ id: row.id, subject: row.subject, status: row.status, created_at: row.createdAt, updated_at: row.updatedAt }));
  }

  if (path === "customer/orders") {
    requireAccountType(user, "consumer");
    const orders = await prisma.masterOrder.findMany({
      where: { customerId: user.id },
      include: {
        lines: { orderBy: { createdAt: "asc" } },
        suborders: {
          include: {
            merchant: { select: { storeName: true } },
            shipments: { orderBy: { createdAt: "desc" }, take: 1 },
          },
        },
        events: { orderBy: { createdAt: "desc" }, take: 1 },
      },
      orderBy: { createdAt: "desc" },
      take: 100,
    });
    return orders.map(order => ({
      id: order.publicReference,
      reference: order.publicReference,
      status: order.status,
      created_at: order.createdAt,
      updated_at: order.events[0]?.createdAt || order.createdAt,
      area: order.deliveryAddressSnapshot?.area || order.deliveryAddressSnapshot?.address?.area || "",
      items: order.lines.map(line => ({
        product_id: line.offerId,
        name: line.productSnapshot?.name || line.offerSnapshot?.name || "Product",
        category: line.productSnapshot?.category || "",
        quantity: line.quantityRequested,
        unit_price_minor_units: line.unitPriceMinorUnits.toString(),
      })),
      suborders: order.suborders.map(suborder => ({
        merchant: suborder.merchant.storeName,
        status: suborder.status,
        shipment_status: suborder.shipments[0]?.status || null,
      })),
    }));
  }

  if (path === "merchant/products") {
    requireMerchant(user);
    const offers = await prisma.merchantOffer.findMany({
      where: { merchantUserId: user.id },
      include: { product: { include: { category: true } } },
      orderBy: { createdAt: "desc" },
    });
    return offers.map(offer => ({
      offer_id: offer.id,
      product_id: offer.product.id,
      name: offer.product.name,
      category_name: offer.product.category?.name || "",
      description: offer.product.description,
      attributes: offer.product.attributes,
      variant_attributes: offer.product.variantAttributes,
      condition: offer.product.condition,
      image_path: offer.product.attributes?.image_path || null,
      image_asset_id: offer.product.attributes?.image_asset_id || null,
      price_minor_units: offer.priceMinorUnits.toString(),
      available_quantity: offer.availableQuantity,
    }));
  }

  if (path === "merchant/orders") {
    const merchant = requireMerchant(user);
    const orders = await prisma.merchantSuborder.findMany({
      where: { merchantUserId: merchant.userId, masterOrder: { status: { in: ["paid", "processing", "partially_fulfilled"] } } },
      include: { masterOrder: true, lines: true, shipments: { orderBy: { createdAt: "desc" }, take: 1 } },
      orderBy: { createdAt: "desc" },
    });
    return orders.map(order => ({
      suborder_id: order.id,
      public_reference: order.masterOrder.publicReference,
      status: order.status,
      subtotal_minor_units: order.subtotalMinorUnits.toString(),
      delivery_fee_minor_units: order.deliveryFeeMinorUnits.toString(),
      created_at: order.createdAt,
      accepted_at: order.acceptedAt,
      delivery_area: order.masterOrder.deliveryAddressSnapshot?.area || order.masterOrder.deliveryAddressSnapshot?.address?.area || "",
      delivery_landmark: order.masterOrder.deliveryAddressSnapshot?.landmark || order.masterOrder.deliveryAddressSnapshot?.address?.landmark || "",
      line_items: order.lines.map(line => ({
        name: line.productSnapshot?.name || line.offerSnapshot?.name || "Product",
        quantity_requested: line.quantityRequested,
        quantity_accepted: line.quantityAccepted,
        unit_price_minor_units: line.unitPriceMinorUnits.toString(),
      })),
      shipment_status: order.shipments[0]?.status || null,
      merchant_handoff_note: order.shipments[0]?.merchantHandoffNote || "",
    }));
  }

  if (path === "merchant/payouts") {
    requireMerchant(user);
    const payouts = await prisma.merchantPayout.findMany({
      where: { merchantUserId: user.id },
      orderBy: { createdAt: "desc" },
    });
    return payouts.map(payout => ({
      payout_id: payout.id,
      amount_minor_units: payout.amountMinorUnits.toString(),
      status: payout.status,
      payout_reference: payout.payoutReference,
      period_start: payout.periodStart,
      period_end: payout.periodEnd,
      failure_reason: payout.failureReason,
      created_at: payout.createdAt,
      paid_at: payout.paidAt,
    }));
  }

  if (path === "merchant/questions" || path === "customer/questions") {
    const isCustomer = path === "customer/questions";
    if (isCustomer) requireAccountType(user, "consumer");
    else requireMerchant(user);
    const rows = await prisma.merchantQuestion.findMany({
      where: isCustomer ? { customerId: user.id } : { merchantUserId: user.id },
      include: { offer: { include: { product: true } } },
      orderBy: { createdAt: "desc" },
    });
    const orderedRows = isCustomer ? rows : prioritizeMerchantQuestions(rows);
    return orderedRows.map(row => ({
      question_id: row.id,
      offer_id: row.offerId,
      product_name: row.offer.product.name,
      question: row.question,
      answer: row.answer,
      status: row.status,
      created_at: row.createdAt,
      answered_at: row.answeredAt,
    }));
  }

  if (path === "merchant/financial") {
    const merchant = requireMerchant(user);
    const { searchParams } = request.nextUrl;
    const startDate = new Date(`${searchParams.get("startDate")}T00:00:00.000Z`);
    const endDate = new Date(`${searchParams.get("endDate")}T23:59:59.999Z`);
    if (Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime()) || startDate > endDate) fail("Choose a valid financial reporting period.");
    const [expenses, business, suborders, refunds, payouts] = await Promise.all([
      prisma.merchantExpense.findMany({ where: { merchantUserId: user.id, expenseDate: { gte: startDate, lte: endDate } } }),
      prisma.merchantBusinessActivity.findMany({ where: { merchantUserId: user.id, activityDate: { gte: startDate, lte: endDate } } }),
      prisma.merchantSuborder.findMany({
        where: { merchantUserId: user.id, masterOrder: { status: { in: ["paid", "processing", "partially_fulfilled", "fulfilled", "partially_refunded", "refunded"] }, createdAt: { gte: startDate, lte: endDate } } },
        include: { masterOrder: true },
      }),
      prisma.Refund.findMany({
        where: { suborder: { merchantUserId: user.id }, status: "succeeded", createdAt: { gte: startDate, lte: endDate } },
      }),
      prisma.merchantPayout.findMany({ where: { merchantUserId: user.id, createdAt: { gte: startDate, lte: endDate } } }),
    ]);
    return [
      ...suborders.map(row => ({ activity_id: row.id, activity_type: "sale", transaction_date: row.createdAt, occurred_at: row.createdAt, reference: row.masterOrder.publicReference, description: "Marketplace sale", amount_minor_units: row.subtotalMinorUnits.toString(), status: row.status, customer_id: row.masterOrder.customerId })),
      ...refunds.map(row => ({ activity_id: row.id, activity_type: "refund", transaction_date: row.createdAt, occurred_at: row.createdAt, reference: "", description: row.reason, amount_minor_units: (-row.amountMinorUnits).toString(), status: row.status })),
      ...expenses.map(row => ({ activity_id: row.id, activity_type: "expense", transaction_date: row.expenseDate, occurred_at: row.createdAt, reference: "", description: row.description, amount_minor_units: (-row.amountMinorUnits).toString(), status: "recorded" })),
      ...business.map(row => ({ activity_id: row.id, activity_type: row.activityType, transaction_date: row.activityDate, occurred_at: row.createdAt, reference: row.paymentReference, description: row.description, amount_minor_units: (row.activityType === "other_income" ? row.amountMinorUnits : -row.amountMinorUnits).toString(), status: "recorded" })),
      ...payouts.map(row => ({ activity_id: row.id, activity_type: "payout", transaction_date: row.createdAt, occurred_at: row.createdAt, reference: row.payoutReference || "", description: `Payout ${row.status}`, amount_minor_units: (-row.amountMinorUnits).toString(), status: row.status })),
    ].sort((a, b) => new Date(b.occurred_at) - new Date(a.occurred_at));
  }

  if (path === "merchant/financial/order-items") {
    const merchant = requireMerchant(user);
    const id = request.nextUrl.searchParams.get("id");
    const suborder = await prisma.merchantSuborder.findFirst({
      where: { id, merchantUserId: merchant.userId },
      include: { lines: true },
    });
    if (!suborder) fail("Order not found.", 404);
    return suborder.lines.map(line => ({
      product_name: line.productSnapshot?.name || line.offerSnapshot?.name || "Product",
      quantity: line.quantityRequested,
      unit_price_minor_units: line.unitPriceMinorUnits.toString(),
      line_total_minor_units: (line.unitPriceMinorUnits * BigInt(line.quantityRequested)).toString(),
    }));
  }

  if (path === "merchant/credit-readiness") {
    const merchant = requireMerchant(user);
    const endKey = getNigeriaDateKey();
    const currentMonth = new Date(`${endKey.slice(0, 7)}-01T00:00:00.000Z`);
    currentMonth.setUTCMonth(currentMonth.getUTCMonth() - 5);
    const startKey = currentMonth.toISOString().slice(0, 10);
    const activities = await getData({
      nextUrl: new URL(`${request.nextUrl.origin}/api/merchant/financial?startDate=${startKey}&endDate=${endKey}`),
    }, "merchant/financial", user);
    const months = [];
    for (let offset = 0; offset < 6; offset++) {
      const date = new Date(Date.UTC(currentMonth.getUTCFullYear(), currentMonth.getUTCMonth() + offset, 1));
      const month = `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
      const inMonth = activities.filter(item => nigeriaMonth(item.transaction_date) === month);
      const monthSales = inMonth.filter(item => item.activity_type === "sale");
      const sumType = type => inMonth.filter(item => item.activity_type === type).reduce((sum, item) => sum + Number(item.amount_minor_units), 0);
      months.push({
        month,
        gross_sales_minor_units: String(sumType("sale")),
        refund_minor_units: String(-sumType("refund")),
        transaction_count: String(monthSales.length),
        delivered_orders: String(monthSales.filter(item => item.status === "delivered").length),
        in_progress_orders: String(monthSales.filter(item => ["awaiting_merchant", "accepted", "preparing", "at_hub", "quality_check", "ready_for_dispatch", "in_transit"].includes(item.status)).length),
        order_issues: String(monthSales.filter(item => ["delayed", "failed_delivery", "cancelled", "rejected"].includes(item.status)).length),
        payout_minor_units: String(-inMonth.filter(item => item.activity_type === "payout" && item.status === "paid").reduce((sum, item) => sum + Number(item.amount_minor_units), 0)),
        cost_minor_units: String(-sumType("expense") - sumType("supplier_payment") - sumType("other_expense")),
        other_income_minor_units: String(sumType("other_income")),
        cashflow_minor_units: String(inMonth.reduce((sum, item) => sum + Number(item.amount_minor_units), 0)),
      });
    }
    const total = field => months.reduce((sum, month) => sum + Number(month[field]), 0);
    const gross = total("gross_sales_minor_units");
    const refundsTotal = total("refund_minor_units");
    const customerOrders = new Map();
    for (const sale of activities.filter(item => item.activity_type === "sale" && item.customer_id)) {
      customerOrders.set(sale.customer_id, (customerOrders.get(sale.customer_id) || 0) + 1);
    }
    const uniqueCustomers = customerOrders.size;
    const repeatCustomers = [...customerOrders.values()].filter(count => count > 1).length;
    return {
      period_start: startKey,
      period_end: endKey,
      months_in_period: "6",
      gross_sales_minor_units: String(gross),
      refund_minor_units: String(refundsTotal),
      net_sales_minor_units: String(gross - refundsTotal),
      average_monthly_net_sales_minor_units: String(Math.round((gross - refundsTotal) / 6)),
      active_sales_months: String(months.filter(month => Number(month.gross_sales_minor_units) > 0).length),
      transaction_count: String(total("transaction_count")),
      unique_customers: String(uniqueCustomers),
      repeat_customers: String(repeatCustomers),
      repeat_customer_rate: uniqueCustomers ? String((repeatCustomers / uniqueCustomers) * 100) : null,
      delivered_orders: String(total("delivered_orders")),
      in_progress_orders: String(total("in_progress_orders")),
      order_issues: String(total("order_issues")),
      fulfillment_rate: Number(total("delivered_orders")) + Number(total("order_issues"))
        ? String(Number(total("delivered_orders")) / (Number(total("delivered_orders")) + Number(total("order_issues"))) * 100)
        : null,
      completed_payout_minor_units: String(total("payout_minor_units")),
      recorded_cost_minor_units: String(total("cost_minor_units")),
      other_income_minor_units: String(total("other_income_minor_units")),
      monthly_history: months,
    };
  }

  if (path === "merchant/insights") {
    const merchant = requireMerchant(user);
    const since7 = new Date(Date.now() - 7 * 86400000);
    const since30 = new Date(Date.now() - 30 * 86400000);
    const offers = await prisma.merchantOffer.findMany({
      where: { merchantUserId: user.id },
      include: { product: { include: { category: true } } },
    });
    const lines = await prisma.orderLine.findMany({
      where: {
        merchantSuborder: { merchantUserId: user.id, status: { notIn: ["rejected", "cancelled"] } },
        masterOrder: { status: { in: ["paid", "processing", "partially_fulfilled", "fulfilled"] }, createdAt: { gte: since30 } },
      },
      include: { masterOrder: true },
    });
    const otherOffers = await prisma.merchantOffer.findMany({
      where: { isActive: true, availableQuantity: { gt: 0 }, merchant: { verificationStatus: "verified" }, product: { status: "active" } },
      include: { product: { include: { category: true } } },
    });
    const unitFor = product => String(product.variantAttributes?.unit ?? product.attributes?.unit ?? "per item").toLowerCase();
    const sizeFor = product => String(product.variantAttributes?.size ?? "").toLowerCase();
    const results = offers.map(offer => {
      const product = offer.product;
      const productLines = lines.filter(line => line.offerId === offer.id);
      const prices = otherOffers.filter(other =>
        other.id !== offer.id
        && other.product.categoryId === product.categoryId
        && unitFor(other.product) === unitFor(product)
        && sizeFor(other.product) === sizeFor(product),
      ).map(other => other.priceMinorUnits).sort((a, b) => a < b ? -1 : a > b ? 1 : 0);
      const median = prices.length ? prices[Math.floor((prices.length - 1) / 2)] : null;
      const { units7d, units30d, gross30d, orderCount } = summarizeMerchantSales(productLines, since7);
      return {
        offer_id: offer.id,
        product_id: product.id,
        product_name: product.name,
        category_name: product.category?.name,
        product_unit: product.variantAttributes?.unit ?? product.attributes?.unit ?? "per item",
        product_size: product.variantAttributes?.size ?? "",
        current_price_minor_units: offer.priceMinorUnits.toString(),
        available_quantity: offer.availableQuantity,
        units_ordered_7d: units7d.toString(),
        units_ordered_30d: units30d.toString(),
        orders_30d: String(orderCount),
        gross_sales_minor_units_30d: gross30d.toString(),
        comparison_count: String(prices.length),
        comparison_min_minor_units: prices.length ? prices[0].toString() : null,
        comparison_median_minor_units: median === null ? null : median.toString(),
        comparison_max_minor_units: prices.length ? prices[prices.length - 1].toString() : null,
        _grossSales: gross30d,
      };
    });
    results.sort((a, b) => a._grossSales === b._grossSales
      ? a.product_name.localeCompare(b.product_name)
      : a._grossSales > b._grossSales ? -1 : 1);
    return results.map(({ _grossSales, ...result }) => result);
  }

  if (path === "admin/accounts") {
    requireStaffRole(user, "account_manager");
    const rows = await prisma.user.findMany({
      where: { accountType: { in: ["consumer", "merchant"] }, staffRoles: { none: {} } },
      include: { merchantProfile: true },
      orderBy: { createdAt: "desc" },
      take: 200,
    });
    return rows.map(row => ({
      id: row.id,
      full_name: row.fullName,
      email: row.email,
      account_type: row.accountType,
      account_status: row.accountStatus,
      area: row.merchantProfile ? `${row.merchantProfile.marketName} · Stall ${row.merchantProfile.stallNumber}` : "",
      merchant_status: row.merchantProfile?.verificationStatus || null,
      created_at: row.createdAt,
    }));
  }

  if (path === "admin/orders") {
    requireStaffRole(user, "operations_viewer");
    const rows = await prisma.masterOrder.findMany({
      include: {
        customer: { select: { fullName: true } },
        suborders: { include: { merchant: { select: { storeName: true } } } },
        payments: { orderBy: { createdAt: "desc" }, take: 1 },
      },
      orderBy: { createdAt: "desc" },
      take: 200,
    });
    return rows.map(row => ({
      id: row.id,
      reference: row.publicReference,
      customer: row.customer.fullName,
      merchant_count: row.suborders.length,
      payment_status: row.payments[0]?.status || "not started",
      status: row.status,
      area: row.deliveryAddressSnapshot?.area || row.deliveryAddressSnapshot?.address?.area || "",
      created_at: row.createdAt,
      subtotal_minor_units: row.subtotalMinorUnits.toString(),
      total_minor_units: (row.subtotalMinorUnits + row.deliveryFeeMinorUnits + row.serviceFeeMinorUnits - row.discountMinorUnits).toString(),
      suborders: row.suborders.map(suborder => ({
        id: suborder.id,
        merchant: suborder.merchant.storeName,
        status: suborder.status,
      })),
    }));
  }

  if (path === "admin/shipments") {
    requireStaffRole(user, "operations_viewer");
    const rows = await prisma.shipment.findMany({
      include: {
        suborder: {
          include: {
            merchant: { select: { storeName: true } },
            masterOrder: { include: { customer: { select: { fullName: true } } } },
          },
        },
      },
      orderBy: { createdAt: "desc" },
      take: 200,
    });
    return rows.map(row => ({
      id: row.id,
      order: row.suborder.masterOrder.publicReference,
      merchant: row.suborder.merchant.storeName,
      customer: row.suborder.masterOrder.customer.fullName,
      area: row.suborder.masterOrder.deliveryAddressSnapshot?.area || row.suborder.masterOrder.deliveryAddressSnapshot?.address?.area || "",
      status: row.status,
      carrier: row.carrier,
      tracking_reference: row.trackingReference,
      handoff_note: row.merchantHandoffNote,
      created_at: row.createdAt,
    }));
  }

  if (path === "admin/catalog-offers") {
    requireStaffRole(user, "catalog_reviewer");
    const rows = await prisma.merchantOffer.findMany({
      include: {
        product: { include: { category: { select: { name: true } } } },
        merchant: { select: { storeName: true, verificationStatus: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 200,
    });
    return rows.map(row => ({
      id: row.id,
      product: row.product.name,
      category: row.product.category?.name || "Uncategorized",
      merchant: row.merchant.storeName,
      merchant_status: row.merchant.verificationStatus,
      quantity: row.availableQuantity,
      active: row.isActive,
      product_status: row.product.status,
    }));
  }

  if (path === "admin/merchant-applications") {
    requireStaffRole(user, "merchant_reviewer");
    const rows = await prisma.merchantProfile.findMany({
      include: { user: true, reviewChecks: { orderBy: { checkKey: "asc" } } },
      orderBy: { submittedAt: "desc" },
    });
    return rows.map(row => ({
      user_id: row.userId,
      full_name: row.user.fullName,
      store_name: row.storeName,
      market_name: row.marketName,
      stall_number: row.stallNumber,
      landmark: row.landmark,
      verification_status: row.verificationStatus,
      submitted_at: row.submittedAt,
      review_feedback: row.reviewFeedback,
      identity_document_type: row.identityDocumentType,
      identity_document_path: row.identityDocumentPath,
      identity_document_asset_id: row.identityDocumentAssetId,
      business_evidence_type: row.businessEvidenceType,
      business_document_path: row.businessDocumentPath,
      business_document_asset_id: row.businessDocumentAssetId,
      accepted_policy_version: row.acceptedPolicyVersion,
      accepted_policy_at: row.acceptedPolicyAt,
      checks: row.reviewChecks.map(check => ({ id: check.checkKey, complete: check.isComplete, notes: check.notes })),
    }));
  }

  if (path === "admin/complaints") {
    requireStaffRole(user, "support_agent");
    const rows = await prisma.complaintCase.findMany({
      include: { customer: true, events: { orderBy: { createdAt: "asc" } } },
      orderBy: { createdAt: "desc" },
    });
    const orderIds = [...new Set(rows.map(row => row.masterOrderId).filter(Boolean))];
    const orders = orderIds.length
      ? await prisma.masterOrder.findMany({ where: { id: { in: orderIds } }, select: { id: true, publicReference: true } })
      : [];
    const orderReferences = new Map(orders.map(order => [order.id, order.publicReference]));
    return rows.map(row => ({
      id: row.id,
      subject: row.subject,
      description: row.description,
      order_reference: orderReferences.get(row.masterOrderId) || null,
      customer_name: row.customer.fullName,
      priority: row.priority,
      status: row.status,
      created_at: row.createdAt,
      assigned_to: row.assignedTo,
      updated_at: row.updatedAt,
      events: row.events.map(event => ({
        id: event.id,
        event_type: event.eventType,
        event_note: event.eventNote,
        internal_only: event.internalOnly,
        created_at: event.createdAt,
        actor_user_id: event.actorUserId,
      })),
    }));
  }

  if (path === "admin/financial-approvals") {
    requireStaffRole(user, "finance_reviewer", "finance_approver");
    const rows = await prisma.financialApprovalRequest.findMany({
      include: { requester: true },
      orderBy: { createdAt: "desc" },
    });
    return rows.map(row => ({
      id: row.id,
      action_type: row.actionType,
      target_reference: row.targetReference,
      amount_minor_units: row.amountMinorUnits.toString(),
      request_reason: row.requestReason,
      requested_by: row.requestedBy,
      requester_name: row.requester.fullName,
      status: row.status,
      reviewed_by: row.reviewedBy,
      review_reason: row.reviewReason,
      created_at: row.createdAt,
      reviewed_at: row.reviewedAt,
    }));
  }

  if (path === "admin/audit-events") {
    requireStaffRole(user, "audit_viewer");
    const rows = await prisma.auditEvent.findMany({ orderBy: { createdAt: "desc" }, take: 100 });
    return rows.map(mapAuditEvent);
  }

  fail("API endpoint not found.", 404);
}

async function postData(request, path, user, body) {
  if (path === "cloudinary") return cloudinaryAction(request, user, body);

  if (path === "cart/merge" || path === "cart") {
    requireAccountType(user, "consumer");
    if (!Array.isArray(body.items) || body.items.length > 100) fail("Basket must contain no more than 100 items.");
    const seen = new Set();
    for (const item of body.items) {
      if (typeof item.offer_id !== "string" || !Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > 99 || seen.has(item.offer_id)) {
        fail("Basket contains invalid or duplicate items.");
      }
      seen.add(item.offer_id);
    }
    return prisma.$transaction(async tx => {
      const rows = body.items.map(item => ({ customerId: user.id, offerId: item.offer_id, quantity: item.quantity }));
      if (path === "cart") {
        await tx.customerCartItem.deleteMany({ where: { customerId: user.id } });
        if (rows.length) await tx.customerCartItem.createMany({ data: rows });
      } else {
        for (const row of rows) {
          const current = await tx.customerCartItem.findUnique({
            where: { customerId_offerId: { customerId: user.id, offerId: row.offerId } },
          });
          await tx.customerCartItem.upsert({
            where: { customerId_offerId: { customerId: user.id, offerId: row.offerId } },
            create: row,
            update: { quantity: Math.max(current?.quantity || 0, row.quantity) },
          });
        }
      }
      const result = await tx.customerCartItem.findMany({ where: { customerId: user.id }, orderBy: { updatedAt: "desc" } });
      return result.map(item => ({ offer_id: item.offerId, quantity: item.quantity }));
    });
  }

  if (path === "complaints") {
    requireAccountType(user, "consumer");
    const subject = typeof body.subject === "string" ? body.subject.trim() : "";
    const description = typeof body.description === "string" ? body.description.trim() : "";
    if (subject.length < 3 || subject.length > 160 || description.length < 3 || description.length > 5000) {
      fail("Enter a subject (3–160 characters) and description (3–5,000 characters).");
    }
    const row = await prisma.complaintCase.create({ data: { customerId: user.id, subject, description } });
    return { id: row.id, subject: row.subject, status: row.status, created_at: row.createdAt, updated_at: row.updatedAt };
  }

  if (path === "merchant/onboarding") {
    requireAccountType(user, "merchant");
    const values = [body.stall, body.market, body.stallNumber, body.landmark];
    if (values.some(value => typeof value !== "string" || !value.trim())) fail("Complete the merchant stall and location details.");
    if (body.acceptedPolicyVersion !== merchantPolicyVersion) fail("Accept the current merchant policies before submitting.");
    if (!body.identityDocumentPath || !body.identityDocumentAssetId || !mediaPathForKind(body.identityDocumentPath, user.id, "identity")) {
      fail("Upload a valid identity document before submitting.");
    }
    if (!body.businessDocumentPath || !body.businessDocumentAssetId || !mediaPathForKind(body.businessDocumentPath, user.id, "business")) {
      fail("Upload valid business evidence before submitting.");
    }
    const cloudinary = requireCloudinaryConfig();
    await Promise.all([
      verifyCloudinaryAsset(body.identityDocumentPath, body.identityDocumentAssetId, "identity", cloudinary),
      verifyCloudinaryAsset(body.businessDocumentPath, body.businessDocumentAssetId, "business", cloudinary),
    ]);
    const existing = await prisma.merchantProfile.findUnique({ where: { userId: user.id } });
    if (existing && !["draft", "needs_changes", "rejected"].includes(existing.verificationStatus)) {
      fail("This merchant application cannot be resubmitted in its current state.", 409);
    }
    const saved = await prisma.$transaction(async tx => {
      const profile = await tx.merchantProfile.upsert({
        where: { userId: user.id },
        create: {
          userId: user.id,
          storeName: body.stall.trim(),
          marketName: body.market.trim(),
          stallNumber: body.stallNumber.trim(),
          landmark: body.landmark.trim(),
          verificationStatus: "pending",
          identityDocumentType: body.identityDocumentType,
          identityDocumentPath: body.identityDocumentPath,
          identityDocumentAssetId: body.identityDocumentAssetId,
          businessEvidenceType: body.businessEvidenceType,
          businessDocumentPath: body.businessDocumentPath,
          businessDocumentAssetId: body.businessDocumentAssetId,
          acceptedPolicyVersion: merchantPolicyVersion,
          acceptedPolicyAt: new Date(),
        },
        update: {
          storeName: body.stall.trim(),
          marketName: body.market.trim(),
          stallNumber: body.stallNumber.trim(),
          landmark: body.landmark.trim(),
          verificationStatus: "pending",
          reviewFeedback: null,
          reviewerUserId: null,
          reviewedAt: null,
          identityDocumentType: body.identityDocumentType || existing?.identityDocumentType,
          identityDocumentPath: body.identityDocumentPath || existing?.identityDocumentPath,
          identityDocumentAssetId: body.identityDocumentAssetId || existing?.identityDocumentAssetId,
          businessEvidenceType: body.businessEvidenceType || existing?.businessEvidenceType,
          businessDocumentPath: body.businessDocumentPath || existing?.businessDocumentPath,
          businessDocumentAssetId: body.businessDocumentAssetId || existing?.businessDocumentAssetId,
          acceptedPolicyVersion: merchantPolicyVersion,
          acceptedPolicyAt: new Date(),
          submittedAt: new Date(),
        },
      });
      for (const checkKey of ["identity", "market", "location", "policy"]) {
        await tx.merchantReviewCheck.upsert({
          where: { applicationUserId_checkKey: { applicationUserId: user.id, checkKey } },
          create: { applicationUserId: user.id, checkKey },
          update: { isComplete: false, notes: "", updatedBy: null, updatedAt: new Date() },
        });
      }
      return profile;
    });
    return { submitted: true, submittedAt: saved.submittedAt };
  }

  if (path === "merchant/products") {
    const merchant = requireMerchant(user);
    const validCategories = { Produce: "produce", Grains: "grains", Pantry: "pantry", Protein: "protein", Household: "household" };
    const categorySlug = validCategories[body.category];
    if (!categorySlug) fail("Choose a valid product category.");
    if (typeof body.name !== "string" || body.name.trim().length < 2 || body.name.trim().length > 180) fail("Product name must be between 2 and 180 characters.");
    if (!Number.isSafeInteger(body.priceMinorUnits) || body.priceMinorUnits <= 0 || body.priceMinorUnits > 1000000000000 || !Number.isInteger(body.availableQuantity) || body.availableQuantity < 0 || body.availableQuantity > 1000000) {
      fail("Enter a valid product price and stock quantity.");
    }
    if (!["new", "used", "refurbished", "not_applicable"].includes(body.condition)) fail("Choose a valid product condition.");
    if (body.imagePath && !mediaPathForKind(body.imagePath, user.id, "product")) fail("Invalid product photo.");
    if (body.imagePath) {
      const cloudinary = requireCloudinaryConfig();
      const assetId = body.imageAssetId;
      if (typeof assetId !== "string" || !assetId) fail("Product photo reference is incomplete.");
      await verifyCloudinaryAsset(body.imagePath, assetId, "product", cloudinary);
    }
    const category = await prisma.category.findUnique({ where: { slug: categorySlug } });
    if (!category) fail("The selected product category is not configured.", 503);
    return prisma.$transaction(async tx => {
      const attributes = {
        brand: body.brand || "",
        origin: body.origin || "",
        specifications: body.specifications || "",
        unit: body.unit || "",
        image_path: body.imagePath || null,
        image_asset_id: body.imageAssetId || null,
      };
      const variantAttributes = { size: body.size || "", unit: body.unit || "" };
      if (body.offerId) {
        const existing = await tx.merchantOffer.findFirst({
          where: { id: body.offerId, merchantUserId: merchant.userId },
          include: { product: true },
        });
        if (!existing) fail("Listing not found.", 404);
        const product = await tx.product.update({
          where: { id: existing.productId },
          data: { name: body.name.trim(), categoryId: category.id, description: body.description || "", attributes, variantAttributes, condition: body.condition, status: "active" },
        });
        const offer = await tx.merchantOffer.update({
          where: { id: existing.id },
          data: { priceMinorUnits: BigInt(body.priceMinorUnits), availableQuantity: body.availableQuantity, isActive: body.availableQuantity > 0 },
        });
        return { offerId: offer.id, productId: product.id };
      }
      const product = await tx.product.create({
        data: { name: body.name.trim(), categoryId: category.id, description: body.description || "", attributes, variantAttributes, condition: body.condition, status: "active" },
      });
      const offer = await tx.merchantOffer.create({
        data: { productId: product.id, merchantUserId: merchant.userId, priceMinorUnits: BigInt(body.priceMinorUnits), availableQuantity: body.availableQuantity, isActive: body.availableQuantity > 0 },
      });
      return { offerId: offer.id, productId: product.id };
    });
  }

  if (path === "merchant/orders/update") {
    const merchant = requireMerchant(user);
    const transitions = { awaiting_merchant: "accepted", accepted: "preparing", preparing: "at_hub" };
    if (!["accepted", "preparing", "at_hub"].includes(body.status)) fail("Unsupported merchant order status.");
    if (typeof body.handoffNote === "string" && body.handoffNote.length > 500) fail("Handoff note must be 500 characters or fewer.");
    const handoffNote = typeof body.handoffNote === "string" ? body.handoffNote.trim() || null : null;
    await prisma.$transaction(async tx => {
      const order = await tx.merchantSuborder.findFirst({
        where: { id: body.orderId, merchantUserId: merchant.userId },
        include: { masterOrder: true },
      });
      if (!order || !["paid", "processing", "partially_fulfilled"].includes(order.masterOrder.status)) fail("Only your paid, active orders can be updated.", 404);
      if (transitions[order.status] !== body.status) fail(`This order cannot move from ${order.status} to ${body.status}.`, 409);
      await tx.merchantSuborder.update({
        where: { id: order.id },
        data: { status: body.status, acceptedAt: body.status === "accepted" ? new Date() : order.acceptedAt },
      });
      if (body.status === "accepted") {
        await tx.orderLine.updateMany({ where: { merchantSuborderId: order.id }, data: { quantityAccepted: 0 } });
        const lines = await tx.orderLine.findMany({ where: { merchantSuborderId: order.id } });
        for (const line of lines) {
          await tx.orderLine.update({ where: { id: line.id }, data: { quantityAccepted: line.quantityRequested } });
        }
        if (order.masterOrder.status === "paid") {
          await tx.masterOrder.update({ where: { id: order.masterOrderId }, data: { status: "processing" } });
        }
      }
      if (body.status === "at_hub") {
        const shipment = await tx.shipment.findFirst({ where: { merchantSuborderId: order.id }, orderBy: { createdAt: "desc" } });
        if (shipment) {
          if (!["awaiting_collection", "at_hub"].includes(shipment.status)) fail("Shipment is already being handled by the Kasua hub.", 409);
          await tx.shipment.update({ where: { id: shipment.id }, data: { status: "at_hub", merchantHandoffNote: handoffNote } });
        } else {
          await tx.shipment.create({
            data: { merchantSuborderId: order.id, status: "at_hub", merchantHandoffNote: handoffNote },
          });
        }
      } else if (body.handoffNote !== null && body.handoffNote !== undefined) {
        await tx.shipment.updateMany({ where: { merchantSuborderId: order.id }, data: { merchantHandoffNote: handoffNote } });
      }
      await tx.orderEvent.create({
        data: {
          masterOrderId: order.masterOrderId,
          merchantSuborderId: order.id,
          actorUserId: user.id,
          eventType: `merchant_order_${body.status}`,
          eventData: { handoff_note: handoffNote },
        },
      });
    });
    return { updated: true };
  }

  if (path === "merchant/questions") {
    requireAccountType(user, "consumer");
    const question = typeof body.question === "string" ? body.question.trim() : "";
    if (question.length < 5 || question.length > 1000) fail("Question must be between 5 and 1,000 characters.");
    const offer = await prisma.merchantOffer.findFirst({
      where: { id: body.offerId, isActive: true, availableQuantity: { gt: 0 }, merchant: { verificationStatus: "verified" }, product: { status: "active" } },
    });
    if (!offer) fail("This listing is not available for questions.", 404);
    await prisma.merchantQuestion.create({
      data: { customerId: user.id, merchantUserId: offer.merchantUserId, offerId: offer.id, question },
    });
    return { sent: true };
  }

  if (path === "merchant/questions/answer") {
    const merchant = requireMerchant(user);
    const answer = typeof body.answer === "string" ? body.answer.trim() : "";
    if (answer.length < 5 || answer.length > 1000) fail("Reply must be between 5 and 1,000 characters.");
    const result = await prisma.merchantQuestion.updateMany({
      where: { id: body.questionId, merchantUserId: merchant.userId, status: { not: "closed" } },
      data: { answer, status: "answered", answeredAt: new Date() },
    });
    if (!result.count) fail("Open merchant question not found.", 404);
    return { answered: true };
  }

  if (path === "merchant/financial/expense") {
    const merchant = requireMerchant(user);
    const categories = ["stock", "transport", "rent", "utilities", "packaging", "labour", "other"];
    if (!categories.includes(body.category) || !validAmount(body.amountMinorUnits) || !validDate(body.date)) fail("Enter valid expense details.");
    return prisma.merchantExpense.create({
      data: { merchantUserId: merchant.userId, category: body.category, description: cleanText(body.description, 2, 160, "Description"), amountMinorUnits: BigInt(body.amountMinorUnits), expenseDate: new Date(`${body.date}T00:00:00.000Z`) },
    });
  }

  if (path === "merchant/financial/business-activity") {
    const merchant = requireMerchant(user);
    if (!["supplier_payment", "other_income", "other_expense"].includes(body.type) || !validAmount(body.amountMinorUnits) || !validDate(body.date)) fail("Enter valid business activity details.");
    const counterparty = body.counterparty ? cleanText(body.counterparty, 2, 120, "Counterparty") : null;
    if (body.type === "supplier_payment" && !counterparty) fail("Enter a supplier for a supplier payment.");
    return prisma.merchantBusinessActivity.create({
      data: {
        merchantUserId: merchant.userId,
        activityType: body.type,
        description: cleanText(body.description, 2, 160, "Description"),
        amountMinorUnits: BigInt(body.amountMinorUnits),
        activityDate: new Date(`${body.date}T00:00:00.000Z`),
        counterparty,
        paymentReference: body.reference ? cleanText(body.reference, 1, 120, "Reference") : "",
      },
    });
  }

  if (path === "admin/merchant-review-check") {
    requireStaffRole(user, "merchant_reviewer");
    if (!["identity", "market", "location", "policy"].includes(body.checkKey) || typeof body.complete !== "boolean" || typeof body.notes !== "string" || body.notes.length > 1000) {
      fail("Invalid merchant review check.");
    }
    await prisma.$transaction(async tx => {
      const profile = await tx.merchantProfile.findUnique({ where: { userId: body.userId } });
      if (!profile || !["pending", "needs_changes"].includes(profile.verificationStatus)) fail("Reviewable merchant application or check not found.", 404);
      await tx.merchantReviewCheck.upsert({
        where: { applicationUserId_checkKey: { applicationUserId: body.userId, checkKey: body.checkKey } },
        create: { applicationUserId: body.userId, checkKey: body.checkKey, isComplete: body.complete, notes: body.notes, updatedBy: user.id },
        update: { isComplete: body.complete, notes: body.notes, updatedBy: user.id, updatedAt: new Date() },
      });
      await writeAudit(tx, user, "merchant_review", "review_check_updated", "merchant_application", body.userId, { check: body.checkKey, complete: body.complete, notes: body.notes });
    });
    return { saved: true };
  }

  if (path === "admin/account-status") {
    requireStaffRole(user, "account_manager");
    if (typeof body.userId !== "string" || !isValidAdminAccountStatus(body.status)) fail("Choose a valid account and status.");
    const reason = cleanText(body.reason, 3, 1000, "Status change reason");
    if (body.userId === user.id) fail("You cannot change your own account status.", 403);
    await prisma.$transaction(async tx => {
      const target = await tx.user.findUnique({ where: { id: body.userId }, include: { staffRoles: true } });
      if (!target || !["consumer", "merchant"].includes(target.accountType) || target.staffRoles.length) {
        fail("Customer or merchant account not found.", 404);
      }
      if (target.accountStatus === body.status) return;
      await tx.user.update({ where: { id: target.id }, data: { accountStatus: body.status } });
      if (body.status === "suspended") await tx.authSession.deleteMany({ where: { userId: target.id } });
      await writeAudit(tx, user, "accounts", `account_${body.status}`, "user", target.id, {
        previous_status: target.accountStatus,
        status: body.status,
        reason,
      });
    });
    return { saved: true };
  }

  if (path === "admin/shipment-status") {
    requireStaffRole(user, "operations_viewer");
    if (typeof body.shipmentId !== "string" || typeof body.status !== "string") fail("Choose a valid shipment status.");
    const reason = cleanText(body.reason, 3, 1000, "Shipment update reason");
    const carrier = body.status === "dispatched" ? cleanText(body.carrier, 2, 120, "Carrier") : null;
    const trackingReference = body.status === "dispatched" ? cleanText(body.trackingReference, 2, 200, "Tracking reference") : null;
    await prisma.$transaction(async tx => {
      const shipment = await tx.shipment.findUnique({ where: { id: body.shipmentId }, include: { suborder: true } });
      if (!shipment) fail("Shipment not found.", 404);
      if (!canTransitionShipmentStatus(shipment.status, body.status)) fail(`Shipment cannot move from ${shipment.status} to ${body.status}.`, 409);
      const updatedAt = new Date();
      await tx.shipment.update({
        where: { id: shipment.id },
        data: {
          status: body.status,
          ...(body.status === "delivered" ? { deliveredAt: updatedAt } : {}),
          ...(body.status === "dispatched" ? { dispatchedAt: updatedAt, carrier, trackingReference } : {}),
        },
      });
      await tx.orderEvent.create({
        data: {
          masterOrderId: shipment.suborder.masterOrderId,
          merchantSuborderId: shipment.suborderId,
          actorUserId: user.id,
          eventType: `admin_shipment_${body.status}`,
          eventData: { reason, carrier, tracking_reference: trackingReference },
        },
      });
      await writeAudit(tx, user, "logistics", "shipment_status_updated", "shipment", shipment.id, {
        previous_status: shipment.status,
        status: body.status,
        reason,
        carrier,
        tracking_reference: trackingReference,
      });
    });
    return { saved: true };
  }

  if (path === "admin/catalog-moderation") {
    requireStaffRole(user, "catalog_reviewer");
    if (typeof body.offerId !== "string" || typeof body.active !== "boolean") fail("Choose a valid listing action.");
    const reason = cleanText(body.reason, 3, 1000, "Moderation reason");
    await prisma.$transaction(async tx => {
      const offer = await tx.merchantOffer.findUnique({
        where: { id: body.offerId },
        include: { product: true, merchant: true },
      });
      if (!offer) fail("Merchant offer not found.", 404);
      if (body.active && (offer.availableQuantity <= 0 || offer.product.status !== "active" || offer.merchant.verificationStatus !== "verified")) {
        fail("Only in-stock offers from verified merchants with active products can be restored.", 409);
      }
      if (offer.isActive === body.active) return;
      await tx.merchantOffer.update({ where: { id: offer.id }, data: { isActive: body.active } });
      await writeAudit(tx, user, "catalog", body.active ? "offer_restored" : "offer_hidden", "merchant_offer", offer.id, {
        product_id: offer.productId,
        reason,
      });
    });
    return { saved: true };
  }

  if (path === "admin/merchant-decision") {
    requireStaffRole(user, "merchant_reviewer");
    if (!["verified", "needs_changes", "rejected"].includes(body.decision)) fail("Unsupported merchant review decision.");
    const reason = typeof body.reason === "string" ? body.reason.trim() : "";
    if (body.decision !== "verified" && reason.length < 3) fail("A reason is required for this decision.");
    await prisma.$transaction(async tx => {
      const profile = await tx.merchantProfile.findUnique({
        where: { userId: body.userId },
        include: { reviewChecks: true },
      });
      if (!profile || !["pending", "needs_changes"].includes(profile.verificationStatus)) fail("Merchant application is not reviewable.", 404);
      if (body.decision === "verified" && ["identity", "market", "location", "policy"].some(key => !profile.reviewChecks.some(check => check.checkKey === key && check.isComplete))) {
        fail("Complete all four review checks before approval.", 409);
      }
      await tx.merchantProfile.update({
        where: { userId: body.userId },
        data: { verificationStatus: body.decision, reviewFeedback: body.decision === "verified" ? null : reason, reviewedAt: new Date(), reviewerUserId: user.id },
      });
      await writeAudit(tx, user, "merchant_review", body.decision === "verified" ? "merchant_approved" : "merchant_changes_requested", "merchant_application", body.userId, { decision: body.decision, reason });
    });
    return { saved: true };
  }

  if (path === "admin/complaints/update") {
    requireStaffRole(user, "support_agent");
    const validStatuses = ["open", "investigating", "waiting_on_customer", "resolved", "closed"];
    if (!validStatuses.includes(body.status) || !["low", "normal", "high"].includes(body.priority)) fail("Invalid complaint status or priority.");
    const rawNote = typeof body.note === "string" ? body.note : "";
    const note = rawNote.trim();
    if (note.length < 3 || rawNote.length > 2000) fail("A staff note between 3 and 2,000 characters is required.");
    await prisma.$transaction(async tx => {
      const complaint = await tx.complaintCase.findUnique({ where: { id: body.id } });
      if (!complaint) fail("Complaint not found.", 404);
      const claimForSelf = body.claimForSelf === true;
      const assignedTo = claimForSelf ? user.id : complaint.assignedTo;
      await tx.complaintCase.update({
        where: { id: complaint.id },
        data: {
          status: body.status,
          priority: body.priority,
          assignedTo,
          resolution: ["resolved", "closed"].includes(body.status) ? note : null,
        },
      });
      await tx.complaintEvent.create({
        data: { complaintId: complaint.id, actorUserId: user.id, eventType: "staff_update", eventNote: note, internalOnly: true },
      });
      await writeAudit(tx, user, "complaints", "complaint_updated", "complaint", complaint.id, {
        previous_status: complaint.status,
        status: body.status,
        previous_priority: complaint.priority,
        priority: body.priority,
        claimed: claimForSelf,
      });
    });
    return { saved: true };
  }

  if (path === "admin/financial-approval") {
    requireStaffRole(user, "finance_reviewer");
    if (!["refund", "payout_release", "payment_adjustment"].includes(body.actionType)
      || !validAmount(body.amountMinorUnits) || typeof body.reference !== "string" || body.reference.trim().length < 1 || body.reference.trim().length > 200) {
      fail("Enter a valid financial approval request.");
    }
    const reason = cleanText(body.reason, 3, 2000, "Request reason");
    const result = await prisma.financialApprovalRequest.create({
      data: { actionType: body.actionType, targetReference: body.reference.trim(), amountMinorUnits: BigInt(body.amountMinorUnits), requestReason: reason, requestedBy: user.id },
    });
    await prisma.auditEvent.create({ data: { area: "finance", actorUserId: user.id, actorRole: user.staffRoles.map(item => item.role).join(",") || user.accountType, action: "financial_approval_requested", entityType: "financial_approval", entityId: result.id, details: { actionType: body.actionType } } });
    return { id: result.id };
  }

  if (path === "admin/financial-approval/review") {
    requireStaffRole(user, "finance_approver");
    if (!["approved", "rejected"].includes(body.decision)) fail("Choose approve or reject.");
    const reason = cleanText(body.reason, 3, 2000, "Decision reason");
    await prisma.$transaction(async tx => {
      const item = await tx.financialApprovalRequest.findUnique({ where: { id: body.id } });
      if (!item || item.status !== "pending") fail("Pending financial approval request not found.", 404);
      if (item.requestedBy === user.id) fail("Requesters cannot approve their own financial actions.", 403);
      await tx.financialApprovalRequest.update({
        where: { id: item.id },
        data: { status: body.decision, reviewedBy: user.id, reviewedAt: new Date(), reviewReason: reason },
      });
      await writeAudit(tx, user, "finance", `financial_request_${body.decision}`, "financial_approval", item.id, { reason });
    });
    return { saved: true };
  }

  fail("API endpoint not found.", 404);
}

function validAmount(value) {
  return Number.isSafeInteger(value) && value > 0 && value <= 1000000000000;
}

function validDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function nigeriaMonth(value) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Lagos",
    year: "numeric",
    month: "2-digit",
  }).formatToParts(new Date(value));
  const values = Object.fromEntries(parts.map(part => [part.type, part.value]));
  return `${values.year}-${values.month}`;
}

function cleanText(value, min, max, label) {
  if (typeof value !== "string" || value.trim().length < min || value.trim().length > max) fail(`${label} must be between ${min} and ${max} characters.`);
  return value.trim();
}

async function handle(request, context) {
  try {
    const path = context.params.segments.join("/");
    const method = request.method;
    if (method !== "GET") assertSameOrigin(request);
    const isPublicCatalog = method === "GET" && path === "catalog";
    const user = isPublicCatalog ? null : await requireUser(request);
    const result = method === "GET"
      ? await getData(request, path, user)
      : method === "POST"
        ? await postData(request, path, user, await requestBody(request))
        : method === "PUT"
          ? await postData(request, path, user, await requestBody(request))
          : fail("Method not allowed.", 405);
    return json(result);
  } catch (error) {
    if (error.status) return json({ error: error.message }, error.status);
    console.error("MySQL API request failed:", error);
    return json({ error: "The request could not be completed." }, 500);
  }
}

export const GET = handle;
export const POST = handle;
export const PUT = handle;
