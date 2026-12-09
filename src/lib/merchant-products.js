import { apiRequest } from "./api.js";
import {
  deleteMerchantCloudinaryAsset, getMerchantCloudinaryImageUrl,
  isMerchantCloudinaryPublicId, uploadMerchantCloudinaryAsset,
} from "./cloudinary.js";

export const MERCHANT_PRODUCT_IMAGE_MAX_BYTES = 5 * 1024 * 1024;

const categorySlugs = {
  Produce: "produce",
  Grains: "grains",
  Pantry: "pantry",
  Protein: "protein",
  Household: "household",
};

function normalizeCategory(name) {
  const value = (name || "").toLowerCase();
  if (value.includes("produce")) return "Produce";
  if (value.includes("grain") || value.includes("rice")) return "Grains";
  if (value.includes("pantry")) return "Pantry";
  if (value.includes("protein") || value.includes("fish") || value.includes("meat")) return "Protein";
  if (value.includes("household")) return "Household";
  return "Produce";
}

function parseMerchantProduct(row) {
  const attributes = row.attributes || {};
  const variant = row.variant_attributes || {};
  const imageUrl = isMerchantCloudinaryPublicId(row.image_path)
    ? getMerchantCloudinaryImageUrl(row.image_path)
    : null;
  return {
    id: row.offer_id,
    productId: row.product_id,
    name: row.name,
    category: normalizeCategory(row.category_name),
    description: row.description || "",
    brand: attributes.brand || "",
    origin: attributes.origin || "",
    specifications: attributes.specifications || "",
    condition: row.condition || "new",
    size: variant.size || "",
    unit: variant.unit || "per item",
    price: Number(row.price_minor_units) / 100,
    stock: row.available_quantity,
    imagePath: row.image_path,
    imageAssetId: row.image_asset_id,
    imageUrl,
    checked: "Live listing",
    seller: "Your verified stall",
    rating: "New",
    note: "Verified trader",
  };
}

export async function loadMerchantProducts() {
  const data = await apiRequest("merchant/products");
  return data.map(parseMerchantProduct);
}

export async function saveMerchantProduct(userId, form, existingProduct) {
  const photo = form.photo;
  let uploadedAsset = null;
  let saved = false;
  let cleanupWarning = "";
  try {
    if (photo) {
      validateMerchantProductPhoto(photo);
      uploadedAsset = await uploadMerchantCloudinaryAsset(photo, "product");
    }

    const categorySlug = categorySlugs[form.category];
    if (!categorySlug) throw new Error("Choose a valid product category.");
    await apiRequest("merchant/products", {
      method: "POST",
      body: {
        offerId: existingProduct?.id || null,
        name: form.name.trim(),
        category: form.category,
        description: form.description.trim(),
        brand: form.brand.trim(),
        size: form.size.trim(),
        origin: form.origin.trim(),
        specifications: form.specifications.trim(),
        condition: form.condition,
        unit: form.unit.trim(),
        imagePath: uploadedAsset?.publicId || existingProduct?.imagePath || null,
        imageAssetId: uploadedAsset?.assetId || existingProduct?.imageAssetId || null,
        priceMinorUnits: Math.round(Number(form.price) * 100),
        availableQuantity: Number(form.stock),
      },
    });
    saved = true;

    if (uploadedAsset && existingProduct?.imagePath) {
      try {
        if (isMerchantCloudinaryPublicId(existingProduct.imagePath)) {
          await deleteMerchantCloudinaryAsset(existingProduct.imagePath, "product");
        } else throw new Error("The previous product photo reference is not a valid Cloudinary asset.");
      } catch (cleanupError) {
        cleanupWarning = `Product saved, but old photo cleanup failed: ${cleanupError.message}`;
      }
    }
  } catch (saveError) {
    if (uploadedAsset && !saved) {
      try {
        await deleteMerchantCloudinaryAsset(uploadedAsset.publicId, "product");
      } catch (cleanupError) {
        throw new Error(`${saveError.message} Temporary photo cleanup also failed: ${cleanupError.message}`);
      }
    }
    throw saveError;
  }
  return cleanupWarning ? { warning: cleanupWarning } : null;
}

export function validateMerchantProductPhoto(photo) {
  if (!photo) return;
  if (!["image/jpeg", "image/png", "image/webp"].includes(photo.type)) {
    throw new Error("Product photos must be JPG, PNG, or WebP images.");
  }
  if (photo.size > MERCHANT_PRODUCT_IMAGE_MAX_BYTES) {
    throw new Error("Product photos must be 5 MB or smaller.");
  }
}
