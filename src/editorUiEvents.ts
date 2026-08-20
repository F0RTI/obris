import { useEffect } from 'react';

const CLOSE_EDITOR_OVERLAYS_EVENT = 'obris:close-editor-overlays';

export type CloseEditorOverlaysTarget = 'all' | 'overlays' | 'floating-toolbar' | 'image-toolbar';

type CloseEditorOverlaysDetail = {
  target: CloseEditorOverlaysTarget;
};

export function closeEditorOverlays(target: CloseEditorOverlaysTarget = 'all'): void {
  window.dispatchEvent(new CustomEvent<CloseEditorOverlaysDetail>(CLOSE_EDITOR_OVERLAYS_EVENT, { detail: { target } }));
}

export function useCloseEditorOverlays(callback: (target: CloseEditorOverlaysTarget) => void): void {
  useEffect(() => {
    const listener = (event: Event) => {
      callback(event instanceof CustomEvent ? (event.detail?.target ?? 'all') : 'all');
    };

    window.addEventListener(CLOSE_EDITOR_OVERLAYS_EVENT, listener);

    return () => {
      window.removeEventListener(CLOSE_EDITOR_OVERLAYS_EVENT, listener);
    };
  }, [callback]);
}
