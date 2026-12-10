import type React from "react";
import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export const DEFAULT_PRODUCT_IMAGE_FALLBACK =
  "/uploads/products/19-bat-an-gom-su-chan-go-chong-truot/1.jpg";

function getRemoteUploadsUrl(src: string): string | null {
  if (typeof window === "undefined" || !src.startsWith("/uploads/")) {
    return null;
  }
  const apiBase = String(import.meta.env.VITE_API_BASE_URL || "").trim();
  if (!apiBase) return null;
  try {
    const apiOrigin = new URL(apiBase, window.location.origin).origin;
    if (apiOrigin && apiOrigin !== window.location.origin) {
      return `${apiOrigin}${src}`;
    }
  } catch {
    // ignore malformed API URL
  }
  return null;
}

/**
 * Safely swaps broken product image elements to a remote upload origin, secondary
 * fallback, or default local fallback without triggering infinite onError loops.
 */
export function handleProductImageError(
  e: React.SyntheticEvent<HTMLImageElement>,
  fallbackSrc?: string,
): void {
  const img = e.currentTarget;
  const currentAttr = img.getAttribute("src") || "";
  if (!img.dataset.remoteTried) {
    const remoteUrl = getRemoteUploadsUrl(currentAttr);
    if (remoteUrl && remoteUrl !== currentAttr) {
      img.dataset.remoteTried = "1";
      img.src = remoteUrl;
      return;
    }
  }
  const step = Number(img.dataset.fallbackStep || "0");
  if (step === 0 && fallbackSrc && currentAttr !== fallbackSrc) {
    img.dataset.fallbackStep = "1";
    img.src = fallbackSrc;
    return;
  }
  if (step < 2 && currentAttr !== DEFAULT_PRODUCT_IMAGE_FALLBACK) {
    img.dataset.fallbackStep = "2";
    img.src = DEFAULT_PRODUCT_IMAGE_FALLBACK;
  }
}
