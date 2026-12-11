import { starterProducts } from "../data.js";
import { apiRequest } from "./api.js";
import { getMerchantCloudinaryImageUrl, isMerchantCloudinaryPublicId } from "./cloudinary.js";

function normalizeCategory(name) {
  const value = (name || "").toLowerCase();
  if (value.includes("produce")) return "Produce";
  if (value.includes("grain") || value.includes("rice")) return "Grains";
  if (value.includes("pantry")) return "Pantry";
  if (value.includes("protein") || value.includes("fish") || value.includes("meat")) return "Protein";
  if (value.includes("household")) return "Household";
  return "All items";
}

function fallbackImage(category) {
  return starterProducts.find(product => product.category === category)?.image || starterProducts[0].image;
}

export async function loadPublicProducts() {
  const products = await apiRequest("catalog");
  return products.map(product => {
    const category = normalizeCategory(product.category);
    return {
      ...product,
      category,
      imageUrl: isMerchantCloudinaryPublicId(product.imagePath)
        ? getMerchantCloudinaryImageUrl(product.imagePath)
        : null,
      image: fallbackImage(category),
    };
  });
}
