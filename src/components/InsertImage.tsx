import { useEffect, useRef, useState } from 'react';
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext';
import {
  $createNodeSelection,
  $createParagraphNode,
  $getNearestNodeFromDOMNode,
  $getNodeByKey,
  $getSelection,
  $isNodeSelection,
  $insertNodes,
  $setSelection,
  COMMAND_PRIORITY_LOW,
  KEY_ENTER_COMMAND,
  SKIP_DOM_SELECTION_TAG,
} from 'lexical';
import { useTranslation } from 'react-i18next';
import Popover from './Popover';
import ImageNode, { $getSelectedImage } from '../nodes/ImageNode';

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

export default function InsertImage() {
  const [editor] = useLexicalComposerContext();
  const { t } = useTranslation();
  const buttonRef = useRef<HTMLButtonElement>(null);
  const [isOpen, setIsOpen] = useState(false);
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
      <button className="ob-toolbar-item" ref={buttonRef} onClick={() => setIsOpen(true)} aria-label={t('toolbar.image')}>
        <i className="ob-icon image" />
      </button>
      <Popover open={isOpen} onClose={() => setIsOpen(false)} width={380} position="below" anchorRef={buttonRef}>
        {isOpen && <ImageForm onInsert={() => setIsOpen(false)} />}
      </Popover>
    </>
  );
}

export function ImageForm({ editingImageKey, onInsert }: { editingImageKey?: string; onInsert?: () => void }) {
  const [editor] = useLexicalComposerContext();
  const { t } = useTranslation();
  const [keepRatio, setKeepRatio] = useState(true);
  const [fields, setFields] = useState({
    src: '',
    alt: '',
    width: '',
    height: '',
    title: '',
    loading: 'lazy',
    decoding: 'async',
    caption: '',
  });
  const { src, alt, width, height, title, loading, decoding, caption } = fields;

  useEffect(() => {
    if (!editingImageKey) return;
    const load = () =>
      editor.getEditorState().read(() => {
        const node = $getNodeByKey(editingImageKey);
        if (!(node instanceof ImageNode)) return;
        const attrs = node.getAttrs();
        setKeepRatio(node.getKeepRatio());
        setFields({
          src: attrs.src ?? '',
          alt: attrs.alt ?? '',
          width: attrs.width ?? '',
          height: attrs.height ?? '',
          title: attrs.title ?? '',
          loading: attrs.loading ?? 'lazy',
          decoding: attrs.decoding ?? 'async',
          caption: node.getCaption(),
        });
      });
    load();
    return editor.registerUpdateListener(({ dirtyLeaves, tags }) => {
      if (dirtyLeaves.has(editingImageKey) && !tags.has('image-field-change')) load();
    });
  }, [editor, editingImageKey]);

  const changeField = (field: keyof typeof fields, value: string) => {
    setFields((previous) => ({ ...previous, [field]: value }));
    if (!editingImageKey) return;
    editor.update(
      () => {
        const node = $getNodeByKey(editingImageKey);
        if (!(node instanceof ImageNode)) return;
        if (field === 'caption') {
          node.setCaption(value);
          return;
        }
        const attrs = { ...node.getAttrs() };
        if (value.trim()) attrs[field] = value.trim();
        else delete attrs[field];
        node.setAttrs(attrs);
      },
      { tag: [SKIP_DOM_SELECTION_TAG, 'image-field-change'] },
    );
  };

  const insertImage = () => {
    const attrs = buildImageAttrs({ alt, decoding, height, loading, src, title, width });

    if (!attrs.src) {
      return;
    }

    editor.update(() => {
      const imageNode = new ImageNode(attrs, trimOrEmpty(caption));
      const paragraphNode = $createParagraphNode();
      const selected = $getSelectedImage();
      if (selected) {
        selected.insertAfter(imageNode);
        imageNode.insertAfter(paragraphNode);
      } else {
        $insertNodes([imageNode, paragraphNode]);
      }
      paragraphNode.select();
    });
    onInsert?.();
  };

  const deleteImageByKey = (imageKey: string) => {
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
  };

  return (
    <div className="ob-popover-section">
      <div className="ob-popover-title">{editingImageKey ? t('toolbar.imageForm.editTitle') : t('toolbar.imageForm.insertTitle')}</div>

      <label>
        <span>{t('toolbar.imageForm.url')}</span>
        <input type="text" value={src} onChange={(event) => changeField('src', event.target.value)} placeholder="/assets/images/news/news-1.webp" />
      </label>

      <label>
        <span>{t('toolbar.imageForm.alt')}</span>
        <input type="text" value={alt} onChange={(event) => changeField('alt', event.target.value)} placeholder={t('toolbar.imageForm.alt')} />
      </label>

      <label>
        <span>{t('toolbar.imageForm.caption')}</span>
        <input type="text" value={caption} onChange={(event) => changeField('caption', event.target.value)} placeholder={t('toolbar.imageForm.caption')} />
      </label>

      <label>
        <span>{t('toolbar.imageForm.title')}</span>
        <input type="text" value={title} onChange={(event) => changeField('title', event.target.value)} placeholder={t('toolbar.imageForm.title')} />
      </label>

      <div className="ob-grid-2">
        <label>
          <span>{t('toolbar.imageForm.width')}</span>
          <input type="text" value={width} onChange={(event) => changeField('width', event.target.value)} placeholder="640, 50%, auto" />
        </label>
        <div className="ob-image-ratio">
          <label>
            <span>{t('toolbar.imageForm.height')}</span>
            <input type="text" value={height} onChange={(event) => changeField('height', event.target.value)} placeholder="360, 50%, auto" />
          </label>
          {editingImageKey && (
            <button
              type="button"
              title={t(keepRatio ? 'toolbar.imageForm.free' : 'toolbar.imageForm.locked')}
              aria-label={t('toolbar.imageForm.locked')}
              aria-pressed={keepRatio}
              onClick={() => {
                const next = !keepRatio;
                setKeepRatio(next);
                editor.update(
                  () => {
                    const node = $getNodeByKey(editingImageKey);
                    if (node instanceof ImageNode) node.setKeepRatio(next);
                  },
                  { tag: SKIP_DOM_SELECTION_TAG },
                );
              }}
            >
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <rect x="3" y="3" width="18" height="18" rx="2.5" />
                <path d="M7 11V7h4M7 7l3.5 3.5M17 13v4h-4M17 17l-3.5-3.5" />
              </svg>
            </button>
          )}
        </div>
      </div>

      <div className="ob-grid-2">
        <label>
          <span>{t('toolbar.imageForm.loading')}</span>
          <select value={loading} onChange={(event) => changeField('loading', event.target.value)}>
            <option value="lazy">lazy</option>
            <option value="eager">eager</option>
          </select>
        </label>
        <label>
          <span>{t('toolbar.imageForm.decoding')}</span>
          <select value={decoding} onChange={(event) => changeField('decoding', event.target.value)}>
            <option value="async">async</option>
            <option value="sync">sync</option>
            <option value="auto">auto</option>
          </select>
        </label>
      </div>

      <div className="ob-popover-actions">
        {editingImageKey ? (
          <button onClick={() => deleteImageByKey(editingImageKey)}>{t('toolbar.delete')}</button>
        ) : (
          <button onClick={insertImage} disabled={!trimOrEmpty(src)}>
            {t('toolbar.insert')}
          </button>
        )}
      </div>
    </div>
  );
}
