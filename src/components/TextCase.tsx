import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext';
import { $isTextNode, $getSelection, $isRangeSelection } from 'lexical';
import { useTranslation } from 'react-i18next';

type TextCase = 'lower' | 'upper' | 'sentence';

type Props = {
  type: TextCase;
  icon: string;
};

export default function TextCase({ type, icon }: Props) {
  const [editor] = useLexicalComposerContext();
  const { t } = useTranslation();

  const transformText = (text: string): string => {
    switch (type) {
      case 'lower':
        return text.toLowerCase();

      case 'upper':
        return text.toUpperCase();

      case 'sentence': {
        const lower = text.toLowerCase();

        return lower.charAt(0).toUpperCase() + lower.slice(1);
      }

      default:
        return text;
    }
  };

  const handleClick = () => {
    editor.update(() => {
      const selection = $getSelection();

      if (!$isRangeSelection(selection)) return;

      const nodes = selection.getNodes();

      nodes.forEach((node) => {
        if (!$isTextNode(node)) return;

        node.setTextContent(transformText(node.getTextContent()));
      });
    });
  };

  return (
    <button onClick={handleClick} className="ob-toolbar-item spaced" aria-label={t(`toolbar.case.${type}`)}>
      <i className={`ob-icon ${icon}`} />
    </button>
  );
}
