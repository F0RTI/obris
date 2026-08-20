import { useRef, useState } from 'react';
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext';
import { INSERT_TABLE_COMMAND, type InsertTableCommandPayloadHeaders } from '@lexical/table';
import { useTranslation } from 'react-i18next';
import Popover from './Popover';

export default function InsertTable() {
  const [editor] = useLexicalComposerContext();
  const { t } = useTranslation();
  const buttonRef = useRef<HTMLButtonElement>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [rows, setRows] = useState('3');
  const [columns, setColumns] = useState('3');
  const [headerRow, setHeaderRow] = useState(true);
  const [headerColumn, setHeaderColumn] = useState(false);

  const insertTable = () => {
    const includeHeaders: InsertTableCommandPayloadHeaders = {
      columns: headerColumn,
      rows: headerRow,
    };

    editor.dispatchCommand(INSERT_TABLE_COMMAND, {
      columns,
      includeHeaders,
      rows,
    });

    setIsOpen(false);
  };

  return (
    <>
      <button className="ob-toolbar-item" ref={buttonRef} onClick={() => setIsOpen(true)} aria-label={t('toolbar.table')}>
        <i className="ob-icon table" />
      </button>

      <Popover open={isOpen} onClose={() => setIsOpen(false)} width={340} position="below" anchorRef={buttonRef}>
        <div className="ob-popover-section">
          <div className="ob-popover-title">{t('toolbar.tableForm.title')}</div>
          <div className="ob-grid-2">
            <label>
              <span>{t('toolbar.tableForm.rows')}</span>
              <input type="number" min="1" max="20" value={rows} onChange={(event) => setRows(event.target.value)} />
            </label>
            <label>
              <span>{t('toolbar.tableForm.columns')}</span>
              <input type="number" min="1" max="12" value={columns} onChange={(event) => setColumns(event.target.value)} />
            </label>
          </div>
          <label className="ob-form-check">
            <input type="checkbox" checked={headerRow} onChange={(event) => setHeaderRow(event.target.checked)} />
            {t('toolbar.tableForm.headerRow')}
          </label>
          <label className="ob-form-check">
            <input type="checkbox" checked={headerColumn} onChange={(event) => setHeaderColumn(event.target.checked)} />
            {t('toolbar.tableForm.headerColumn')}
          </label>
          <div className="ob-popover-actions">
            <button onClick={insertTable}>{t('toolbar.insert')}</button>
          </div>
        </div>
      </Popover>
    </>
  );
}
