import { useEffect, useRef, useState } from 'react';
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext';
import { $getSelection, $isRangeSelection, $isTextNode, $setSelection, type LexicalNode, type RangeSelection } from 'lexical';
import { $patchStyleText } from '@lexical/selection';
import { useTranslation } from 'react-i18next';
import Popover from './Popover';

const PRESET_COLORS = ['#fff3a3', '#fde68a', '#fed7aa', '#fecaca', '#ddd6fe', '#bfdbfe', '#bbf7d0', '#e5e7eb'];
const DEFAULT_COLOR = '#fff3a3';
const TRANSPARENT_COLOR = '';

function normalizeHexColor(value: string): string | null {
  const trimmed = value.trim();
  const shortMatch = trimmed.match(/^#?([0-9a-fA-F]{3})$/);
  if (shortMatch) {
    return `#${shortMatch[1]
      .split('')
      .map((char) => char + char)
      .join('')}`.toLowerCase();
  }

  const longMatch = trimmed.match(/^#?([0-9a-fA-F]{6})$/);
  return longMatch ? `#${longMatch[1].toLowerCase()}` : null;
}

function rgbToHex(value: string): string | null {
  const match = value.match(/^rgb\((\d+),\s*(\d+),\s*(\d+)\)$/);
  if (!match) {
    return normalizeHexColor(value);
  }

  const [, red, green, blue] = match;
  return `#${[red, green, blue]
    .map((part) => Number(part).toString(16).padStart(2, '0'))
    .join('')}`;
}

function getStyleValue(style: string, property: string): string {
  const probe = document.createElement('span');
  probe.setAttribute('style', style);
  return probe.style.getPropertyValue(property);
}

function getNodeTextStyle(node: LexicalNode): string {
  if ($isTextNode(node)) {
    return node.getStyle();
  }

  const elementWithTextStyle = node as LexicalNode & { getTextStyle?: () => string };
  return elementWithTextStyle.getTextStyle?.() ?? '';
}

function getStyleColor(style: string): string | null {
  return rgbToHex(getStyleValue(style, 'background-color')) ?? null;
}

function getSelectionColorState(selection: RangeSelection): { color: string | null; mixed: boolean } {
  if (selection.isCollapsed()) {
    const selectionColor = getStyleColor(selection.style);
    if (selectionColor !== null) {
      return { color: selectionColor, mixed: false };
    }

    const nodeColor = getStyleColor(getNodeTextStyle(selection.anchor.getNode()));
    return { color: nodeColor, mixed: false };
  }

  const colors = new Set<string>();

  for (const node of selection.getNodes()) {
    if ($isTextNode(node)) {
      colors.add(rgbToHex(getStyleValue(node.getStyle(), 'background-color')) ?? TRANSPARENT_COLOR);
    }
  }

  if (colors.size > 1) {
    return { color: null, mixed: true };
  }

  const [color = TRANSPARENT_COLOR] = colors;
  return { color: color || null, mixed: false };
}

export default function TextHighlightColor() {
  const [editor] = useLexicalComposerContext();
  const { t } = useTranslation();
  const buttonRef = useRef<HTMLButtonElement>(null);
  const lastSelectionRef = useRef<RangeSelection | null>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [hexValue, setHexValue] = useState(DEFAULT_COLOR);
  const [activeColor, setActiveColor] = useState<string | null>(null);
  const [isMixed, setIsMixed] = useState(false);

  useEffect(() => {
    return editor.registerUpdateListener(({ editorState }) => {
      editorState.read(() => {
        const selection = $getSelection();
        if (!$isRangeSelection(selection)) {
          return;
        }

        lastSelectionRef.current = selection.clone();

        const { color, mixed } = getSelectionColorState(selection);
        setActiveColor(color);
        setHexValue(color ?? DEFAULT_COLOR);
        setIsMixed(mixed);
      });
    });
  }, [editor]);

  useEffect(() => {
    const rootElement = editor.getRootElement();
    if (!isOpen || rootElement === null) {
      return;
    }

    rootElement.classList.add('ob-hide-native-selection');

    return () => {
      rootElement.classList.remove('ob-hide-native-selection');
    };
  }, [editor, isOpen]);

  const applyColor = (value: string | null) => {
    const nextColor = value === null ? null : normalizeHexColor(value);
    if (value !== null && !nextColor) {
      return;
    }

    setActiveColor(nextColor);
    setHexValue(nextColor ?? DEFAULT_COLOR);
    setIsMixed(false);

    editor.update(() => {
      let selection = $getSelection();
      if (!$isRangeSelection(selection) && lastSelectionRef.current !== null) {
        $setSelection(lastSelectionRef.current.clone());
        selection = $getSelection();
      }

      if ($isRangeSelection(selection)) {
        $patchStyleText(selection, { 'background-color': nextColor });
        lastSelectionRef.current = selection.clone();
      }
    });
  };

  const clearColor = () => {
    applyColor(null);
  };

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        className="ob-toolbar-item ob-color-toolbar-item"
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => setIsOpen(true)}
        aria-label={t('toolbar.color.highlight', { defaultValue: 'Highlight color' })}
        title={isMixed ? t('toolbar.color.mixed', { defaultValue: 'Mixed' }) : t('toolbar.color.highlight', { defaultValue: 'Highlight color' })}
      >
        <span
          className={`ob-color-icon ob-highlight-color-icon ${activeColor === null ? 'ob-color-empty' : ''} ${isMixed ? 'ob-color-icon-mixed' : ''}`}
          style={{ backgroundColor: activeColor ?? 'transparent' }}
        >
          A
        </span>
        <span
          className={`ob-color-underline ${activeColor === null ? 'ob-color-empty' : ''} ${isMixed ? 'ob-color-mixed' : ''}`}
          style={{ backgroundColor: activeColor ?? 'transparent' }}
        />
      </button>

      <Popover open={isOpen} onClose={() => setIsOpen(false)} width={260} anchorRef={buttonRef}>
        <div className="ob-popover-section">
          <div className="ob-popover-title">{t('toolbar.color.highlight', { defaultValue: 'Highlight color' })}</div>

          <div className="ob-color-grid">
            <button
              type="button"
              className={`ob-color-swatch ob-color-swatch-empty ${!isMixed && activeColor === null ? 'active' : ''}`}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => applyColor(null)}
              aria-label={t('toolbar.color.transparent', { defaultValue: 'Transparent' })}
              title={t('toolbar.color.transparent', { defaultValue: 'Transparent' })}
            >
              <span />
            </button>
            {PRESET_COLORS.map((color) => (
              <button
                key={color}
                type="button"
                className={`ob-color-swatch ${!isMixed && activeColor === color ? 'active' : ''}`}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => applyColor(color)}
                aria-label={color}
                title={color}
              >
                <span style={{ backgroundColor: color }} />
              </button>
            ))}
          </div>

          <label>
            {t('toolbar.color.custom', { defaultValue: 'Custom color' })}
            <div className="ob-color-custom-row">
              <input type="color" value={normalizeHexColor(hexValue) ?? DEFAULT_COLOR} onChange={(event) => applyColor(event.target.value)} />
              <input
                type="text"
                value={hexValue}
                onChange={(event) => setHexValue(event.target.value)}
                onBlur={() => applyColor(hexValue)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    applyColor(hexValue);
                  }
                }}
                placeholder="#fff3a3"
              />
            </div>
          </label>

          <div className="ob-popover-actions">
            <button type="button" onMouseDown={(event) => event.preventDefault()} onClick={clearColor}>
              {t('toolbar.color.clear', { defaultValue: 'Clear' })}
            </button>
          </div>
        </div>
      </Popover>
    </>
  );
}
