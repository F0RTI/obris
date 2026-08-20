import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext';
import {
  $createNodeSelection,
  $createParagraphNode,
  $getNearestNodeFromDOMNode,
  $getNodeByKey,
  $getSelection,
  $isNodeSelection,
  $isRangeSelection,
  $insertNodes,
  $setSelection,
  COMMAND_PRIORITY_LOW,
  KEY_ENTER_COMMAND,
  SELECTION_CHANGE_COMMAND,
} from 'lexical';
import { useTranslation } from 'react-i18next';
import Popover from './Popover';
import ImageNode from '../nodes/ImageNode';
import { useCloseEditorOverlays } from '../editorUiEvents';

function trimOrEmpty(value: string): string {
  return value.trim();
}

function buildImageAttrs({
  src,
  alt,
  width,
  height,
  title,
  loading,
  decoding,
}: {
  src: string;
  alt: string;
  width: string;
  height: string;
  title: string;
  loading: string;
  decoding: string;
}): Record<string, string> {
  return Object.fromEntries(
    Object.entries({
      alt: trimOrEmpty(alt),
      decoding: trimOrEmpty(decoding),
      height: trimOrEmpty(height),
      loading: trimOrEmpty(loading),
      src: trimOrEmpty(src),
      title: trimOrEmpty(title),
      width: trimOrEmpty(width),
    }).filter(([, value]) => value !== ''),
  );
}

function getSingleSelectedImageKey(): string | null {
  const selection = $getSelection();

  if ($isNodeSelection(selection)) {
    const nodes = selection.getNodes();
    if (nodes.length !== 1) {
      return null;
    }

    const [node] = nodes;
    return node instanceof ImageNode ? node.getKey() : null;
  }

  if ($isRangeSelection(selection)) {
    const nodes = selection.getNodes();
    if (nodes.length !== 1) {
      return null;
    }

    const [node] = nodes;
    return node instanceof ImageNode ? node.getKey() : null;
  }

  return null;
}

export default function InsertImage() {
  const [editor] = useLexicalComposerContext();
  const { t } = useTranslation();
  const buttonRef = useRef<HTMLButtonElement>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [editingImageKey, setEditingImageKey] = useState<string | null>(null);
  const [activeImageKey, setActiveImageKey] = useState<string | null>(null);
  const [toolbarPosition, setToolbarPosition] = useState({ left: 0, top: 0 });
  const [src, setSrc] = useState('');
  const [alt, setAlt] = useState('');
  const [width, setWidth] = useState('');
  const [height, setHeight] = useState('');
  const [title, setTitle] = useState('');
  const [loading, setLoading] = useState('lazy');
  const [decoding, setDecoding] = useState('async');
  const [caption, setCaption] = useState('');

  useCloseEditorOverlays((target) => {
    if (target === 'all' || target === 'image-toolbar') {
      setActiveImageKey(null);
    }
  });

  useEffect(() => {
    return () => {
      setActiveImageKey(null);
    };
  }, []);

  const resetForm = () => {
    setEditingImageKey(null);
    setSrc('');
    setAlt('');
    setWidth('');
    setHeight('');
    setTitle('');
    setLoading('lazy');
    setDecoding('async');
    setCaption('');
  };

  const close = () => {
    setIsOpen(false);
    setEditingImageKey(null);
  };

  const fillFormFromNode = (node: ImageNode) => {
    const attrs = node.getAttrs();
    setEditingImageKey(node.getKey());
    setSrc(attrs.src ?? '');
    setAlt(attrs.alt ?? '');
    setWidth(attrs.width ?? '');
    setHeight(attrs.height ?? '');
    setTitle(attrs.title ?? '');
    setLoading(attrs.loading ?? 'lazy');
    setDecoding(attrs.decoding ?? 'async');
    setCaption(node.getCaption());
  };

  const loadFormFromKey = (imageKey: string) => {
    editor.read(() => {
      const node = $getNodeByKey(imageKey);
      if (node instanceof ImageNode) {
        fillFormFromNode(node);
      }
    });
  };

  const updateToolbarPosition = (imageKey: string | null) => {
    if (!imageKey) {
      return;
    }

    const element = editor.getElementByKey(imageKey);
    if (!element) {
      return;
    }

    const rect = element.getBoundingClientRect();
    setToolbarPosition({
      left: rect.left + window.scrollX + rect.width / 2,
      top: rect.top + window.scrollY - 46,
    });
  };

  const openInsertModal = () => {
    resetForm();
    setIsOpen(true);
  };

  const openEditModal = (imageKey: string) => {
    loadFormFromKey(imageKey);
    setIsOpen(true);
  };

  const saveImage = () => {
    const attrs = buildImageAttrs({ alt, decoding, height, loading, src, title, width });

    if (!attrs.src) {
      return;
    }

    editor.update(() => {
      if (editingImageKey) {
        const node = $getNodeByKey(editingImageKey);
        if (node instanceof ImageNode) {
          node.setAttrs(attrs);
          node.setCaption(trimOrEmpty(caption));
          return;
        }
      }

      const imageNode = new ImageNode(attrs, trimOrEmpty(caption));
      const paragraphNode = $createParagraphNode();
      $insertNodes([imageNode, paragraphNode]);
      paragraphNode.select();
    });

    close();
    resetForm();
  };

  const deleteImageByKey = (imageKey: string | null) => {
    if (!imageKey) {
      return;
    }

    editor.update(() => {
      const node = $getNodeByKey(imageKey);
      if (!(node instanceof ImageNode)) {
        return;
      }

      const parent = node.getParentOrThrow();
      const nextSibling = node.getNextSibling();
      const prevSibling = node.getPreviousSibling();
      node.remove();

      if (nextSibling) {
        nextSibling.selectStart();
        return;
      }

      if (prevSibling) {
        prevSibling.selectEnd();
        return;
      }

      const paragraphNode = $createParagraphNode();
      parent.append(paragraphNode);
      paragraphNode.select();
    });

    if (editingImageKey === imageKey) {
      close();
      resetForm();
    }

    if (activeImageKey === imageKey) {
      setActiveImageKey(null);
    }
  };

  useEffect(() => {
    return editor.registerRootListener((rootElement, prevRootElement) => {
      const onClick = (event: MouseEvent) => {
        const target = event.target;
        if (!(target instanceof HTMLElement)) {
          return;
        }

        const imageElement = target.closest('figure, img');
        if (!imageElement) {
          return;
        }

        editor.read(() => {
          const lexicalNode = $getNearestNodeFromDOMNode(imageElement);
          if (lexicalNode instanceof ImageNode) {
            editor.update(() => {
              const selection = $createNodeSelection();
              selection.add(lexicalNode.getKey());
              $setSelection(selection);
            });
          }
        });
      };

      prevRootElement?.removeEventListener('click', onClick);
      rootElement?.addEventListener('click', onClick);

      return () => {
        rootElement?.removeEventListener('click', onClick);
      };
    });
  }, [editor]);

  useEffect(() => {
    if (!activeImageKey) {
      return;
    }

    const onMouseDown = (event: MouseEvent) => {
      const target = event.target;

      if (!(target instanceof Element)) {
        setActiveImageKey(null);
        return;
      }

      if (target.closest('.ob-image-toolbar, .ob-popover, figure, img')) {
        return;
      }

      setActiveImageKey(null);
    };

    document.addEventListener('mousedown', onMouseDown, true);

    return () => {
      document.removeEventListener('mousedown', onMouseDown, true);
    };
  }, [activeImageKey]);

  useEffect(() => {
    return editor.registerCommand(
      SELECTION_CHANGE_COMMAND,
      () => {
        editor.read(() => {
          const imageKey = getSingleSelectedImageKey();
          setActiveImageKey(imageKey);
          if (imageKey) {
            updateToolbarPosition(imageKey);
          }
        });
        return false;
      },
      COMMAND_PRIORITY_LOW,
    );
  }, [editor]);

  useEffect(() => {
    if (!activeImageKey) {
      return;
    }

    updateToolbarPosition(activeImageKey);

    const sync = () => updateToolbarPosition(activeImageKey);
    window.addEventListener('resize', sync);
    window.addEventListener('scroll', sync, true);

    return () => {
      window.removeEventListener('resize', sync);
      window.removeEventListener('scroll', sync, true);
    };
  }, [activeImageKey, editor]);

  useEffect(() => {
    return editor.registerCommand(
      KEY_ENTER_COMMAND,
      (event) => {
        const selection = $getSelection();
        if (!$isNodeSelection(selection)) {
          return false;
        }

        const [node] = selection.getNodes();
        if (!(node instanceof ImageNode)) {
          return false;
        }

        event?.preventDefault();

        const paragraph = $createParagraphNode();
        if (event?.shiftKey) {
          node.insertBefore(paragraph);
        } else {
          node.insertAfter(paragraph);
        }
        paragraph.select();

        return true;
      },
      COMMAND_PRIORITY_LOW,
    );
  }, [editor]);

  return (
    <>
      <button className="ob-toolbar-item" ref={buttonRef} onClick={openInsertModal} aria-label={t('toolbar.image')}>
        <i className="ob-icon image" />
      </button>

      <Popover
        open={isOpen}
        onClose={close}
        width={380}
        position={editingImageKey ? 'center' : 'below'}
        anchorRef={editingImageKey ? undefined : buttonRef}
      >
        <div className="ob-popover-section">
          <div className="ob-popover-title">{editingImageKey ? t('toolbar.imageForm.editTitle') : t('toolbar.imageForm.insertTitle')}</div>

          <label>
            <span>{t('toolbar.imageForm.url')}</span>
            <input type="text" value={src} onChange={(event) => setSrc(event.target.value)} placeholder="/assets/images/news/news-1.webp" />
          </label>

          <label>
            <span>{t('toolbar.imageForm.alt')}</span>
            <input type="text" value={alt} onChange={(event) => setAlt(event.target.value)} placeholder={t('toolbar.imageForm.alt')} />
          </label>

          <label>
            <span>{t('toolbar.imageForm.caption')}</span>
            <input type="text" value={caption} onChange={(event) => setCaption(event.target.value)} placeholder={t('toolbar.imageForm.caption')} />
          </label>

          <label>
            <span>{t('toolbar.imageForm.title')}</span>
            <input type="text" value={title} onChange={(event) => setTitle(event.target.value)} placeholder={t('toolbar.imageForm.title')} />
          </label>

          <div className="ob-grid-2">
            <label>
              <span>{t('toolbar.imageForm.width')}</span>
              <input type="text" value={width} onChange={(event) => setWidth(event.target.value)} placeholder="640, 50%, auto" />
            </label>
            <label>
              <span>{t('toolbar.imageForm.height')}</span>
              <input type="text" value={height} onChange={(event) => setHeight(event.target.value)} placeholder="360, 50%, auto" />
            </label>
          </div>

          <div className="ob-grid-2">
            <label>
              <span>{t('toolbar.imageForm.loading')}</span>
              <select value={loading} onChange={(event) => setLoading(event.target.value)}>
                <option value="lazy">lazy</option>
                <option value="eager">eager</option>
              </select>
            </label>
            <label>
              <span>{t('toolbar.imageForm.decoding')}</span>
              <select value={decoding} onChange={(event) => setDecoding(event.target.value)}>
                <option value="async">async</option>
                <option value="sync">sync</option>
                <option value="auto">auto</option>
              </select>
            </label>
          </div>

          <div className="ob-popover-actions">
            <button onClick={saveImage} disabled={!trimOrEmpty(src)}>
              {editingImageKey ? t('toolbar.save') : t('toolbar.insert')}
            </button>
            {editingImageKey ? <button onClick={() => deleteImageByKey(editingImageKey)}>{t('toolbar.delete')}</button> : null}
          </div>
        </div>
      </Popover>

      {activeImageKey
        ? createPortal(
            <div
              className="ob-floating-toolbar ob-image-toolbar"
              style={{
                left: toolbarPosition.left,
                top: toolbarPosition.top,
              }}
            >
              <button className="ob-toolbar-item" onClick={() => openEditModal(activeImageKey)} aria-label={t('toolbar.editImage')}>
                <i className="ob-icon settings" />
              </button>
              <button className="ob-toolbar-item" onClick={() => deleteImageByKey(activeImageKey)} aria-label={t('toolbar.delete')}>
                <i className="ob-icon delete" />
              </button>
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
