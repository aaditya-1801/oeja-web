import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

const LONG_PRESS_MS = 450;
const MOVE_THRESHOLD_PX = 10;
const VIEWPORT_PADDING = 8;
const TOOLTIP_GAP = 8;

/**
 * Accessible, portal-rendered tooltip for patient portal services.
 * Supports desktop hover, keyboard focus, and mobile long-press without
 * triggering navigation on completed long-presses.
 */
const ServiceTooltip = ({
  content,
  placement = 'top',
  className = '',
  style,
  children,
}) => {
  const tooltipId = useId();
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState({ top: -9999, left: -9999 });

  const triggerRef = useRef(null);
  const tooltipRef = useRef(null);
  const pressTimerRef = useRef(null);
  const touchResetTimerRef = useRef(null);
  const touchStartPosRef = useRef({ x: 0, y: 0 });
  const longPressTriggeredRef = useRef(false);
  const touchActiveRef = useRef(false);

  const clearPressTimer = () => {
    if (pressTimerRef.current) {
      clearTimeout(pressTimerRef.current);
      pressTimerRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      clearPressTimer();
      if (touchResetTimerRef.current) {
        clearTimeout(touchResetTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!open) return undefined;

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        setOpen(false);
        longPressTriggeredRef.current = false;
      }
    };

    const handleOutsidePress = (e) => {
      if (triggerRef.current && !triggerRef.current.contains(e.target)) {
        setOpen(false);
        longPressTriggeredRef.current = false;
      }
    };

    const handleScroll = () => {
      setOpen(false);
      longPressTriggeredRef.current = false;
    };

    window.addEventListener('keydown', handleKeyDown);
    document.addEventListener('mousedown', handleOutsidePress);
    document.addEventListener('touchstart', handleOutsidePress, { passive: true });
    window.addEventListener('scroll', handleScroll, true);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('mousedown', handleOutsidePress);
      document.removeEventListener('touchstart', handleOutsidePress);
      window.removeEventListener('scroll', handleScroll, true);
    };
  }, [open]);

  useLayoutEffect(() => {
    if (!open || !triggerRef.current || !tooltipRef.current) return;

    const triggerRect = triggerRef.current.getBoundingClientRect();
    const ttRect = tooltipRef.current.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    let top = 0;
    let left = 0;

    if (placement === 'right') {
      left = triggerRect.right + TOOLTIP_GAP;
      top = triggerRect.top + (triggerRect.height - ttRect.height) / 2;
      if (left + ttRect.width > vw - VIEWPORT_PADDING) {
        left = triggerRect.left + (triggerRect.width - ttRect.width) / 2;
        top = triggerRect.top - ttRect.height - TOOLTIP_GAP;
      }
    } else if (placement === 'bottom') {
      left = triggerRect.left + (triggerRect.width - ttRect.width) / 2;
      top = triggerRect.bottom + TOOLTIP_GAP;
      if (top + ttRect.height > vh - VIEWPORT_PADDING) {
        top = triggerRect.top - ttRect.height - TOOLTIP_GAP;
      }
    } else {
      left = triggerRect.left + (triggerRect.width - ttRect.width) / 2;
      top = triggerRect.top - ttRect.height - TOOLTIP_GAP;
      if (top < VIEWPORT_PADDING) {
        top = triggerRect.bottom + TOOLTIP_GAP;
      }
    }

    const clampedLeft = Math.min(
      Math.max(VIEWPORT_PADDING, left),
      Math.max(VIEWPORT_PADDING, vw - ttRect.width - VIEWPORT_PADDING)
    );
    const clampedTop = Math.min(
      Math.max(VIEWPORT_PADDING, top),
      Math.max(VIEWPORT_PADDING, vh - ttRect.height - VIEWPORT_PADDING)
    );

    setCoords({ top: clampedTop, left: clampedLeft });
  }, [open, placement, content]);

  if (!content) return children;

  const handleMouseEnter = () => {
    if (touchActiveRef.current) return;
    setOpen(true);
  };

  const handleMouseLeave = () => {
    if (longPressTriggeredRef.current) return;
    setOpen(false);
  };

  const handleFocus = () => {
    setOpen(true);
  };

  const handleBlur = (e) => {
    if (!e.currentTarget.contains(e.relatedTarget)) {
      setOpen(false);
      longPressTriggeredRef.current = false;
    }
  };

  const handleTouchStart = (e) => {
    if (e.touches.length !== 1) return;
    touchActiveRef.current = true;
    longPressTriggeredRef.current = false;
    if (touchResetTimerRef.current) {
      clearTimeout(touchResetTimerRef.current);
    }
    const touch = e.touches[0];
    touchStartPosRef.current = { x: touch.clientX, y: touch.clientY };
    clearPressTimer();
    pressTimerRef.current = setTimeout(() => {
      longPressTriggeredRef.current = true;
      setOpen(true);
    }, LONG_PRESS_MS);
  };

  const handleTouchMove = (e) => {
    if (!pressTimerRef.current || e.touches.length !== 1) return;
    const touch = e.touches[0];
    const dist = Math.hypot(
      touch.clientX - touchStartPosRef.current.x,
      touch.clientY - touchStartPosRef.current.y
    );
    if (dist > MOVE_THRESHOLD_PX) {
      clearPressTimer();
    }
  };

  const handleTouchEnd = (e) => {
    clearPressTimer();
    if (longPressTriggeredRef.current) {
      e.preventDefault();
    }
    touchResetTimerRef.current = setTimeout(() => {
      touchActiveRef.current = false;
    }, 300);
  };

  const handleTouchCancel = () => {
    clearPressTimer();
    touchActiveRef.current = false;
  };

  const handleClickCapture = (e) => {
    if (longPressTriggeredRef.current) {
      e.preventDefault();
      e.stopPropagation();
      longPressTriggeredRef.current = false;
    }
  };

  const handleContextMenu = (e) => {
    if (touchActiveRef.current || longPressTriggeredRef.current) {
      e.preventDefault();
    }
  };

  return (
    <div
      ref={triggerRef}
      className={className}
      style={style}
      aria-describedby={open ? tooltipId : undefined}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      onFocus={handleFocus}
      onBlur={handleBlur}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      onTouchCancel={handleTouchCancel}
      onClickCapture={handleClickCapture}
      onContextMenu={handleContextMenu}
    >
      {children}
      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={tooltipRef}
            id={tooltipId}
            role="tooltip"
            style={{
              position: 'fixed',
              top: coords.top,
              left: coords.left,
              zIndex: 9999,
              maxWidth: 250,
              padding: '8px 12px',
              borderRadius: 8,
              background: 'var(--oeja-navy, #07112e)',
              color: '#ffffff',
              border: '1px solid rgba(143, 184, 240, 0.28)',
              boxShadow: '0 12px 30px rgba(7, 17, 46, 0.18)',
              fontFamily: "'DM Sans', ui-sans-serif, system-ui, sans-serif",
              fontSize: '0.78rem',
              fontWeight: 500,
              lineHeight: 1.4,
              pointerEvents: 'none',
            }}
          >
            {content}
          </div>,
          document.body
        )}
    </div>
  );
};

export default ServiceTooltip;
