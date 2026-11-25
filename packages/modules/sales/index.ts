/**
 * Módulo de ventas: presupuestos, descuento como línea y conversión con prorrateo.
 */

export {
  addQuoteLine,
  assertSaleBalanced,
  cancelSale,
  convertQuote,
  createQuote,
  getQuote,
  type SalesContext,
  salesForPatient,
} from "./src/application/quote.ts";
export {
  assertCanConvert,
  assertDiscountWithinSubtotal,
  assertLine,
  buildSaleLines,
  type ConvertedLine,
  canConvert,
  discountPercent,
  QUOTE_STATUSES,
  type QuoteLine,
  type QuoteStatus,
  quoteTotal,
} from "./src/domain/quote.ts";
export { salesRoutes } from "./src/interface/routes.ts";
