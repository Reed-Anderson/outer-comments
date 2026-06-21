const vscode = require('vscode');

const TOP_BORDER = /^\s*\/\*+\s*$/;
const BOTTOM_BORDER = /^\s*\*+\/\s*$/;
const BLANK = /^\s*\*\s*$/;
const TEXT = /^\s*\*\s*(\S.*?)\s*$/;

function classifyLine(rawLine) {
  if (TOP_BORDER.test(rawLine)) return { type: 'top' };
  if (BOTTOM_BORDER.test(rawLine)) return { type: 'bottom' };
  if (BLANK.test(rawLine)) return { type: 'blank' };
  const match = rawLine.match(TEXT);
  if (match) return { type: 'text', text: match[1] };
  return { type: 'other' };
}

function findBottomBorder(classified, fromIndex) {
  let j = fromIndex;
  while (j < classified.length && classified[j].type !== 'bottom') j++;
  return j;
}

class CommentNode {
  constructor(label, line, children) {
    this.label = label;
    this.line = line;
    this.children = children || [];
  }
}

function parseComments(document) {
  const lineCount = document.lineCount;
  const classified = [];
  for (let i = 0; i < lineCount; i++) {
    classified.push(classifyLine(document.lineAt(i).text));
  }

  const roots = [];
  let currentOuter = null;
  let i = 0;
  while (i < lineCount) {
    if (classified[i].type === 'top') {
      // Outer header: top, blank, text (remaining lines up to the next
      // bottom border belong to the same comment, whatever they contain).
      if (
        i + 2 < lineCount &&
        classified[i + 1].type === 'blank' &&
        classified[i + 2].type === 'text'
      ) {
        const node = new CommentNode(classified[i + 2].text, i + 2);
        roots.push(node);
        currentOuter = node;
        i = findBottomBorder(classified, i + 3) + 1;
        continue;
      }
      // Inner header: top, text (remaining lines up to the next bottom
      // border belong to the same comment, whatever they contain).
      if (i + 1 < lineCount && classified[i + 1].type === 'text') {
        const node = new CommentNode(classified[i + 1].text, i + 1);
        if (currentOuter) {
          currentOuter.children.push(node);
        } else {
          roots.push(node);
        }
        i = findBottomBorder(classified, i + 2) + 1;
        continue;
      }
    }
    i++;
  }
  return roots;
}

class OuterCommentsProvider {
  constructor() {
    this._onDidChangeTreeData = new vscode.EventEmitter();
    this.onDidChangeTreeData = this._onDidChangeTreeData.event;
    this.roots = [];
  }

  refresh(document) {
    this.roots = document ? parseComments(document) : [];
    this._onDidChangeTreeData.fire();
  }

  getTreeItem(element) {
    const hasChildren = element.children.length > 0;
    const item = new vscode.TreeItem(
      `${element.line + 1}: ${element.label}`,
      hasChildren ? vscode.TreeItemCollapsibleState.Expanded : vscode.TreeItemCollapsibleState.None
    );
    item.command = {
      command: 'outerComments.gotoLine',
      title: 'Go to Comment',
      arguments: [element.line]
    };
    return item;
  }

  getChildren(element) {
    return element ? element.children : this.roots;
  }
}

function activate(context) {
  const provider = new OuterCommentsProvider();
  vscode.window.registerTreeDataProvider('outerComments.tree', provider);

  function refreshFor(editor) {
    provider.refresh(editor ? editor.document : null);
  }

  refreshFor(vscode.window.activeTextEditor);

  context.subscriptions.push(
    vscode.window.onDidChangeActiveTextEditor(refreshFor),
    vscode.workspace.onDidChangeTextDocument((e) => {
      const editor = vscode.window.activeTextEditor;
      if (editor && e.document === editor.document) {
        refreshFor(editor);
      }
    }),
    vscode.commands.registerCommand('outerComments.gotoLine', (line) => {
      const editor = vscode.window.activeTextEditor;
      if (!editor) return;
      const position = new vscode.Position(line, 0);
      editor.selection = new vscode.Selection(position, position);
      editor.revealRange(new vscode.Range(position, position), vscode.TextEditorRevealType.InCenter);
    })
  );
}

function deactivate() {}

module.exports = { activate, deactivate };
