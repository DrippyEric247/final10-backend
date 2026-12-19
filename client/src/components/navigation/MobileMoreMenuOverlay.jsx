import React, { useLayoutEffect, useRef } from 'react';
import { X } from 'lucide-react';
import BugReportModal from '../BugReportModal';
import MoreMenuSections from './MoreMenuSections';
import { useMoreMenu } from '../../context/MoreMenuContext';
import '../../styles/MobileMoreMenuOverlay.css';

function MobileMoreDialog({ savedScrollTop, triggerRef, onDismiss }) {
  const dialogRef = useRef(null);
  const scrollRef = useRef(null);
  const dismissedRef = useRef(false);

  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    const scroller = scrollRef.current;
    const trigger = triggerRef.current;
    const root = document.documentElement;
    // The top layer keeps the app inert, independently of widget z-index.
    // CSS locks only the viewport, without modifying inline modal styles
    // or forcing the page back to a saved scroll position.
    dialog.showModal();
    root.classList.add('f10-mobile-more-modal-open');
    scroller.scrollTop = savedScrollTop.current;
    return () => {
      savedScrollTop.current = scroller.scrollTop;
      root.classList.remove('f10-mobile-more-modal-open');
      dialog.close();
      if (dismissedRef.current) trigger?.focus({ preventScroll: true });
    };
  }, [savedScrollTop, triggerRef]);

  const dismiss = () => {
    dismissedRef.current = true;
    onDismiss();
  };
  const dismissOnBlankArea = (event) => {
    if (event.target === event.currentTarget) dismiss();
  };

  return (
    <dialog
      id="f10-mobile-more-dialog"
      ref={dialogRef}
      className="f10-mobile-more-overlay"
      aria-labelledby="f10-mobile-more-title"
      onCancel={(event) => {
        event.preventDefault();
        dismiss();
      }}
      onClick={dismissOnBlankArea}
    >
      <header className="f10-mobile-more-header" onClick={dismissOnBlankArea}>
        <div className="f10-mobile-more-handle" aria-hidden />
        <h2 id="f10-mobile-more-title" className="f10-mobile-more-title">More</h2>
        <button
          type="button"
          className="f10-mobile-more-close"
          aria-label="Close More menu"
          onClick={dismiss}
        >
          <X size={22} strokeWidth={2.25} aria-hidden />
        </button>
      </header>
      <div
        ref={scrollRef}
        className="f10-mobile-more-scroll"
        onClick={dismissOnBlankArea}
      >
        <MoreMenuSections />
      </div>
    </dialog>
  );
}

export default function MoreMenuOverlayHost() {
  const { isOpen, isMobile, closeMore, triggerRef, isReportOpen, closeReport } = useMoreMenu();
  const savedScrollTop = useRef(0);

  return (
    <>
      {isOpen && isMobile ? (
        <MobileMoreDialog
          savedScrollTop={savedScrollTop}
          triggerRef={triggerRef}
          onDismiss={closeMore}
        />
      ) : null}
      <BugReportModal isOpen={isReportOpen} onClose={closeReport} />
    </>
  );
}
