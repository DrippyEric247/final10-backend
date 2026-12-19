import React, {
  createContext,
  useCallback,
  useContext,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useLocation } from 'react-router-dom';
import { useMediaQuery } from '../hooks/useMediaQuery';

const MoreMenuContext = createContext(null);
const MOBILE_NAV_MQ = '(max-width: 768px)';

export function MoreMenuProvider({ children }) {
  const location = useLocation();
  const isMobile = useMediaQuery(MOBILE_NAV_MQ);
  const [openScope, setOpenScope] = useState(null);
  const [reportLocation, setReportLocation] = useState(null);
  const isOpen = openScope?.location === location && openScope.isMobile === isMobile;
  const isReportOpen = reportLocation === location;
  const isOpenRef = useRef(false);
  const triggerRef = useRef(null);

  useLayoutEffect(() => {
    isOpenRef.current = isOpen;
  }, [isOpen]);

  useLayoutEffect(() => {
    if (!isOpen) return undefined;
    const root = document.documentElement;
    root.classList.add('f10-nav-more-open');
    return () => root.classList.remove('f10-nav-more-open');
  }, [isOpen]);

  // Hide stale UI on the first render after navigation or a breakpoint
  // change, then discard the old scope so browser Back cannot reopen it.
  useLayoutEffect(() => {
    if (openScope && !isOpen) setOpenScope(null);
    if (reportLocation && !isReportOpen) setReportLocation(null);
  }, [openScope, isOpen, reportLocation, isReportOpen]);

  const closeMore = useCallback(() => setOpenScope(null), []);
  const toggleMore = useCallback(() => {
    setOpenScope((scope) => (
      scope?.location === location && scope.isMobile === isMobile ? null : { location, isMobile }
    ));
  }, [location, isMobile]);
  const openReport = useCallback(() => {
    closeMore();
    setReportLocation(location);
  }, [closeMore, location]);
  const closeReport = useCallback(() => setReportLocation(null), []);

  const value = useMemo(
    () => ({
      isOpen,
      isOpenRef,
      triggerRef,
      isMobile,
      closeMore,
      toggleMore,
      isReportOpen,
      openReport,
      closeReport,
    }),
    [isOpen, isMobile, closeMore, toggleMore, isReportOpen, openReport, closeReport]
  );

  return <MoreMenuContext.Provider value={value}>{children}</MoreMenuContext.Provider>;
}

export function useMoreMenu() {
  const ctx = useContext(MoreMenuContext);
  if (!ctx) {
    throw new Error('useMoreMenu must be used within MoreMenuProvider');
  }
  return ctx;
}
