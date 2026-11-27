import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { Provider } from 'react-redux';
import { configureStore } from '@reduxjs/toolkit';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../src/components/common/Navbar', () => ({ default: () => <nav>Navbar</nav> }));
vi.mock('../src/components/common/Footer', () => ({ default: () => <footer>Footer</footer> }));
vi.mock('../src/services/oejaScanService', () => ({
  default: {
    getBootstrap: vi.fn().mockResolvedValue({ data: { config: null, policies: [], bookableFamily: [] } }),
    getMyCases: vi.fn().mockResolvedValue({ data: { cases: [] } }),
  },
}));

const { default: ScanIntakePage } = await import('../src/pages/OejaScan/ScanIntakePage.jsx');

function createAuthStore() {
  return configureStore({
    reducer: {
      auth: () => ({
        isAuthenticated: true,
        role: 'Patient',
        user: { _id: 'u1', firstName: 'Ramesh', lastName: 'Kumar' },
      }),
    },
  });
}

describe('OejaScan Blueprint Intake Guardrails', () => {
  it('renders all 4 DPDP consent checkboxes unchecked by default (never pre-ticked)', async () => {
    render(
      <Provider store={createAuthStore()}>
        <MemoryRouter>
          <ScanIntakePage />
        </MemoryRouter>
      </Provider>
    );

    const secondOpinion = await screen.findByTestId('consent-second_opinion');
    const research = screen.getByTestId('consent-research');
    const abha = screen.getByTestId('consent-abha_link');
    const paidVault = screen.getByTestId('consent-paid_vault');

    expect(secondOpinion.checked).toBe(false);
    expect(research.checked).toBe(false);
    expect(abha.checked).toBe(false);
    expect(paidVault.checked).toBe(false);
  });

  it('displays the Call 108 urgent red-flag banner immediately when chest pain is typed', async () => {
    render(
      <Provider store={createAuthStore()}>
        <MemoryRouter>
          <ScanIntakePage />
        </MemoryRouter>
      </Provider>
    );

    const symptomInput = await screen.findByPlaceholderText(/Persistent dry cough/i);
    fireEvent.change(symptomInput, { target: { value: 'Severe chest pain since morning' } });

    expect(screen.getByText(/RED-FLAG SYMPTOM DETECTED/i)).toBeTruthy();
    expect(screen.getByText(/Call 108 Now/i)).toBeTruthy();
  });
});
