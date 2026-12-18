import { useRef, useState } from 'react';
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext';
import { $createParagraphNode, $getSelection, $isRangeSelection } from 'lexical';
import { $createBootstrapColumnNode, $createBootstrapRowNode } from '../nodes/BootstrapGridNodes';
import Popover from './Popover';
import { $getSelectedImage } from '../nodes/ImageNode';

export default function InsertGrid() {
  const [editor] = useLexicalComposerContext();
  const [open, setOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const [columns, setColumns] = useState(3);

  const insertGrid = () => {
    editor.update(() => {
      const row = $createBootstrapRowNode(0);
      const width = Math.max(1, Math.floor(12 / columns));
      for (let index = 0; index < columns; index += 1) {
        const column = $createBootstrapColumnNode({ xs: width, md: width });
        column.append($createParagraphNode());
        row.append(column);
      }
      const selection = $getSelection();
      const image = $getSelectedImage();
      if (image) {
        image.insertAfter(row);
        row.selectStart();
      } else if ($isRangeSelection(selection)) {
        selection.insertNodes([row]);
        row.selectStart();
      }
    });
    setOpen(false);
  };

  return (
    <>
      <button ref={buttonRef} type="button" className="ob-toolbar-item" aria-label="Додати Bootstrap сітку" onClick={() => setOpen(true)}>
        ▦
      </button>
      <Popover open={open} onClose={() => setOpen(false)} width={320} position="below" anchorRef={buttonRef}>
        <div className="ob-popover-section">
          <div className="ob-popover-title">Bootstrap сітка</div>
          <label>
            Кількість колонок
            <input
              type="number"
              min="1"
              max="12"
              value={columns}
              onChange={(event) => setColumns(Math.max(1, Math.min(12, Number(event.target.value) || 1)))}
            />
          </label>
          <div className="ob-popover-actions">
            <button type="button" onClick={insertGrid}>
              Додати сітку
            </button>
          </div>
        </div>
      </Popover>
    </>
  );
}
