// The customer's cart lives in the browser (per signed-in email) until the order is placed.
// Stock and prices shown here are a snapshot; the API re-checks both when the order is placed.

import { session } from './session.js';

const MAX_PER_LINE = 100; // matches CreateOrderRequestValidator
const listeners = new Set();

const storageKey = () => `om.cart.${session.email}`;

function read() {
  try { return JSON.parse(localStorage.getItem(storageKey())) ?? []; } catch { return []; }
}

function write(lines) {
  try { localStorage.setItem(storageKey(), JSON.stringify(lines)); } catch { /* storage disabled */ }
  listeners.forEach(fn => fn(lines));
}

export const lineLimit = stock => Math.max(0, Math.min(MAX_PER_LINE, stock));

export const cart = {
  lines: read,
  count: () => read().reduce((sum, l) => sum + l.quantity, 0),
  replace: lines => write(lines),
  clear: () => write([]),
  onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }
};

/** Adds a product to a list of lines (used by both the cart and the admin order builder). */
export function addLine(lines, product, quantity = 1) {
  const limit = lineLimit(product.stockQuantity);
  const existing = lines.find(l => l.productId === product.id);
  if (existing) {
    existing.quantity = Math.min(limit, existing.quantity + quantity);
    existing.price = product.price;
    existing.stock = product.stockQuantity;
  } else if (limit > 0) {
    lines.push({
      productId: product.id,
      name: product.name,
      sku: product.sku,
      price: product.price,
      stock: product.stockQuantity,
      quantity: Math.min(limit, quantity)
    });
  }
  return lines;
}
