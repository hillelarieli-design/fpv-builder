import type { ProductFilters, ProductSortOption } from "@/types/product";
import type { SizeClass } from "@/types/parts";
import { SIZE_CLASS_LABELS } from "@/types/parts";

const SORT_OPTIONS: { value: ProductSortOption; label: string }[] = [
  { value: "price_asc", label: "Price: Low to High" },
  { value: "price_desc", label: "Price: High to Low" },
  { value: "rating_desc", label: "Best Rating" },
  { value: "orders_desc", label: "Most Orders" },
];

/**
 * The board's toolbar, field-guide style: toggles are pill chips that flip to solid ink when
 * on (rather than checkboxes), and the size lock is a flag-tinted tag so it reads as a fact
 * about the board, not a control you forgot to switch off.
 */
export function FilterSortBar({
  filters,
  onChange,
  lockedSizeClass,
  hideIncompatible,
  onHideIncompatibleChange,
}: {
  filters: ProductFilters;
  onChange: (f: ProductFilters) => void;
  /** Set once the build's size is chosen and this category is size-dependent. */
  lockedSizeClass?: SizeClass | null;
  hideIncompatible?: boolean;
  onHideIncompatibleChange?: (value: boolean) => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      {/* The size gate runs server-side, so out-of-class parts never arrive here at all.
          Without this tag the list simply looks short, with no way to tell that a filter
          is responsible — the lock has to be visible to be understood. */}
      {lockedSizeClass && (
        <span
          className="tag tag-flag"
          title={`Only parts that fit a ${SIZE_CLASS_LABELS[lockedSizeClass]} build are shown. Change your build size to see others.`}
        >
          🔒 {SIZE_CLASS_LABELS[lockedSizeClass]} only
        </span>
      )}

      <select
        value={filters.sort ?? ""}
        onChange={(e) => onChange({ ...filters, sort: (e.target.value || undefined) as ProductSortOption | undefined })}
        className="chip cursor-pointer"
        aria-label="Sort parts"
      >
        <option value="">Sort: Best for you</option>
        {SORT_OPTIONS.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>

      {onHideIncompatibleChange && (
        <button
          type="button"
          className="chip"
          aria-pressed={!!hideIncompatible}
          onClick={() => onHideIncompatibleChange(!hideIncompatible)}
        >
          Hide incompatible
        </button>
      )}

      <button
        type="button"
        className="chip"
        aria-pressed={!!filters.verifiedSellerOnly}
        onClick={() => onChange({ ...filters, verifiedSellerOnly: !filters.verifiedSellerOnly || undefined })}
      >
        Verified only
      </button>

      <input
        type="text"
        placeholder="Filter by brand…"
        aria-label="Filter by brand"
        value={filters.brand ?? ""}
        onChange={(e) => onChange({ ...filters, brand: e.target.value || undefined })}
        className="min-w-0 flex-1 rounded-sm border-[1.5px] border-line bg-paper px-3 py-1.5 text-[13px] placeholder:text-muted focus:border-ink focus:outline-none sm:max-w-[220px]"
      />
    </div>
  );
}
