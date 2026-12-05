/**
 * Módulo de ventas: presupuestos, descuento como línea y conversión con prorrateo.
 */

export {
  addQuoteLine,
  assertSaleBalanced,
  authorizeQuote,
  cancelSale,
  convertQuote,
  createQuote,
  getDiscountCap,
  getQuote,
  type SalesContext,
  salesForPatient,
  setDiscountCap,
} from "./src/application/quote.ts";
export {
  assertCanAuthorize,
  assertCanConvert,
  assertDiscountWithinSubtotal,
  assertLine,
  buildSaleLines,
  type ConvertedLine,
  canConvert,
  discountPercent,
  exceedsDiscountCap,
  QUOTE_STATUSES,
  type QuoteLine,
  type QuoteStatus,
  quoteTotal,
} from "./src/domain/quote.ts";
export { salesRoutes } from "./src/interface/routes.ts";
