import { cleanup } from '@testing-library/react';
import { afterEach, beforeEach, vi } from 'vitest';

// jsdom does not open modal dialogs.
HTMLDialogElement.prototype.showModal ??= function showModal(this: HTMLDialogElement) {
  this.open = true;
};
HTMLDialogElement.prototype.close ??= function close(this: HTMLDialogElement) {
  this.open = false;
  this.dispatchEvent(new Event('close'));
};

beforeEach(() => {
  window.localStorage.clear();
  window.sessionStorage.clear();
  window.location.hash = '';
  // No test may reach the network. Tests that need GitHub replace this.
  vi.stubGlobal('fetch', () => Promise.reject(new Error('Unexpected request')));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
