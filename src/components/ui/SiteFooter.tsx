/**
 * Small print on every page: the checks are careful but not a promise, prices move, and the site
 * sells nothing. Kept quiet on purpose: one muted paragraph, never a banner.
 */
export function SiteFooter() {
  return (
    <footer className="mt-auto border-t border-line px-4 pb-28 pt-5 sm:pb-6">
      <p className="mx-auto max-w-3xl text-center text-[11px] leading-relaxed text-muted">
        FPV Builder checks every part against the others, but it can still be wrong. Check each part&rsquo;s
        own specs before you buy. We aren&rsquo;t responsible for parts that don&rsquo;t fit, prices that have
        changed, or anything you buy from a shop. Prices are what each shop showed when it was checked. FPV
        Builder sells nothing and isn&rsquo;t linked to any shop or brand.
      </p>
    </footer>
  );
}
