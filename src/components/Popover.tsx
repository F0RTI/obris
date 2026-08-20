import { ReactNode, RefObject, useEffect, useMemo, useState, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useCloseEditorOverlays } from '../editorUiEvents';

type PopoverProps = {
  open: boolean;
  onClose: () => void;
  children: ReactNode;
  anchorRef?: RefObject<HTMLElement | null>;
  offset?: {
    x?: number;
    y?: number;
  };
  width?: number;
  position?: 'center' | 'below' | 'absolute';
  absolutePosition?: { top: number; left: number };
  className?: string;
};

export default function Popover({
  open,
  onClose,
  children,
  anchorRef,
  offset = { x: 0, y: 8 },
  width = 320,
  position = 'below',
  absolutePosition,
  className = '',
}: PopoverProps) {
  const [viewportTick, setViewportTick] = useState(0);
  const popoverRef = useRef<HTMLDivElement>(null);

  useCloseEditorOverlays((target) => {
    if (open && (target === 'all' || target === 'overlays')) {
      onClose();
    }
  });

  useEffect(() => {
    if (!open) {
      return;
    }

    const sync = () => setViewportTick((value) => value + 1);
    window.addEventListener('resize', sync);
    window.addEventListener('scroll', sync, true);
    const id = requestAnimationFrame(() => {
      setViewportTick((v) => v + 1);
    });

    return () => {
      window.removeEventListener('resize', sync);
      window.removeEventListener('scroll', sync, true);
      cancelAnimationFrame(id);
    };
  }, [open]);

  const style = useMemo(() => {
    void viewportTick;

    if (position === 'absolute' && absolutePosition) {
      const padding = 8;
      const popoverWidth = Math.max(0, Math.min(width, window.innerWidth - padding * 2));
      const popoverHeight = popoverRef.current?.offsetHeight || 0;

      let left = absolutePosition.left - popoverWidth / 2;
      left = Math.max(left, padding);
      left = Math.min(left, window.innerWidth - popoverWidth - padding);

      let top = absolutePosition.top + (offset.y ?? 0);
      if (top + popoverHeight > window.innerHeight) {
        top = absolutePosition.top - popoverHeight - (offset.y ?? 0);
      }
      top = Math.max(top, padding);

      return {
        position: 'fixed' as const,
        top,
        left,
        width: popoverWidth,
      };
    }

    if (position === 'below' && anchorRef?.current) {
      const rect = anchorRef.current.getBoundingClientRect();
      const padding = 8;
      const popoverWidth = Math.max(0, Math.min(width, window.innerWidth - padding * 2));

      const popoverHeight = popoverRef.current?.offsetHeight || 0;

      // центр по anchor
      let left = rect.left + rect.width / 2 - popoverWidth / 2 + (offset.x ?? 0);

      // clamp
      left = Math.max(left, padding);
      left = Math.min(left, window.innerWidth - popoverWidth - padding);

      // вниз
      let top = rect.bottom + (offset.y ?? 0);

      // flip вверх
      if (top + popoverHeight > window.innerHeight) {
        top = rect.top - popoverHeight - (offset.y ?? 0);
      }

      // clamp зверху
      top = Math.max(top, padding);

      return {
        position: 'fixed' as const,
        top,
        left,
        width: popoverWidth,
      };
    }

    return {
      position: 'fixed' as const,
      top: '10%',
      left: '50%',
      transform: 'translateX(-50%)',
      width,
    };
  }, [absolutePosition, anchorRef, offset.x, offset.y, position, viewportTick, width]);

  if (!open) {
    return null;
  }

  return createPortal(
    <div
      className="ob-popover-overlay"
      onMouseDown={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 9999,
      }}
    >
      <div ref={popoverRef} className={`ob-popover ${className}`.trim()} style={style} onMouseDown={(e) => e.stopPropagation()}>
        {children}
      </div>
    </div>,
    document.body,
  );
}
