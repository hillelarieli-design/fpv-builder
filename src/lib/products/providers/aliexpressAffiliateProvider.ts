import type { ProductFilters, ProductPage, ProductProvider, ProductQuery } from "@/types/product";

/**
 * Wraps AliExpress's official Affiliate/Open-Platform API. Requires the user's own
 * approved affiliate account credentials — never provisioned by this app. When the
 * env vars are unset, isAvailable() short-circuits false so the provider chain skips
 * straight to the next tier at zero cost.
 */
export class AliExpressAffiliateApiProvider implements ProductProvider {
  id = "aliexpress_affiliate";

  private get appKey() {
    return process.env.ALIEXPRESS_APP_KEY;
  }
  private get appSecret() {
    return process.env.ALIEXPRESS_APP_SECRET;
  }
  private get trackingId() {
    return process.env.ALIEXPRESS_TRACKING_ID;
  }

  async isAvailable(): Promise<boolean> {
    return Boolean(this.appKey && this.appSecret && this.trackingId);
  }

  async search(query: ProductQuery, _filters: ProductFilters, _cursor: string | null): Promise<ProductPage> {
    // Not implemented: requires a signed request against AliExpress's Open Platform
    // product-query API using appKey/appSecret/trackingId. isAvailable() guards this
    // path so it is never reached without real credentials configured.
    throw new Error(`AliExpress affiliate API not configured for query: ${query.freeTextQuery}`);
  }
}
