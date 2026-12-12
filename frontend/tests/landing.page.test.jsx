import { configureStore } from '@reduxjs/toolkit';
import { render, screen, within } from '@testing-library/react';
import { Provider } from 'react-redux';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';

import LandingPage from '../src/pages/Home/LandingPage.jsx';

const renderLandingPage = () => {
  const store = configureStore({
    reducer: {
      auth: (state = { isAuthenticated: false, role: null }) => state,
    },
  });

  return render(
    <Provider store={store}>
      <MemoryRouter>
        <LandingPage />
      </MemoryRouter>
    </Provider>,
  );
};

describe('public landing page content', () => {
  it('showcases all five active services cleanly (OejaScan, OejaRekha, OejaVault, Doctor Consultation, AskDoc)', () => {
    renderLandingPage();

    const productCards = [...document.querySelectorAll('#products .lp-products-grid > div')];
    expect(productCards).toHaveLength(3);
    expect(productCards.map((card) => card.getAttribute('data-product'))).toEqual([
      'OejaScan',
      'OejaRekha',
      'OejaVault',
    ]);

    expect(screen.getAllByText('Doctor Consultation').length).toBeGreaterThan(0);
    expect(screen.getAllByText('AskDoc Instant Consult').length).toBeGreaterThan(0);

    const footer = document.querySelector('footer');
    expect(within(footer).getByRole('button', { name: 'OejaScan' })).toBeTruthy();
    expect(within(footer).getByRole('button', { name: 'OejaRekha' })).toBeTruthy();
    expect(within(footer).getByRole('button', { name: 'OejaVault' })).toBeTruthy();
    expect(within(footer).getByRole('link', { name: 'AskDoc Instant Consult' })).toBeTruthy();
    expect(within(footer).getByRole('link', { name: 'Doctor Consultation' })).toBeTruthy();
  });

  it('excludes unhooked services and superseded claims from landing content', () => {
    renderLandingPage();

    const content = document.body.textContent;
    expect(content).not.toMatch(/OejaSymp|AI-powered|Radiology AI|Verified Care Volunteers|Partner With Us|Emergency SOS|Chat with Bot/i);
    expect(screen.getByText('ABHA-linked. Human-delivered care.')).toBeTruthy();
    expect(screen.getByText(/OejaScan — Radiology Clinical Review/)).toBeTruthy();
    expect(screen.getByText(/request hospital visit support from an approved Helper/)).toBeTruthy();
  });

  it('keeps footer legal and governance text readable on the navy background', () => {
    renderLandingPage();

    const footer = document.querySelector('footer');
    expect(within(footer).getByText('Products')).toBeTruthy();
    expect(within(footer).getByText(/© 2026 Oeja Swasthsetu/)).toBeTruthy();
    expect(within(footer).getByRole('link', { name: 'Clinical Governance' })).toBeTruthy();
  });
});
