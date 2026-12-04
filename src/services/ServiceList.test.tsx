import { render, screen, within } from '@testing-library/react';

import { ServiceList } from './ServiceList';

describe('ServiceList', () => {
  it('shows one entry per service, in the given order', () => {
    const services = [
      { name: 'auth', label: 'Authentification' },
      { name: 'storage', label: 'Stockage' },
    ];

    render(<ServiceList services={services} />);

    const entries = within(screen.getByRole('navigation', { name: 'Services' })).getAllByRole(
      'listitem',
    );
    expect(entries.map((entry) => entry.textContent)).toEqual(['Authentification', 'Stockage']);
  });
});
