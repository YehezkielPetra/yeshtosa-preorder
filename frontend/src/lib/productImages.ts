const DEFAULT_PRODUCT_IMAGES: Record<string, string> = {
  "gogos-pedas": "/images/gogos-pedas.jpg",
  "gogos-tidak-pedas": "/images/gogos-tidak-pedas.jpg",
  "gogos-request": "/images/gogos-request.jpg",
};

export function resolveProductImage(slug: string, imageUrl: string | null): string {
  if (imageUrl && imageUrl.trim().length > 0) {
    return imageUrl;
  }
  return DEFAULT_PRODUCT_IMAGES[slug] ?? "/images/hero-gogos.jpg";
}
