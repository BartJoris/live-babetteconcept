import { describe, expect, it } from 'vitest';
import {
  countRealProducts,
  loadPendingOrders,
  productOrderLines,
  type PendingOrdersOdooCall,
  type PendingOrdersOdooCallParams,
} from './pendingOrders';

function domainHasIdIn(args: unknown[], expectedIds: number[]): boolean {
  const domain = args[0];
  if (!Array.isArray(domain)) return false;
  const clause = domain.find(
    (item) => Array.isArray(item) && item[0] === 'id' && item[1] === 'in'
  );
  if (!clause || !Array.isArray(clause[2])) return false;
  return expectedIds.every((id) => (clause[2] as number[]).includes(id));
}

describe('loadPendingOrders', () => {
  it('loads ten orders with four Odoo roundtrips instead of one per order', async () => {
    const calls: Array<{ model: string; method: string }> = [];

    const odooCall: PendingOrdersOdooCall = async <T>(params: PendingOrdersOdooCallParams) => {
      calls.push({ model: params.model, method: params.method });

      switch (params.model) {
        case 'sale.order':
          expect((params.kwargs?.fields as string[] | undefined)?.slice(-5)).toEqual([
            'carrier_id',
            'x_studio_geschenkverpakking',
            'x_studio_welke_artikelen_inpakken',
            'x_studio_persoonlijke_boodschap',
            'x_studio_factuur_gewenst',
          ]);
          return Array.from({ length: 10 }, (_, i) => ({
            id: i + 1,
            name: `SO${i + 1}`,
            date_order: '2026-08-27 10:00:00',
            amount_total: 10 + i,
            partner_id: [100 + i, `Klant ${i}`],
            state: 'sale',
            website_id: [1, 'Webshop'],
            carrier_id: i === 0 ? [643, 'Verzenden via Bpost'] : false,
            x_studio_geschenkverpakking: i === 0 ? 'some_items' : false,
            x_studio_welke_artikelen_inpakken: i === 0 ? 'Alleen de broek' : false,
            x_studio_persoonlijke_boodschap: i === 0 ? 'Veel plezier!' : false,
            x_studio_factuur_gewenst: i === 0,
          })) as T;
        case 'res.partner':
          expect(domainHasIdIn(params.args, [100, 101, 109])).toBe(true);
          return Array.from({ length: 10 }, (_, i) => ({
            id: 100 + i,
            name: `Klant ${i}`,
            email: `klant${i}@example.com`,
            phone: '0470000000',
            street: 'Kerkstraat 1',
            city: 'Gent',
            zip: '9000',
            country_id: [21, 'België'],
          })) as T;
        case 'sale.order.line':
          return [
            ...Array.from({ length: 10 }, (_, i) => ({
              order_id: [i + 1, `SO${i + 1}`],
              product_id: [500 + i, `Product ${i}`],
              product_uom_qty: 1,
              price_unit: 10 + i,
              price_total: 10 + i,
              is_delivery: false,
            })),
            {
              order_id: [1, 'SO1'],
              product_id: [6078, '[SHIPMENT] Shipping'],
              product_uom_qty: 1,
              price_unit: 9.63,
              price_total: 9.63,
              is_delivery: true,
            },
          ] as T;
        case 'stock.picking':
          return [
            { sale_id: [1, 'SO1'], state: 'assigned' },
            { sale_id: [2, 'SO2'], state: 'done' },
          ] as T;
        default:
          throw new Error(`Unexpected model ${params.model}`);
      }
    };

    const orders = await loadPendingOrders(odooCall, 1, 'secret');

    expect(calls).toHaveLength(4);
    expect(calls.map((c) => c.model).sort()).toEqual([
      'res.partner',
      'sale.order',
      'sale.order.line',
      'stock.picking',
    ]);
    expect(orders).toHaveLength(10);
    expect(orders[0].name).toBe('SO1');
    expect(orders[0].partner_name).toBe('Klant 0');
    expect(orders[0].partner_email).toBe('klant0@example.com');
    expect(orders[0].partner_country).toBe('België');
    expect(orders[0].picking_state).toBe('assigned');
    expect(orders[0].carrier_name).toBe('Verzenden via Bpost');
    expect(orders[0].gift_wrap).toBe('some_items');
    expect(orders[0].gift_wrap_items).toBe('Alleen de broek');
    expect(orders[0].personal_message).toBe('Veel plezier!');
    expect(orders[0].invoice_requested).toBe(true);
    expect(orders[0].order_line).toHaveLength(2);
    expect(productOrderLines(orders[0])).toHaveLength(1);
    expect(productOrderLines(orders[0])).toEqual([
      {
        product_id: [500, 'Product 0'],
        product_uom_qty: 1,
        price_unit: 10,
        price_total: 10,
        is_delivery: false,
      },
    ]);
    expect(countRealProducts(orders[0].order_line)).toBe(1);
    expect(orders[1].picking_state).toBe('done');
    expect(orders[1].carrier_name).toBeNull();
    expect(orders[1].gift_wrap).toBeNull();
    expect(orders[1].invoice_requested).toBe(false);
    expect(orders[2].picking_state).toBeNull();
  });

  it('skips partner, line and picking calls when there are no orders', async () => {
    const calls: string[] = [];
    const odooCall: PendingOrdersOdooCall = async <T>(params: PendingOrdersOdooCallParams) => {
      calls.push(params.model);
      if (params.model === 'sale.order') return [] as T;
      throw new Error(`Unexpected extra call to ${params.model}`);
    };

    const orders = await loadPendingOrders(odooCall, 1, 'secret');
    expect(orders).toEqual([]);
    expect(calls).toEqual(['sale.order']);
  });
});

describe('countRealProducts', () => {
  it('skips delivery, pickup and discount lines', () => {
    expect(
      countRealProducts([
        {
          product_id: [1, 'Broek'],
          product_uom_qty: 1,
          price_unit: 40,
          price_total: 40,
          is_delivery: false,
        },
        {
          product_id: [2, '[SHIPMENT] Shipping'],
          product_uom_qty: 1,
          price_unit: 6,
          price_total: 6,
          is_delivery: true,
        },
        {
          product_id: [3, '[PICKUP] Afhalen'],
          product_uom_qty: 1,
          price_unit: 0,
          price_total: 0,
          is_delivery: false,
        },
        {
          product_id: [4, 'Koppelverkoop korting'],
          product_uom_qty: 1,
          price_unit: -5,
          price_total: -5,
          is_delivery: false,
        },
      ])
    ).toBe(1);
  });
});
