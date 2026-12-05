export function buildAliExpressSearchUrl(query: string): string {
  return `https://www.aliexpress.com/wholesale?SearchText=${encodeURIComponent(query)}`;
}

export function buildPlaceholderImageUrl(title: string): string {
  const label = encodeURIComponent(title.slice(0, 24));
  return `https://placehold.co/300x300/1e293b/e2e8f0?text=${label}`;
}
