import { ReactNode } from 'react';

type Props = {
  open: boolean;
  onClose: () => void;
  children: ReactNode;
  size?: 'sm' | 'md' | 'lg';
  position?: 'center' | 'below';
  anchorRef?: React.RefObject<HTMLElement | null>;
  offset?: {
    x?: number;
    y?: number;
  };
};

export default function Modal({ open, onClose, children, size = 'md', position = 'center', anchorRef, offset = { x: 0, y: 8 } }: Props) {
  if (!open) return null;

  const sizes = {
    sm: 300,
    md: 500,
    lg: 800,
  };

  let style: React.CSSProperties = {
    width: sizes[size],
  };

  // позиція під кнопкою
  if (position === 'below' && anchorRef?.current) {
    if (position === 'below' && anchorRef?.current) {
      const rect = anchorRef.current.getBoundingClientRect();

      style = {
        ...style,
        position: 'absolute',
        top: rect.bottom + (offset.y ?? 0),
        left: rect.left + (offset.x ?? 0),
      };
    }
  } else {
    style = {
      ...style,
      position: 'fixed',
      top: '20%',
      left: '50%',
      transform: 'translateX(-50%)',
    };
  }

  return (
    <div
      className="modal-overlay"
      onMouseDown={onClose}
      style={{
        position: 'fixed',
        zIndex: 9999,
        inset: 0,
      }}
    >
      <div
        style={{
          ...style,
          background: '#fff',
          padding: 16,
          borderRadius: 8,
          boxShadow: '0 10px 30px rgba(0,0,0,0.2)',
        }}
        onMouseDown={(e) => e.stopPropagation()}
      >
        {children}
      </div>
    </div>
  );
}
