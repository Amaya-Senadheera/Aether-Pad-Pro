(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.AetherTransforms = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  function splitWords(str) {
    return str
      .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
      .replace(/[_\-]+/g, ' ')
      .trim()
      .split(/\s+/)
      .filter(Boolean);
  }

  function toUpper(text) {
    return text.toUpperCase();
  }

  function toLower(text) {
    return text.toLowerCase();
  }

  function toTitleCase(text) {
    return text.replace(/\w\S*/g, (w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase());
  }

  function toCamelCase(text) {
    return text
      .split(/\r?\n/)
      .map((line) => {
        const words = splitWords(line);
        if (!words.length) return '';
        return words
          .map((w, i) => (i === 0 ? w.toLowerCase() : w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()))
          .join('');
      })
      .join('\n');
  }

  function toSnakeCase(text) {
    return text
      .split(/\r?\n/)
      .map((line) => splitWords(line).map((w) => w.toLowerCase()).join('_'))
      .join('\n');
  }

  function toKebabCase(text) {
    return text
      .split(/\r?\n/)
      .map((line) => splitWords(line).map((w) => w.toLowerCase()).join('-'))
      .join('\n');
  }

  function invertCase(text) {
    let out = '';
    for (const ch of text) {
      const upper = ch.toUpperCase();
      const lower = ch.toLowerCase();
      out += ch === upper ? lower : upper;
    }
    return out;
  }

  function getEol(text) {
    return text.includes('\r\n') ? '\r\n' : '\n';
  }

  function sortLinesAsc(text) {
    const eol = getEol(text);
    return text.split(/\r?\n/).sort((a, b) => a.localeCompare(b)).join(eol);
  }

  function sortLinesDesc(text) {
    const eol = getEol(text);
    return text.split(/\r?\n/).sort((a, b) => b.localeCompare(a)).join(eol);
  }

  function sortLinesNumeric(text) {
    const eol = getEol(text);
    return text
      .split(/\r?\n/)
      .sort((a, b) => {
        const na = parseFloat(a);
        const nb = parseFloat(b);
        if (Number.isNaN(na) && Number.isNaN(nb)) return a.localeCompare(b);
        if (Number.isNaN(na)) return 1;
        if (Number.isNaN(nb)) return -1;
        return na - nb;
      })
      .join(eol);
  }

  function sortLinesLength(text) {
    const eol = getEol(text);
    return text.split(/\r?\n/).sort((a, b) => a.length - b.length || a.localeCompare(b)).join(eol);
  }

  function reverseLines(text) {
    const eol = getEol(text);
    return text.split(/\r?\n/).reverse().join(eol);
  }

  function removeDuplicateLines(text) {
    const eol = getEol(text);
    const seen = new Set();
    return text
      .split(/\r?\n/)
      .filter((line) => {
        if (seen.has(line)) return false;
        seen.add(line);
        return true;
      })
      .join(eol);
  }

  function removeEmptyLines(text) {
    const eol = getEol(text);
    return text
      .split(/\r?\n/)
      .filter((line) => line.trim().length > 0)
      .join(eol);
  }

  function trimLines(text) {
    const eol = getEol(text);
    return text
      .split(/\r?\n/)
      .map((line) => line.trim())
      .join(eol);
  }

  function addLineNumbers(text) {
    const eol = getEol(text);
    const lines = text.split(/\r?\n/);
    const pad = String(lines.length).length;
    return lines.map((line, i) => `${String(i + 1).padStart(pad, '0')}: ${line}`).join(eol);
  }

  function joinLines(text, sep = ' ') {
    return text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).join(sep);
  }

  function formatJson(text, spaces = 2) {
    const parsed = JSON.parse(text);
    return JSON.stringify(parsed, null, spaces);
  }

  function minifyJson(text) {
    const parsed = JSON.parse(text);
    return JSON.stringify(parsed);
  }

  function sortObjectKeys(val) {
    if (Array.isArray(val)) return val.map(sortObjectKeys);
    if (val && typeof val === 'object') {
      return Object.keys(val)
        .sort((a, b) => a.localeCompare(b))
        .reduce((acc, key) => {
          acc[key] = sortObjectKeys(val[key]);
          return acc;
        }, {});
    }
    return val;
  }

  function sortJsonKeys(text, spaces = 2) {
    const parsed = JSON.parse(text);
    return JSON.stringify(sortObjectKeys(parsed), null, spaces);
  }

  function formatXml(xml) {
    const reg = /(>)(<)(\/*)/g;
    const cleaned = xml.replace(/\r?\n/g, '').replace(/>\s+</g, '><').replace(reg, '$1\n$2$3');
    let indent = 0;
    return cleaned
      .split('\n')
      .map((node) => {
        if (node.match(/^<\/\w/)) indent = Math.max(0, indent - 1);
        const padding = '  '.repeat(indent);
        if (node.match(/^<\w[^>]*[^/]>.*$/) && !node.match(/^<\w[^>]*>.*<\/\w[^>]*>$/)) {
          indent += 1;
        }
        return padding + node;
      })
      .join('\n');
  }

  function minifyXml(xml) {
    return xml.replace(/>\s+</g, '><').replace(/\r?\n/g, '').trim();
  }

  function base64Encode(text) {
    if (typeof Buffer !== 'undefined') {
      return Buffer.from(text, 'utf8').toString('base64');
    }
    return btoa(unescape(encodeURIComponent(text)));
  }

  function base64Decode(text) {
    if (typeof Buffer !== 'undefined') {
      return Buffer.from(text.trim(), 'base64').toString('utf8');
    }
    return decodeURIComponent(escape(atob(text.trim())));
  }

  function urlEncode(text) {
    return encodeURIComponent(text);
  }

  function urlDecode(text) {
    return decodeURIComponent(text);
  }

  function htmlEncode(text) {
    return text
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function htmlDecode(text) {
    return text
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/&amp;/g, '&');
  }

  function decodeJwt(token) {
    const parts = token.trim().split('.');
    if (parts.length < 2) throw new Error('Invalid JWT format (expected header.payload.signature)');
    const decodePart = (p) => {
      const b64 = p.replace(/-/g, '+').replace(/_/g, '/');
      const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
      return JSON.parse(base64Decode(padded));
    };
    return JSON.stringify(
      {
        header: decodePart(parts[0]),
        payload: decodePart(parts[1]),
        signature: parts[2] || '',
      },
      null,
      2
    );
  }

  function csvToMarkdownTable(text) {
    const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
    if (!lines.length) return '';
    const rows = lines.map((line) => line.split(',').map((c) => c.trim()));
    const colCount = Math.max(...rows.map((r) => r.length));
    const norm = rows.map((r) => [...r, ...Array(colCount - r.length).fill('')]);
    const header = `| ${norm[0].join(' | ')} |`;
    const divider = `| ${Array(colCount).fill('---').join(' | ')} |`;
    const body = norm.slice(1).map((r) => `| ${r.join(' | ')} |`);
    return [header, divider, ...body].join('\n');
  }

  function computeDocumentStats(text) {
    const str = String(text || '');
    const lines = str.length === 0 ? 1 : str.split(/\r?\n/).length;
    const wordsArr = str.trim() ? str.trim().split(/\s+/) : [];
    const words = wordsArr.length;
    const chars = str.length;
    const charsNoSpaces = str.replace(/\s/g, '').length;
    const bytes = new TextEncoder().encode(str).length;
    const paragraphs = str.trim() ? str.trim().split(/\r?\n\s*\r?\n/).length : 0;
    const readingTimeSec = Math.ceil((words / 220) * 60);

    const freq = new Map();
    for (const w of wordsArr) {
      const clean = w.toLowerCase().replace(/[^a-z0-9_]/g, '');
      if (clean.length >= 3) {
        freq.set(clean, (freq.get(clean) || 0) + 1);
      }
    }
    const topWords = [...freq.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
      .map(([word, count]) => ({ word, count }));

    return {
      lines,
      words,
      chars,
      charsNoSpaces,
      bytes,
      paragraphs,
      readingTimeSec,
      topWords,
    };
  }

  const EXT_LANGUAGE_MAP = {
    '.js': 'javascript',
    '.mjs': 'javascript',
    '.cjs': 'javascript',
    '.jsx': 'javascript',
    '.ts': 'typescript',
    '.tsx': 'typescript',
    '.json': 'json',
    '.jsonc': 'json',
    '.html': 'html',
    '.htm': 'html',
    '.css': 'css',
    '.scss': 'scss',
    '.less': 'less',
    '.md': 'markdown',
    '.markdown': 'markdown',
    '.py': 'python',
    '.xml': 'xml',
    '.svg': 'xml',
    '.yaml': 'yaml',
    '.yml': 'yaml',
    '.sql': 'sql',
    '.sh': 'shell',
    '.bash': 'shell',
    '.ps1': 'powershell',
    '.bat': 'bat',
    '.cmd': 'bat',
    '.c': 'c',
    '.h': 'c',
    '.cpp': 'cpp',
    '.hpp': 'cpp',
    '.cc': 'cpp',
    '.cs': 'csharp',
    '.java': 'java',
    '.go': 'go',
    '.rs': 'rust',
    '.php': 'php',
    '.rb': 'ruby',
    '.ini': 'ini',
    '.conf': 'ini',
    '.env': 'ini',
    '.toml': 'ini',
    '.dockerfile': 'dockerfile',
    '.log': 'plaintext',
    '.txt': 'plaintext',
    '.csv': 'plaintext',
  };

  function detectLanguage(filename = '') {
    const lower = String(filename).toLowerCase();
    if (lower === 'dockerfile') return 'dockerfile';
    const dotIdx = lower.lastIndexOf('.');
    if (dotIdx === -1) return 'plaintext';
    const ext = lower.slice(dotIdx);
    return EXT_LANGUAGE_MAP[ext] || 'plaintext';
  }

  return {
    toUpper,
    toLower,
    toTitleCase,
    toCamelCase,
    toSnakeCase,
    toKebabCase,
    invertCase,
    sortLinesAsc,
    sortLinesDesc,
    sortLinesNumeric,
    sortLinesLength,
    reverseLines,
    removeDuplicateLines,
    removeEmptyLines,
    trimLines,
    addLineNumbers,
    joinLines,
    formatJson,
    minifyJson,
    sortJsonKeys,
    formatXml,
    minifyXml,
    base64Encode,
    base64Decode,
    urlEncode,
    urlDecode,
    htmlEncode,
    htmlDecode,
    decodeJwt,
    csvToMarkdownTable,
    computeDocumentStats,
    detectLanguage,
  };
});
