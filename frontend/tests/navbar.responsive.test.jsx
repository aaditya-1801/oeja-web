import { configureStore } from '@reduxjs/toolkit';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { Provider } from 'react-redux';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  apiGet: vi.fn().mockResolvedValue({ data: [] }),
  apiPut: vi.fn(),
  endPhoneSession: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../src/services/api', () => ({
  default: { get: mocks.apiGet, put: mocks.apiPut },
}));

vi.mock('../src/services/phoneSession', () => ({
  endPhoneSession: mocks.endPhoneSession,
}));

import Navbar from '../src/components/common/Navbar.jsx';

const renderNavbar = (auth, initialEntry = '/') => {
  const store = configureStore({
    reducer: { auth: (state = auth) => state },
    preloadedState: { auth },
  });

  return render(
    <Provider store={store}>
      <MemoryRouter initialEntries={[initialEntry]}>
        <Navbar />
      </MemoryRouter>
    </Provider>,
  );
};

describe('responsive navbar authentication states', () => {
  beforeEach(() => {
    mocks.apiGet.mockReset().mockResolvedValue({ data: [] });
    mocks.apiPut.mockReset();
    mocks.endPhoneSession.mockReset().mockResolvedValue(undefined);
  });

  it('keeps public navigation, AskDoc, sign-in and registration available when signed out', () => {
    renderNavbar({ user: null, token: null, role: null, isAuthenticated: false });

    expect(screen.getByRole('link', { name: 'Sign In' }).getAttribute('href')).toBe('/login');
    expect(screen.getByRole('link', { name: 'Register' }).getAttribute('href')).toBe('/register');
    expect(screen.getByRole('link', { name: 'AskDoc' }).getAttribute('href')).toBe('/askdoc');

    fireEvent.click(screen.getByRole('button', { name: 'Open navigation menu' }));
    const menu = screen.getByRole('menu');
    expect(within(menu).getByRole('link', { name: 'About Us' }).getAttribute('href')).toBe('/about');
    expect(within(menu).getByRole('button', { name: 'Products' })).toBeTruthy();
    expect(within(menu).getByRole('button', { name: 'Platform' })).toBeTruthy();
    expect(within(menu).getByRole('link', { name: 'Explore Our Work' }).getAttribute('href')).toBe('/research');
    expect(within(menu).getByRole('link', { name: 'Team' }).getAttribute('href')).toBe('/team');
  });

  it('keeps role-specific links and notifications available to an authenticated Patient', () => {
    renderNavbar({
      user: { firstName: 'Aarav', role: 'Patient' },
      token: 'test-token',
      role: 'Patient',
      isAuthenticated: true,
    });

    expect(screen.getByText('Hello, Aarav')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'OejaScan' }).getAttribute('href')).toBe('/scan');
    expect(screen.getByRole('link', { name: 'AskDoc' }).getAttribute('href')).toBe('/askdoc');

    fireEvent.click(screen.getByRole('button', { name: 'Open navigation menu' }));
    const menu = screen.getByRole('menu');
    expect(within(menu).getByRole('link', { name: 'OejaScan' }).getAttribute('href')).toBe('/scan');
    expect(within(menu).getByRole('link', { name: 'Dashboard' }).getAttribute('href')).toBe('/patient/dashboard');
    const notifications = within(menu).getByRole('button', { name: 'Notifications', hidden: true });
    expect(notifications).toBeTruthy();
    fireEvent.click(notifications);
    expect(within(menu).getByText('No notifications yet.')).toBeTruthy();
    expect(within(menu).getByRole('button', { name: 'Logout' })).toBeTruthy();
  });

  it('truncates long authenticated names without hiding the full name from assistive users', () => {
    const firstName = 'AlexandriaMuchLongerThanTheNavbarCanShow';
    renderNavbar({
      user: { firstName, role: 'Patient' },
      token: 'test-token',
      role: 'Patient',
      isAuthenticated: true,
    });

    const greeting = screen.getByTitle(`Hello, ${firstName}`);
    expect(greeting.textContent).toBe(`Hello, ${firstName}`);
    expect(greeting.style.maxWidth).toBe('150px');
    expect(greeting.style.textOverflow).toBe('ellipsis');
    expect(greeting.style.overflow).toBe('hidden');
  });

  it('removes the demo suffix from the authenticated navbar greeting only', () => {
    renderNavbar({
      user: { firstName: 'Rekha Demo', role: 'Patient' },
      token: 'test-token',
      role: 'Patient',
      isAuthenticated: true,
    });

    expect(screen.getByTitle('Hello, Rekha').textContent).toBe('Hello, Rekha');

    fireEvent.click(screen.getByRole('button', { name: 'Open navigation menu' }));
    const menu = screen.getByRole('menu');
    const menuGreeting = within(menu).getByTitle('Hello, Rekha');
    expect(menuGreeting.textContent).toBe('Hello, Rekha');
  });

  it('shows the radiology action only for Doctor and Admin roles', () => {
    renderNavbar({
      user: { firstName: 'Admin', role: 'Admin' },
      token: 'test-token',
      role: 'Admin',
      isAuthenticated: true,
    });

    expect(screen.getByRole('link', { name: 'Scan Doctor' }).getAttribute('href')).toBe('/radiology');
    expect(screen.queryByRole('link', { name: 'OejaScan' })).toBeNull();
  });
});
