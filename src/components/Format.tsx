import { useRef, useState } from 'react';
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext';
import { $isLinkNode } from '@lexical/link';
import { $getRoot, $isElementNode, $isTextNode, type LexicalNode } from 'lexical';
import { useTranslation } from 'react-i18next';
import Popover from './Popover';

const ALIGNABLE_ELEMENT_TYPES = new Set(['paragraph', 'heading', 'quote', 'list', 'listitem', 'div']);

type FormatOptions = {
  removeEmptyParagraphs: boolean;
  externalLinks: boolean;
  newTab: boolean;
  nofollow: boolean;
  noopener: boolean;
  noreferrer: boolean;
  alignLeft: boolean;
  clearTextColors: boolean;
};

function isExternalUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

function applyFormatting(node: LexicalNode, options: FormatOptions, insideLink = false): void {
  const isLink = $isLinkNode(node);

  if ($isTextNode(node) && options.clearTextColors && !insideLink) {
    const styledElement = document.createElement('span');
    styledElement.setAttribute('style', node.getStyle());
    styledElement.style.removeProperty('color');
    node.setStyle(styledElement.style.cssText);
  }

  if (isLink && options.externalLinks && isExternalUrl(node.getURL())) {
    node.setTarget(options.newTab ? '_blank' : null);
    const rel = [
      options.nofollow && 'nofollow',
      options.noopener && 'noopener',
      options.noreferrer && 'noreferrer',
    ]
      .filter(Boolean)
      .join(' ');
    node.setRel(rel || null);
  }

  if (!$isElementNode(node)) return;

  const children = node.getChildren();
  children.forEach((child) => applyFormatting(child, options, insideLink || isLink));

  if (options.alignLeft && ALIGNABLE_ELEMENT_TYPES.has(node.getType()) && node.getTextContent().trim() !== '') {
    node.setFormat('left');
  }

  if (options.removeEmptyParagraphs) {
    const currentChildren = node.getChildren();
    currentChildren.forEach((child) => {
      if (
        child.getType() === 'paragraph' &&
        child.getTextContent().trim() === '' &&
        currentChildren.some(
          (sibling) => sibling !== child && (sibling.getType() !== 'paragraph' || sibling.getTextContent().trim() !== ''),
        )
      ) {
        child.remove();
      }
    });
  }
}

export default function Format() {
  const [editor] = useLexicalComposerContext();
  const { t } = useTranslation();
  const buttonRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [options, setOptions] = useState<FormatOptions>({
    removeEmptyParagraphs: true,
    externalLinks: true,
    newTab: true,
    nofollow: true,
    noopener: true,
    noreferrer: true,
    alignLeft: true,
    clearTextColors: true,
  });

  const setOption = (key: keyof FormatOptions, value: boolean) => {
    setOptions((current) => ({ ...current, [key]: value }));
  };

  const formatDocument = () => {
    editor.update(() => {
      applyFormatting($getRoot(), options);
    });
    setOpen(false);
  };

  return (
    <>
      <button ref={buttonRef} type="button" className="ob-toolbar-item" onClick={() => setOpen(true)}>
        {t('toolbar.formatSettings.title')}
      </button>
      <Popover open={open} onClose={() => setOpen(false)} width={360} anchorRef={buttonRef}>
        <div className="ob-popover-section">
          <div className="ob-popover-title">{t('toolbar.formatSettings.title')}</div>
          <label className="ob-form-check">
            <input
              type="checkbox"
              checked={options.removeEmptyParagraphs}
              onChange={(event) => setOption('removeEmptyParagraphs', event.target.checked)}
            />
            {t('toolbar.formatSettings.removeEmptyParagraphs')}
          </label>
          <label className="ob-form-check">
            <input type="checkbox" checked={options.externalLinks} onChange={(event) => setOption('externalLinks', event.target.checked)} />
            {t('toolbar.formatSettings.externalLinks')}
          </label>
          {options.externalLinks && (
            <div className="ob-format-link-options">
              <label className="ob-form-check">
                <input type="checkbox" checked={options.newTab} onChange={(event) => setOption('newTab', event.target.checked)} />
                {t('toolbar.link.newTab')}
              </label>
              <label className="ob-form-check">
                <input type="checkbox" checked={options.nofollow} onChange={(event) => setOption('nofollow', event.target.checked)} />
                {t('toolbar.formatSettings.nofollow')}
              </label>
              <label className="ob-form-check">
                <input type="checkbox" checked={options.noopener} onChange={(event) => setOption('noopener', event.target.checked)} />
                {t('toolbar.formatSettings.noopener')}
              </label>
              <label className="ob-form-check">
                <input type="checkbox" checked={options.noreferrer} onChange={(event) => setOption('noreferrer', event.target.checked)} />
                {t('toolbar.formatSettings.noreferrer')}
              </label>
            </div>
          )}
          <label className="ob-form-check">
            <input type="checkbox" checked={options.alignLeft} onChange={(event) => setOption('alignLeft', event.target.checked)} />
            {t('toolbar.formatSettings.alignLeft')}
          </label>
          <label className="ob-form-check">
            <input type="checkbox" checked={options.clearTextColors} onChange={(event) => setOption('clearTextColors', event.target.checked)} />
            {t('toolbar.formatSettings.clearTextColors')}
          </label>
          <div className="ob-popover-actions">
            <button type="button" onClick={formatDocument}>
              {t('toolbar.formatSettings.apply')}
            </button>
          </div>
        </div>
      </Popover>
    </>
  );
}
