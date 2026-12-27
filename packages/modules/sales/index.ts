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
  duplicateQuote,
  getDiscountCap,
  getDiscountCapForRole,
  getQuote,
  listSaleReturns,
  returnSale,
  type SalesContext,
  salesForPatient,
  sendQuoteByEmail,
  setDiscountCap,
  setDiscountCapForRole,
} from "./src/application/quote.ts";
export {
  assertCanAuthorize,
  assertCanConvert,
  assertDiscountWithinSubtotal,
  assertLine,
  assertNotSelfAuthorized,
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
