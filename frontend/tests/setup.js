import { afterEach } from 'vitest';
import { cleanup } from '@testing-library/react';

if (!globalThis.IntersectionObserver) {
  globalThis.IntersectionObserver = class IntersectionObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
    takeRecords() { return []; }
  };
}

afterEach(() => {
  cleanup();
  localStorage.clear();
});
