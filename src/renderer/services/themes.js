window.AetherThemes = {
  LIST: [
    { id: 'obsidian', name: 'Obsidian Glass (Dark)', base: 'vs-dark' },
    { id: 'aurora', name: 'Midnight Aurora (Dark)', base: 'vs-dark' },
    { id: 'tokyo', name: 'Tokyo Night (Dark)', base: 'vs-dark' },
    { id: 'dracula', name: 'Dracula Pro (Dark)', base: 'vs-dark' },
    { id: 'nord', name: 'Nordic Frost (Dark)', base: 'vs-dark' },
    { id: 'daylight', name: 'Paper Daylight (Light)', base: 'vs' },
  ],

  registerAll(monaco) {
    monaco.editor.defineTheme('obsidian', {
      base: 'vs-dark',
      inherit: true,
      rules: [
        { token: 'comment', foreground: '64748b', fontStyle: 'italic' },
        { token: 'keyword', foreground: '38bdf8', fontStyle: 'bold' },
        { token: 'string', foreground: '34d399' },
        { token: 'number', foreground: 'fbbf24' },
        { token: 'type', foreground: '818cf8' },
      ],
      colors: {
        'editor.background': '#0b0e14',
        'editor.foreground': '#e6edf7',
        'editorLineNumber.foreground': '#475569',
        'editorLineNumber.activeForeground': '#38bdf8',
        'editor.selectionBackground': '#38bdf833',
        'editor.lineHighlightBackground': '#171d2c88',
        'editorCursor.foreground': '#38bdf8',
      },
    });

    monaco.editor.defineTheme('aurora', {
      base: 'vs-dark',
      inherit: true,
      rules: [
        { token: 'comment', foreground: '64748b', fontStyle: 'italic' },
        { token: 'keyword', foreground: '10b981', fontStyle: 'bold' },
        { token: 'string', foreground: 'a7f3d0' },
        { token: 'number', foreground: 'f59e0b' },
        { token: 'type', foreground: 'a78bfa' },
      ],
      colors: {
        'editor.background': '#090d16',
        'editor.foreground': '#f1f5f9',
        'editorLineNumber.foreground': '#475569',
        'editorLineNumber.activeForeground': '#10b981',
        'editor.selectionBackground': '#10b98133',
        'editor.lineHighlightBackground': '#16203688',
        'editorCursor.foreground': '#10b981',
      },
    });

    monaco.editor.defineTheme('tokyo', {
      base: 'vs-dark',
      inherit: true,
      rules: [
        { token: 'comment', foreground: '565f89', fontStyle: 'italic' },
        { token: 'keyword', foreground: 'bb9af7', fontStyle: 'bold' },
        { token: 'string', foreground: '9ece6a' },
        { token: 'number', foreground: 'ff9e64' },
        { token: 'type', foreground: '7aa2f7' },
      ],
      colors: {
        'editor.background': '#13141c',
        'editor.foreground': '#c0caf5',
        'editorLineNumber.foreground': '#565f89',
        'editorLineNumber.activeForeground': '#7aa2f7',
        'editor.selectionBackground': '#7aa2f733',
        'editor.lineHighlightBackground': '#22243688',
        'editorCursor.foreground': '#7aa2f7',
      },
    });

    monaco.editor.defineTheme('dracula', {
      base: 'vs-dark',
      inherit: true,
      rules: [
        { token: 'comment', foreground: '6272a4', fontStyle: 'italic' },
        { token: 'keyword', foreground: 'ff79c6', fontStyle: 'bold' },
        { token: 'string', foreground: 'f1fa8c' },
        { token: 'number', foreground: 'bd93f9' },
        { token: 'type', foreground: '8be9fd' },
      ],
      colors: {
        'editor.background': '#1e1f29',
        'editor.foreground': '#f8f8f2',
        'editorLineNumber.foreground': '#6272a4',
        'editorLineNumber.activeForeground': '#ff79c6',
        'editor.selectionBackground': '#44475a99',
        'editor.lineHighlightBackground': '#282a36aa',
        'editorCursor.foreground': '#ff79c6',
      },
    });

    monaco.editor.defineTheme('nord', {
      base: 'vs-dark',
      inherit: true,
      rules: [
        { token: 'comment', foreground: '616e88', fontStyle: 'italic' },
        { token: 'keyword', foreground: '81a1c1', fontStyle: 'bold' },
        { token: 'string', foreground: 'a3be8c' },
        { token: 'number', foreground: 'b48ead' },
        { token: 'type', foreground: '88c0d0' },
      ],
      colors: {
        'editor.background': '#242933',
        'editor.foreground': '#eceff4',
        'editorLineNumber.foreground': '#616e88',
        'editorLineNumber.activeForeground': '#88c0d0',
        'editor.selectionBackground': '#4c566a88',
        'editor.lineHighlightBackground': '#2e3440aa',
        'editorCursor.foreground': '#88c0d0',
      },
    });

    monaco.editor.defineTheme('daylight', {
      base: 'vs',
      inherit: true,
      rules: [
        { token: 'comment', foreground: '94a3b8', fontStyle: 'italic' },
        { token: 'keyword', foreground: '2563eb', fontStyle: 'bold' },
        { token: 'string', foreground: '059669' },
        { token: 'number', foreground: 'd97706' },
        { token: 'type', foreground: '7c3aed' },
      ],
      colors: {
        'editor.background': '#ffffff',
        'editor.foreground': '#0f172a',
        'editorLineNumber.foreground': '#94a3b8',
        'editorLineNumber.activeForeground': '#2563eb',
        'editor.selectionBackground': '#2563eb26',
        'editor.lineHighlightBackground': '#f1f5f9',
        'editorCursor.foreground': '#2563eb',
      },
    });
  },
};

window.AetherSnippets = [
  {
    title: 'Node.js Async Script',
    lang: 'javascript',
    code: `const fs = require('fs/promises');\n\nasync function main() {\n  console.log('Running...');\n}\n\nmain().catch(console.error);\n`,
  },
  {
    title: 'Express REST Server',
    lang: 'javascript',
    code: `const express = require('express');\nconst app = express();\napp.use(express.json());\n\napp.get('/health', (_req, res) => res.json({ ok: true }));\n\napp.listen(3000, () => console.log('Server running on :3000'));\n`,
  },
  {
    title: 'HTML5 Modern Starter',
    lang: 'html',
    code: `<!DOCTYPE html>\n<html lang="en">\n<head>\n  <meta charset="UTF-8" />\n  <meta name="viewport" content="width=device-width, initial-scale=1.0" />\n  <title>Document</title>\n</head>\n<body>\n  <h1>Hello World</h1>\n</body>\n</html>\n`,
  },
  {
    title: 'Python Fast Script',
    lang: 'python',
    code: `def main():\n    print("Hello from Python!")\n\nif __name__ == "__main__":\n    main()\n`,
  },
  {
    title: 'Markdown README Template',
    lang: 'markdown',
    code: `# Project Title\n\n> Short summary of what this project does.\n\n## Features\n\n- Fast and clean\n- Cross-platform\n\n## Usage\n\n\`\`\`bash\nnpm start\n\`\`\`\n`,
  },
  {
    title: 'SQL Select + Join Template',
    lang: 'sql',
    code: `SELECT u.id, u.name, COUNT(o.id) AS total_orders\nFROM users u\nLEFT JOIN orders o ON o.user_id = u.id\nGROUP BY u.id, u.name\nORDER BY total_orders DESC;\n`,
  },
  {
    title: 'JSON Config Boilerplate',
    lang: 'json',
    code: `{\n  "name": "my-service",\n  "version": "1.0.0",\n  "port": 8080,\n  "features": {\n    "logging": true,\n    "cache": true\n  }\n}\n`,
  },
];

window.AetherLanguages = [
  { id: 'plaintext', label: 'Plain Text' },
  { id: 'javascript', label: 'JavaScript' },
  { id: 'typescript', label: 'TypeScript' },
  { id: 'json', label: 'JSON' },
  { id: 'html', label: 'HTML' },
  { id: 'css', label: 'CSS' },
  { id: 'scss', label: 'SCSS' },
  { id: 'markdown', label: 'Markdown' },
  { id: 'python', label: 'Python' },
  { id: 'xml', label: 'XML / SVG' },
  { id: 'yaml', label: 'YAML' },
  { id: 'sql', label: 'SQL' },
  { id: 'shell', label: 'Shell / Bash' },
  { id: 'powershell', label: 'PowerShell' },
  { id: 'bat', label: 'Batch (.bat)' },
  { id: 'c', label: 'C' },
  { id: 'cpp', label: 'C++' },
  { id: 'csharp', label: 'C#' },
  { id: 'java', label: 'Java' },
  { id: 'go', label: 'Go' },
  { id: 'rust', label: 'Rust' },
  { id: 'php', label: 'PHP' },
  { id: 'ruby', label: 'Ruby' },
  { id: 'ini', label: 'INI / ENV' },
  { id: 'dockerfile', label: 'Dockerfile' },
];
