import type React from "react";
import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export const DEFAULT_PRODUCT_IMAGE_FALLBACK = "/images/prod-ceramic-bowl.jpg";

/**
 * Safely swaps broken product image elements to a secondary or default local fallback
 * without triggering infinite onError loops.
 */
export function handleProductImageError(
  e: React.SyntheticEvent<HTMLImageElement>,
  fallbackSrc?: string,
): void {
  const img = e.currentTarget;
  const step = Number(img.dataset.fallbackStep || "0");
  if (step === 0 && fallbackSrc && img.getAttribute("src") !== fallbackSrc) {
    img.dataset.fallbackStep = "1";
    img.src = fallbackSrc;
    return;
  }
  if (step < 2 && img.getAttribute("src") !== DEFAULT_PRODUCT_IMAGE_FALLBACK) {
    img.dataset.fallbackStep = "2";
    img.src = DEFAULT_PRODUCT_IMAGE_FALLBACK;
  }
}
