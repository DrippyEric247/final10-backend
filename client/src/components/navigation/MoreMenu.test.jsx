import React, { StrictMode } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, useLocation, useNavigate } from 'react-router-dom';
import { MoreMenuProvider } from '../../context/MoreMenuContext';
import Navigation from '../Navigation';
import MoreMenuOverlayHost from './MobileMoreMenuOverlay';

jest.mock('../../context/AuthContext', () => ({ useAuth: () => ({}) }));
jest.mock('../../lib/api', () => ({}));
jest.mock('../BugReportModal', () => ({ isOpen }) => (
  isOpen ? <div data-testid="bug-report" /> : null
));

const root = document.documentElement;
const mobileLock = 'f10-mobile-more-modal-open';
const originalMatchMedia = window.matchMedia;
const originalDialog = Object.getOwnPropertyDescriptors(HTMLDialogElement.prototype);
let changeWidth;
let showModal;
let closeModal;

function renderMenu({ mobile = false } = {}) {
  const listeners = new Set();
  const media = {
    matches: mobile,
    addEventListener: (_, listener) => listeners.add(listener),
    removeEventListener: (_, listener) => listeners.delete(listener),
  };
  window.matchMedia = jest.fn(() => media);
  changeWidth = (matches) => {
    act(() => {
      media.matches = matches;
      listeners.forEach((listener) => listener());
    });
  };

  function Page() {
    const navigate = useNavigate();
    const { pathname } = useLocation();
    return (
      <>
        {pathname !== '/no-nav' && <>
          <Navigation />
          <MoreMenuOverlayHost />
        </>}
        <button onClick={() => navigate('/no-nav')}>Leave page</button>
        <button onClick={() => navigate(-1)}>Go back</button>
      </>
    );
  }

  return render(
    <StrictMode>
      <MemoryRouter>
        <MoreMenuProvider><Page /></MoreMenuProvider>
      </MemoryRouter>
    </StrictMode>
  );
}

beforeEach(() => {
  window.sessionStorage.clear();
  // jsdom does not implement dialog's top layer. The browser smoke test
  // exercises actual modal focus, scrolling, and touch hit testing.
  showModal = jest.fn(function () { this.setAttribute('open', ''); });
  closeModal = jest.fn(function () { this.removeAttribute('open'); });
  Object.defineProperties(HTMLDialogElement.prototype, {
    showModal: { configurable: true, value: showModal },
    close: { configurable: true, value: closeModal },
  });
});

afterEach(() => {
  window.matchMedia = originalMatchMedia;
  for (const name of ['showModal', 'close']) {
    if (originalDialog[name]) Object.defineProperty(HTMLDialogElement.prototype, name, originalDialog[name]);
    else delete HTMLDialogElement.prototype[name];
  }
});

const trigger = () => document.querySelector('.nav-more-toggle');
const desktopPanel = () => document.getElementById('nav-more-panel');
const mobileDialog = () => document.getElementById('f10-mobile-more-dialog');

it('toggles desktop More repeatedly with no page lock and dismisses on outside click or Escape', () => {
  renderMenu();
  const bodyStyles = document.body.style.cssText;
  for (let i = 0; i < 32; i += 1) {
    fireEvent.click(trigger());
    expect(desktopPanel()).not.toBeNull();
    expect(mobileDialog()).toBeNull();
    expect(root.classList.contains(mobileLock)).toBe(false);
    expect(document.body.style.cssText).toBe(bodyStyles);
    expect(document.querySelector('.main-navigation--collapsed')).toBeNull();
    fireEvent.click(trigger());
    expect(desktopPanel()).toBeNull();
  }
  fireEvent.click(trigger());
  fireEvent.click(desktopPanel().querySelector('.nav-more-section__title'));
  expect(desktopPanel()).not.toBeNull();
  fireEvent.click(screen.getByText('Go back').parentElement);
  expect(desktopPanel()).toBeNull();

  fireEvent.click(trigger());
  desktopPanel().querySelector('a').focus();
  fireEvent.keyDown(document.activeElement, { key: 'Escape' });
  expect(desktopPanel()).toBeNull();
  expect(document.activeElement).toBe(trigger());
  expect(showModal).not.toHaveBeenCalled();
});

it('releases the mobile lock on close, resize, navigation and unmount without restoring stale inline styles', () => {
  const view = renderMenu({ mobile: true });
  fireEvent.click(trigger());
  expect(mobileDialog().open).toBe(true);
  expect(root.classList.contains(mobileLock)).toBe(true);

  document.body.style.overflow = 'clip';
  fireEvent.click(screen.getByRole('button', { name: 'Close More menu' }));
  expect(mobileDialog()).toBeNull();
  expect(root.classList.contains(mobileLock)).toBe(false);
  expect(document.body.style.overflow).toBe('clip');
  document.body.style.removeProperty('overflow');
  expect(document.activeElement).toBe(trigger());

  fireEvent.click(trigger());
  changeWidth(false);
  expect(mobileDialog()).toBeNull();
  expect(desktopPanel()).toBeNull();
  expect(root.classList.contains(mobileLock)).toBe(false);

  fireEvent.click(trigger());
  expect(desktopPanel()).not.toBeNull();
  changeWidth(true);
  expect(mobileDialog()).toBeNull();
  expect(desktopPanel()).toBeNull();

  fireEvent.click(trigger());
  fireEvent.click(screen.getByText('Leave page'));
  expect(trigger()).toBeNull();
  expect(root.classList.contains(mobileLock)).toBe(false);
  fireEvent.click(screen.getByText('Go back'));
  expect(mobileDialog()).toBeNull();

  fireEvent.click(trigger());
  view.unmount();
  expect(root.classList.contains(mobileLock)).toBe(false);
  expect(root.classList.contains('f10-nav-more-open')).toBe(false);
  expect(closeModal).toHaveBeenCalledTimes(showModal.mock.calls.length);
});

it('closes the mobile menu before showing Report Bug', () => {
  renderMenu({ mobile: true });
  fireEvent.click(trigger());
  fireEvent.click(mobileDialog().querySelector('.nav-item--bug-report'));
  expect(mobileDialog()).toBeNull();
  expect(root.classList.contains(mobileLock)).toBe(false);
  expect(screen.getByTestId('bug-report')).not.toBeNull();
});
