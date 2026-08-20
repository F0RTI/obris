import { useEffect, useRef, useState } from 'react';
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext';
import { TOGGLE_LINK_COMMAND, $createLinkNode, $isLinkNode } from '@lexical/link';
import { $createTextNode, $findMatchingParent, $getNearestNodeFromDOMNode, $getNodeByKey, $getSelection, $isRangeSelection, type NodeKey } from 'lexical';
import { useTranslation } from 'react-i18next';
import Popover from './Popover';

type LinkProps = {
  enableDoubleClickEdit?: boolean;
  modalOffset?: { x?: number; y?: number };
  modalPosition?: 'center' | 'below';
  onModalOpen?: () => void;
  openModalAtSelection?: boolean;
};

type LinkDetails = {
  key: NodeKey | null;
  rel: string;
  target: string;
  text: string;
  url: string;
};

const externalLinkDefaults = {
  isNewTab: true,
  relNofollow: true,
  relNoopener: true,
  relNoreferrer: true,
};

export default function Link({
  enableDoubleClickEdit = false,
  modalOffset = { y: 8 },
  modalPosition = 'below',
  onModalOpen,
  openModalAtSelection = true,
}: LinkProps) {
  const [editor] = useLexicalComposerContext();
  const { t } = useTranslation();
  const [isOpen, setIsOpen] = useState(false);
  const [url, setUrl] = useState('');
  const [linkText, setLinkText] = useState('');
  const [isNewTab, setIsNewTab] = useState(false);
  const [relNoopener, setRelNoopener] = useState(false);
  const [relNoreferrer, setRelNoreferrer] = useState(false);
  const [relNofollow, setRelNofollow] = useState(false);
  const [isActive, setIsActive] = useState(false);
  const [popoverPosition, setPopoverPosition] = useState<{ top: number; left: number } | null>(null);
  const [editingLinkKey, setEditingLinkKey] = useState<NodeKey | null>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const isExternalLink =
    (!externalLinkDefaults.isNewTab || isNewTab) &&
    (!externalLinkDefaults.relNofollow || relNofollow) &&
    (!externalLinkDefaults.relNoopener || relNoopener) &&
    (!externalLinkDefaults.relNoreferrer || relNoreferrer);

  useEffect(() => {
    return editor.registerUpdateListener(({ editorState }) => {
      editorState.read(() => {
        const selection = $getSelection();

        if (!$isRangeSelection(selection)) {
          setIsActive(false);
          return;
        }

        const node = selection.anchor.getNode();
        setIsActive($isLinkNode(node.getParent()));
      });
    });
  }, [editor]);

  const getSelectedLink = (): LinkDetails => {
    let key: NodeKey | null = null;
    let nextUrl = '';
    let target = '';
    let rel = '';
    let text = '';

    editor.getEditorState().read(() => {
      const selection = $getSelection();
      if (!$isRangeSelection(selection)) {
        return;
      }

      text = selection.getTextContent();
      const node = selection.anchor.getNode();
      const parent = node.getParent();

      if ($isLinkNode(parent)) {
        key = parent.getKey();
        nextUrl = parent.getURL();
        target = parent.getTarget() || '';
        rel = parent.getRel() || '';
        text = parent.getTextContent();
      }
    });

    return { key, rel, target, text, url: nextUrl };
  };

  const getPopoverPositionFromRect = (rect: DOMRect): { top: number; left: number } => {
    const toolbar = document.querySelector('.ob-toolbar');
    const toolbarBottom = toolbar instanceof HTMLElement ? toolbar.getBoundingClientRect().bottom : 0;

    return {
      top: Math.max(rect.bottom, toolbarBottom + 8),
      left: rect.left + rect.width / 2,
    };
  };

  const getSelectionRect = (): DOMRect | null => {
    const domSelection = window.getSelection();
    if (!domSelection || domSelection.rangeCount === 0) {
      return null;
    }

    const range = domSelection.getRangeAt(0);
    const rect = range.getBoundingClientRect();
    if (rect.width !== 0 || rect.height !== 0) {
      return rect;
    }

    return range.getClientRects()[0] ?? null;
  };

  const openWithDetails = (details: LinkDetails, position: { top: number; left: number } | null) => {
    setEditingLinkKey(details.key);
    setUrl(details.url);
    setLinkText(details.text);
    setIsNewTab(details.target === '_blank');
    setRelNoopener(details.rel.includes('noopener'));
    setRelNoreferrer(details.rel.includes('noreferrer'));
    setRelNofollow(details.rel.includes('nofollow'));
    setPopoverPosition(position);

    onModalOpen?.();
    editor.blur();
    setIsOpen(true);
  };

  const openModal = () => {
    const selectedLink = getSelectedLink();
    const rect = openModalAtSelection ? getSelectionRect() : null;
    const position = rect ? getPopoverPositionFromRect(rect) : null;

    openWithDetails(selectedLink, position);
  };

  const save = () => {
    const rel = [relNoopener && 'noopener', relNoreferrer && 'noreferrer', relNofollow && 'nofollow'].filter(Boolean).join(' ');
    const text = linkText.trim() === '' ? url : linkText;

    if (editingLinkKey !== null) {
      editor.update(() => {
        const node = $getNodeByKey(editingLinkKey);
        if ($isLinkNode(node)) {
          node.setURL(url);
          node.setTarget(isNewTab ? '_blank' : null);
          node.setRel(rel || null);
          if (node.getTextContent() !== text) {
            node.clear();
            node.append($createTextNode(text));
          }
        }
      });

      setIsOpen(false);
      setPopoverPosition(null);
      setEditingLinkKey(null);
      return;
    }

    if (text !== '') {
      editor.update(() => {
        const selection = $getSelection();
        if (!$isRangeSelection(selection)) {
          return;
        }

        const linkNode = $createLinkNode(url, {
          rel: rel || null,
          target: isNewTab ? '_blank' : null,
        });
        const textNode = $createTextNode(text);
        textNode.setFormat(selection.format);
        textNode.setStyle(selection.style);
        linkNode.append(textNode);
        selection.insertNodes([linkNode]);
      });

      setIsOpen(false);
      setPopoverPosition(null);
      setEditingLinkKey(null);
      return;
    }

    editor.dispatchCommand(TOGGLE_LINK_COMMAND, {
      rel: rel || null,
      target: isNewTab ? '_blank' : null,
      url,
    });

    setIsOpen(false);
    setPopoverPosition(null);
    setEditingLinkKey(null);
  };

  const remove = () => {
    if (editingLinkKey !== null) {
      editor.update(() => {
        const node = $getNodeByKey(editingLinkKey);
        if ($isLinkNode(node)) {
          for (const child of node.getChildren()) {
            node.insertBefore(child);
          }
          node.remove();
        }
      });

      setIsOpen(false);
      setPopoverPosition(null);
      setEditingLinkKey(null);
      return;
    }

    editor.dispatchCommand(TOGGLE_LINK_COMMAND, null);
    setIsOpen(false);
    setPopoverPosition(null);
    setEditingLinkKey(null);
  };

  const toggleExternalLink = (checked: boolean) => {
    if (externalLinkDefaults.isNewTab) {
      setIsNewTab(checked);
    }
    if (externalLinkDefaults.relNofollow) {
      setRelNofollow(checked);
    }
    if (externalLinkDefaults.relNoopener) {
      setRelNoopener(checked);
    }
    if (externalLinkDefaults.relNoreferrer) {
      setRelNoreferrer(checked);
    }
  };

  useEffect(() => {
    if (!enableDoubleClickEdit) {
      return;
    }

    const onDoubleClick = (event: MouseEvent) => {
      const root = editor.getRootElement();
      const target = event.target;
      if (!root || !(target instanceof Node) || !root.contains(target)) {
        return;
      }

      const linkElement = target instanceof Element ? target.closest('a') : target.parentElement?.closest('a');
      if (!(linkElement instanceof HTMLAnchorElement) || !root.contains(linkElement)) {
        return;
      }

      let details: LinkDetails | null = null;
      editor.getEditorState().read(() => {
        const node = $getNearestNodeFromDOMNode(linkElement);
        const linkNode = node === null ? null : $findMatchingParent(node, $isLinkNode);
        if ($isLinkNode(linkNode)) {
          details = {
            key: linkNode.getKey(),
            rel: linkNode.getRel() || '',
            target: linkNode.getTarget() || '',
            text: linkNode.getTextContent(),
            url: linkNode.getURL(),
          };
        }
      });

      if (details === null) {
        return;
      }

      event.preventDefault();
      event.stopPropagation();
      openWithDetails(details, getPopoverPositionFromRect(linkElement.getBoundingClientRect()));
    };

    return editor.registerRootListener((rootElement, previousRootElement) => {
      previousRootElement?.removeEventListener('dblclick', onDoubleClick);
      rootElement?.addEventListener('dblclick', onDoubleClick);
    });
  }, [editor, enableDoubleClickEdit]);

  const effectivePosition = popoverPosition ? 'absolute' : modalPosition;

  return (
    <>
      <button className={`ob-toolbar-item ${isActive ? 'active' : ''}`} ref={buttonRef} onClick={openModal} aria-label={t('toolbar.link.edit')}>
        <i className="ob-icon link" />
      </button>

      <Popover
        open={isOpen}
        onClose={() => {
          setIsOpen(false);
          setPopoverPosition(null);
          setEditingLinkKey(null);
        }}
        width={320}
        position={effectivePosition}
        anchorRef={popoverPosition ? undefined : buttonRef}
        absolutePosition={popoverPosition || undefined}
        offset={modalOffset}
      >
        <label className="ob-popover-field">
          <span>{t('toolbar.link.url', { defaultValue: 'URL' })}</span>
          <input value={url} onChange={(event) => setUrl(event.target.value)} placeholder="https://..." />
        </label>
        <label className="ob-popover-field">
          <span>{t('toolbar.link.text', { defaultValue: 'Text' })}</span>
          <textarea value={linkText} onChange={(event) => setLinkText(event.target.value)} rows={3} />
        </label>
        <div>
          <label className="ob-form-check">
            <input type="checkbox" checked={isExternalLink} onChange={(event) => toggleExternalLink(event.target.checked)} />
            Стороннє посилання
          </label>
        </div>
        <div>
          <label className="ob-form-check">
            <input type="checkbox" checked={isNewTab} onChange={(event) => setIsNewTab(event.target.checked)} />
            {t('toolbar.link.newTab')}
          </label>
        </div>
        <div>
          <label className="ob-form-check">
            <input type="checkbox" checked={relNofollow} onChange={(event) => setRelNofollow(event.target.checked)} />
            nofollow (не парсити сторінку роботом)
          </label>
        </div>
        <div>
          <label className="ob-form-check">
            <input type="checkbox" checked={relNoopener} onChange={(event) => setRelNoopener(event.target.checked)} />
            noopener (заборона перенаправлення)
          </label>
        </div>
        <div>
          <label className="ob-form-check">
            <input type="checkbox" checked={relNoreferrer} onChange={(event) => setRelNoreferrer(event.target.checked)} />
            noreferrer (не передає звідки прийшли)
          </label>
        </div>
        <div style={{ display: 'flex', gap: 10, marginTop: 12 }}>
          <button onClick={save}>{t('toolbar.save')}</button>
          <button onClick={remove}>{t('toolbar.link.remove')}</button>
        </div>
      </Popover>
    </>
  );
}
