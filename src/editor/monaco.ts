import * as monaco from 'monaco-editor';
import editorWorker from 'monaco-editor/esm/vs/editor/editor.worker?worker';
import jsonWorker from 'monaco-editor/esm/vs/language/json/json.worker?worker';
import cssWorker from 'monaco-editor/esm/vs/language/css/css.worker?worker';
import htmlWorker from 'monaco-editor/esm/vs/language/html/html.worker?worker';
import tsWorker from 'monaco-editor/esm/vs/language/typescript/ts.worker?worker';

// Monaco runs its syntax services in workers. Vite bundles each one for us.
(self as unknown as { MonacoEnvironment: unknown }).MonacoEnvironment = {
  getWorker(_moduleId: string, label: string) {
    switch (label) {
      case 'json':
        return new jsonWorker();
      case 'css':
      case 'scss':
      case 'less':
        return new cssWorker();
      case 'html':
      case 'handlebars':
      case 'razor':
        return new htmlWorker();
      case 'typescript':
      case 'javascript':
        return new tsWorker();
      default:
        return new editorWorker();
    }
  },
};

monaco.editor.defineTheme('graph-dark', {
  base: 'vs-dark',
  inherit: true,
  rules: [
    { token: '', foreground: 'd7d7dd' },
    { token: 'comment', foreground: '64646c', fontStyle: 'italic' },
    { token: 'keyword', foreground: 'b9c6cf' },
    { token: 'keyword.control', foreground: 'b9c6cf' },
    { token: 'string', foreground: 'a9b9a2' },
    { token: 'string.escape', foreground: 'c4cfbc' },
    { token: 'number', foreground: 'c4b39b' },
    { token: 'regexp', foreground: 'c2a69f' },
    { token: 'type', foreground: 'c2c9cf' },
    { token: 'type.identifier', foreground: 'c2c9cf' },
    { token: 'delimiter', foreground: '9a9aa2' },
    { token: 'operator', foreground: 'a5a5ad' },
    { token: 'tag', foreground: 'b9c6cf' },
    { token: 'attribute.name', foreground: 'c2c9cf' },
    { token: 'attribute.value', foreground: 'a9b9a2' },
    { token: 'variable', foreground: 'd7d7dd' },
    { token: 'function', foreground: 'd9d9de' },
    { token: 'constant', foreground: 'c4b39b' },
  ],
  colors: {
    'editor.background': '#0e0e10',
    'editor.foreground': '#d7d7dd',
    'editorLineNumber.foreground': '#45454d',
    'editorLineNumber.activeForeground': '#a5a5ad',
    'editor.lineHighlightBackground': '#131317',
    'editor.lineHighlightBorder': '#00000000',
    'editor.selectionBackground': '#2c2c34',
    'editor.inactiveSelectionBackground': '#24242a',
    'editor.selectionHighlightBackground': '#25252c88',
    'editor.wordHighlightBackground': '#ffffff0a',
    'editor.wordHighlightStrongBackground': '#ffffff0d',
    'editor.findMatchBackground': '#3d3d34',
    'editor.findMatchHighlightBackground': '#2c2c2480',
    'editorCursor.foreground': '#ececf0',
    'editorIndentGuide.background1': '#1c1c21',
    'editorIndentGuide.activeBackground1': '#33333b',
    'editorWhitespace.foreground': '#222228',
    'editorGutter.background': '#0e0e10',
    'editorWidget.background': '#141417',
    'editorWidget.border': '#2f2f35',
    'editorSuggestWidget.background': '#141417',
    'editorSuggestWidget.border': '#2f2f35',
    'editorSuggestWidget.selectedBackground': '#26262d',
    'editorHoverWidget.background': '#151519',
    'editorHoverWidget.border': '#2f2f35',
    'input.background': '#0c0c0e',
    'input.border': '#2f2f35',
    'input.foreground': '#e9e9ed',
    'focusBorder': '#45454d',
    'list.hoverBackground': '#1b1b20',
    'list.activeSelectionBackground': '#26262d',
    'list.inactiveSelectionBackground': '#1d1d22',
    'scrollbar.shadow': '#00000000',
    'scrollbarSlider.background': '#ffffff12',
    'scrollbarSlider.hoverBackground': '#ffffff20',
    'scrollbarSlider.activeBackground': '#ffffff2b',
    'minimap.background': '#0e0e10',
    'editorOverviewRuler.border': '#00000000',
    'panel.background': '#0c0c0e',
    'peekViewEditor.matchHighlightBackground': '#3d3d34',
    'peekViewResult.background': '#101013',
    'peekView.border': '#2f2f35',
    'diffEditor.insertedTextBackground': '#a9c0a91a',
    'diffEditor.removedTextBackground': '#d19b9b1a',
  },
});

monaco.languages.typescript.typescriptDefaults.setEagerModelSync(true);
monaco.languages.typescript.javascriptDefaults.setEagerModelSync(true);

export { monaco };
