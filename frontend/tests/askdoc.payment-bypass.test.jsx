import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { resolveAskDocPaymentTestMode } from '../src/pages/AskDoc/askdoc.constants';
import StepPayment from '../src/pages/AskDoc/components/StepPayment';

describe('AskDoc dev Razorpay bypass', () => {
  it('bypasses Razorpay automatically in development when env flag is unset', () => {
    expect(resolveAskDocPaymentTestMode({ DEV: true })).toBe(true);
  });

  it('allows opting out of Razorpay bypass in development via env flag', () => {
    expect(
      resolveAskDocPaymentTestMode({
        DEV: true,
        VITE_ASKDOC_PAYMENT_TEST_MODE: 'false',
      })
    ).toBe(false);
  });

  it('never auto-bypasses Razorpay in production builds when env flag is unset', () => {
    expect(resolveAskDocPaymentTestMode({ DEV: false })).toBe(false);
  });

  it('honors explicit VITE_ASKDOC_PAYMENT_TEST_MODE=true override', () => {
    expect(
      resolveAskDocPaymentTestMode({
        DEV: false,
        VITE_ASKDOC_PAYMENT_TEST_MODE: 'true',
      })
    ).toBe(true);
  });

  it('renders dev bypass notice and triggers onPay without Razorpay in dev bypass mode', () => {
    const onPay = vi.fn();
    render(
      <StepPayment
        consultationFee={100}
        isPaymentTestMode={true}
        loadingPayment={false}
        orderId=""
        onPay={onPay}
      />
    );

    expect(screen.getByText(/Dev Mode Active/i)).toBeTruthy();
    const button = screen.getByRole('button', { name: /Continue Without Payment \(Dev Bypass\)/i });
    fireEvent.click(button);
    expect(onPay).toHaveBeenCalledTimes(1);
  });

  it('renders normal Pay & Continue UI when dev bypass is off', () => {
    render(
      <StepPayment
        consultationFee={100}
        isPaymentTestMode={false}
        loadingPayment={false}
        orderId=""
        onPay={vi.fn()}
      />
    );

    expect(screen.queryByText(/Dev Mode Active/i)).toBeNull();
    expect(screen.getByRole('button', { name: /Pay & Continue/i })).toBeTruthy();
  });
});
