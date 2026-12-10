import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import '@testing-library/jest-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import WebshopordersBeheren from '@/pages/webshoporders-beheren';

vi.mock('@/lib/hooks/useAuth', () => ({
  useAuth: () => ({ isLoggedIn: true, isLoading: false }),
}));

const sampleOrder = {
  id: 42,
  name: 'S02158',
  date_order: '2026-11-14 18:30:00',
  amount_total: 49.63,
  partner_id: [7, 'Anna'],
  partner_name: 'Anna',
  partner_email: 'anna@example.com',
  partner_phone: '0470000000',
  partner_street: 'Kerkstraat 1',
  partner_city: 'Gent',
  partner_zip: '9000',
  partner_country: 'België',
  state: 'sale',
  website_id: [1, 'Webshop'],
  picking_state: 'assigned',
  carrier_id: [643, 'Verzenden via Bpost'],
  carrier_name: 'Verzenden via Bpost',
  gift_wrap: 'some_items',
  gift_wrap_items: 'Alleen de broek',
  personal_message: 'Veel plezier!',
  invoice_requested: true,
  order_line: [
    {
      product_id: [500, 'Broek'],
      product_uom_qty: 1,
      price_unit: 40,
      price_total: 40,
      is_delivery: false,
    },
    {
      product_id: [6078, '[SHIPMENT] Shipping'],
      product_uom_qty: 1,
      price_unit: 9.63,
      price_total: 9.63,
      is_delivery: true,
    },
  ],
};

describe('Webshoporders beheren', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('shows checkout extras, shipping method, and excludes delivery from the product count', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        json: async () => ({ orders: [sampleOrder] }),
      }))
    );

    const user = userEvent.setup();
    render(<WebshopordersBeheren />);

    expect(await screen.findByText('S02158')).toBeInTheDocument();
    expect(screen.getByText(/1 product/)).toBeInTheDocument();
    expect(screen.getByText(/Verzenden via Bpost/)).toBeInTheDocument();
    expect(screen.getByText(/Bepaalde artikelen inpakken/)).toBeInTheDocument();
    expect(screen.getByText(/Boodschap/)).toBeInTheDocument();
    expect(screen.getByText(/Factuur gewenst/)).toBeInTheDocument();

    await user.click(screen.getByText('S02158'));

    expect(screen.getByText('Alleen de broek')).toBeInTheDocument();
    expect(screen.getByText('Veel plezier!')).toBeInTheDocument();
    expect(screen.getByText(/Ja — controleer facturatiegegevens/)).toBeInTheDocument();
    expect(screen.getByText(/Verzendmethode:/)).toBeInTheDocument();
    expect(screen.getAllByText(/Verzenden via Bpost/)).toHaveLength(2);
  });
});
