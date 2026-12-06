import { configureStore } from '@reduxjs/toolkit';
import { render, screen, within } from '@testing-library/react';
import { Provider } from 'react-redux';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../src/components/emergency/EmergencyTrigger.jsx', () => ({
  default: () => null,
}));

import LandingPage from '../src/pages/Home/LandingPage.jsx';

const renderLandingPage = () => {
  const store = configureStore({
    reducer: {
      auth: (state = { isAuthenticated: false }) => state,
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
  it('shows only the three retained products in the requested order and themes', () => {
    renderLandingPage();

    const cards = [...document.querySelectorAll('#products .lp-products-grid > div')];
    expect(cards).toHaveLength(3);
    expect(cards.map((card) => card.textContent.match(/Oeja(?:Scan|Rekha|Vault)/)?.[0])).toEqual([
      'OejaScan',
      'OejaRekha',
      'OejaVault',
    ]);
    expect(cards[0].style.background).toContain('#0d4fb3');
    expect(cards[1].style.background).toBe('rgb(255, 255, 255)');
    expect(cards[2].style.background).toContain('#fff9df');

    const footer = document.querySelector('footer');
    expect(within(footer).getByRole('button', { name: 'OejaScan' })).toBeTruthy();
    expect(within(footer).getByRole('button', { name: 'OejaRekha' })).toBeTruthy();
    expect(within(footer).getByRole('button', { name: 'OejaVault' })).toBeTruthy();
  });

  it('removes superseded product and unverified claims from landing content', () => {
    renderLandingPage();

    const content = document.body.textContent;
    expect(content).not.toMatch(/OejaSymp|AI-powered|Radiology AI|proprietary Indian health datasets|Triage System|Research-First Strategy|low-bandwidth|Offline-first/i);
    expect(content).not.toMatch(/AI Diagnostic Accuracy|Platform Development|Language Coverage|Volunteer Network Reach/);
    expect(screen.getByText('ABHA-linked. Human-delivered care.')).toBeTruthy();
    expect(screen.getByText('OejaScan — Radiology')).toBeTruthy();
    expect(screen.getByText('Verified Care Volunteers')).toBeTruthy();
    expect(screen.getByText(/request hospital visit support from an approved Helper/)).toBeTruthy();
    expect(screen.queryByText(/connect with a verified care volunteer/i)).toBeNull();
    expect(within(document.querySelector('footer')).queryByText('Services', { exact: true })).toBeNull();
  });

  it('keeps footer labels and legal text readable on the navy background', () => {
    renderLandingPage();

    const footer = document.querySelector('footer');
    expect(within(footer).getByText('Products').style.color).toBe('rgba(200, 222, 244, 0.74)');
    expect(within(footer).getByText('General').style.color).toBe('rgba(200, 222, 244, 0.66)');
    expect(within(footer).getByText(/© 2025/).style.color).toBe('rgba(200, 222, 244, 0.58)');
    expect(within(footer).getByRole('link', { name: 'Privacy Policy' }).style.color).toBe('rgba(200, 222, 244, 0.76)');
    expect(within(footer).getByRole('link', { name: 'Terms of Use' }).style.color).toBe('rgba(200, 222, 244, 0.76)');
  });
});
