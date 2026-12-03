const CURRENCY_LOCALE_MAP: Record<string, string> = {
  INR: "en-IN",
  USD: "en-US",
  EUR: "de-DE",
  GBP: "en-GB",
  AED: "en-AE",
  CAD: "en-CA",
  AUD: "en-AU",
  SGD: "en-SG",
  JPY: "ja-JP",
};

const CURRENCY_SYMBOLS: Record<string, string> = {
  INR: "₹",
  USD: "$",
  EUR: "€",
  GBP: "£",
  AED: "AED ",
  CAD: "CA$",
  AUD: "AU$",
  SGD: "SG$",
  JPY: "¥",
};

const formatterCache = new Map<string, Intl.NumberFormat>();

function getCurrencyFormatter(
  locale: string,
  currency: string,
  minimumFractionDigits: number,
  options?: Intl.NumberFormatOptions
): Intl.NumberFormat {
  const maxDigits = options?.maximumFractionDigits ?? (currency === "JPY" ? 0 : 2);
  const minDigits = options?.minimumFractionDigits ?? minimumFractionDigits;
  // Cache default and custom option shapes separately to avoid re-allocating Intl.NumberFormat in tables.
  const cacheKey = options
    ? `${locale}:${currency}:${minDigits}:${maxDigits}:${JSON.stringify(options)}`
    : `${locale}:${currency}:${minDigits}:${maxDigits}`;
  let cached = formatterCache.get(cacheKey);
  if (!cached) {
    cached = new Intl.NumberFormat(locale, {
      style: "currency",
      currency,
      maximumFractionDigits: maxDigits,
      minimumFractionDigits: minDigits,
      ...options,
    });
    formatterCache.set(cacheKey, cached);
  }
  return cached;
}

/**
 * Format an amount in a given currency.
 * @param amount - The numerical amount to format
 * @param currency - 3-letter currency code (defaults to "INR")
 * @param options - Custom Intl formatting options
 */
export function formatCurrency(
  amount: number | null | undefined,
  currency: string = "INR",
  options?: Intl.NumberFormatOptions
): string {
  const numericAmount = Number(amount) || 0;
  const cleanCurrency = (currency || "INR").trim().toUpperCase();
  const locale = CURRENCY_LOCALE_MAP[cleanCurrency] || "en-US";
  const defaultMinDigits = Number.isInteger(numericAmount) ? 0 : 2;

  try {
    return getCurrencyFormatter(locale, cleanCurrency, defaultMinDigits, options).format(numericAmount);
  } catch {
    const symbol = CURRENCY_SYMBOLS[cleanCurrency] || `${cleanCurrency} `;
    return `${symbol}${numericAmount.toLocaleString()}`;
  }
}
