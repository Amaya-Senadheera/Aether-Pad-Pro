const fs = require('fs');
const fsp = require('fs/promises');
const path = require('path');
const crypto = require('crypto');

const IGNORED_DIRS = new Set([
  'node_modules',
  '.git',
  '.svn',
  '.hg',
  'dist',
  'build',
  '.next',
  '__pycache__',
  '.venv',
]);

const BINARY_EXTENSIONS = new Set([
  '.png', '.jpg', '.jpeg', '.gif', '.webp', '.ico', '.bmp', '.tiff',
  '.exe', '.dll', '.so', '.dylib', '.bin', '.zip', '.tar', '.gz', '.7z', '.rar',
  '.pdf', '.mp3', '.mp4', '.wav', '.avi', '.mov', '.woff', '.woff2', '.ttf', '.eot',
]);

/**
 * Normalize encoding names supported by Node.js fs.
 * @param {string} encoding
 * @returns {BufferEncoding}
 */
function normalizeEncoding(encoding = 'utf8') {
  const map = {
    'utf-8': 'utf8',
    utf8: 'utf8',
    'utf-16le': 'utf16le',
    utf16le: 'utf16le',
    latin1: 'latin1',
    ascii: 'ascii',
  };
  return map[String(encoding).toLowerCase()] || 'utf8';
}

/**
 * Read a text file and return metadata (content, size, mtimeMs, encoding, eol).
 * @param {string} filePath
 * @param {string} [encoding]
 */
async function readTextFile(filePath, encoding = 'utf8') {
  const normEnc = normalizeEncoding(encoding);
  const stat = await fsp.stat(filePath);
  const rawBuffer = await fsp.readFile(filePath);

  let detectedEncoding = normEnc;
  let content;
  if (rawBuffer.length >= 2 && rawBuffer[0] === 0xff && rawBuffer[1] === 0xfe && encoding === 'utf8') {
    detectedEncoding = 'utf16le';
    content = rawBuffer.slice(2).toString('utf16le');
  } else if (
    rawBuffer.length >= 3 &&
    rawBuffer[0] === 0xef &&
    rawBuffer[1] === 0xbb &&
    rawBuffer[2] === 0xbf &&
    encoding === 'utf8'
  ) {
    content = rawBuffer.slice(3).toString('utf8');
  } else {
    content = rawBuffer.toString(normEnc);
  }

  const eol = content.includes('\r\n') ? 'CRLF' : 'LF';
  return {
    path: filePath,
    name: path.basename(filePath),
    content,
    size: stat.size,
    mtimeMs: stat.mtimeMs,
    encoding: detectedEncoding,
    eol,
  };
}

/**
 * Save text content to a file.
 * @param {string} filePath
 * @param {string} content
 * @param {string} [encoding]
 */
async function writeTextFile(filePath, content, encoding = 'utf8') {
  const normEnc = normalizeEncoding(encoding);
  await fsp.mkdir(path.dirname(filePath), { recursive: true });
  await fsp.writeFile(filePath, content, { encoding: normEnc });
  const stat = await fsp.stat(filePath);
  return {
    path: filePath,
    name: path.basename(filePath),
    size: stat.size,
    mtimeMs: stat.mtimeMs,
  };
}

/**
 * Recursively build a directory tree up to maxDepth.
 * @param {string} dirPath
 * @param {number} [maxDepth]
 * @param {number} [depth]
 */
async function readDirTree(dirPath, maxDepth = 4, depth = 0) {
  const entries = await fsp.readdir(dirPath, { withFileTypes: true });
  const sorted = entries.sort((a, b) => {
    if (a.isDirectory() !== b.isDirectory()) {
      return a.isDirectory() ? -1 : 1;
    }
    return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
  });

  const result = [];
  for (const entry of sorted) {
    if (entry.isDirectory() && IGNORED_DIRS.has(entry.name)) {
      continue;
    }
    const fullPath = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      const children = depth < maxDepth ? await readDirTree(fullPath, maxDepth, depth + 1) : [];
      result.push({
        name: entry.name,
        path: fullPath,
        isDirectory: true,
        children,
      });
    } else {
      result.push({
        name: entry.name,
        path: fullPath,
        isDirectory: false,
        ext: path.extname(entry.name).toLowerCase(),
      });
    }
  }
  return result;
}

/**
 * Search for a pattern across text files in a folder.
 * @param {{ rootDir: string, query: string, isRegex?: boolean, caseSensitive?: boolean, wholeWord?: boolean, maxResults?: number }} options
 */
async function searchInFolder(options) {
  const {
    rootDir,
    query,
    isRegex = false,
    caseSensitive = false,
    wholeWord = false,
    maxResults = 300,
  } = options;

  if (!rootDir || !query) return [];

  let patternSource = isRegex ? query : query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  if (wholeWord) {
    patternSource = `\\b(?:${patternSource})\\b`;
  }
  const flags = caseSensitive ? 'g' : 'gi';
  const regex = new RegExp(patternSource, flags);

  const matches = [];

  async function walk(currentDir) {
    if (matches.length >= maxResults) return;
    let entries;
    try {
      entries = await fsp.readdir(currentDir, { withFileTypes: true });
    } catch {
      return;
    }

    for (const entry of entries) {
      if (matches.length >= maxResults) return;
      if (entry.isDirectory()) {
        if (!IGNORED_DIRS.has(entry.name)) {
          await walk(path.join(currentDir, entry.name));
        }
        continue;
      }

      const ext = path.extname(entry.name).toLowerCase();
      if (BINARY_EXTENSIONS.has(ext)) continue;

      const fullPath = path.join(currentDir, entry.name);
      try {
        const stat = await fsp.stat(fullPath);
        if (stat.size > 2 * 1024 * 1024) continue; // Skip >2MB files
        const content = await fsp.readFile(fullPath, 'utf8');
        if (content.includes('\u0000')) continue; // Skip binary content

        const lines = content.split(/\r?\n/);
        for (let i = 0; i < lines.length; i++) {
          regex.lastIndex = 0;
          const m = regex.exec(lines[i]);
          if (m) {
            matches.push({
              filePath: fullPath,
              relativePath: path.relative(rootDir, fullPath),
              fileName: entry.name,
              line: i + 1,
              column: m.index + 1,
              preview: lines[i].trim().slice(0, 180),
            });
            if (matches.length >= maxResults) break;
          }
        }
      } catch {
        // Ignore unreadable files
      }
    }
  }

  await walk(rootDir);
  return matches;
}

/**
 * Compute cryptographic hashes for input text.
 * @param {string} text
 */
function computeHashes(text) {
  const str = String(text ?? '');
  return {
    md5: crypto.createHash('md5').update(str, 'utf8').digest('hex'),
    sha1: crypto.createHash('sha1').update(str, 'utf8').digest('hex'),
    sha256: crypto.createHash('sha256').update(str, 'utf8').digest('hex'),
    sha512: crypto.createHash('sha512').update(str, 'utf8').digest('hex'),
    byteLength: Buffer.byteLength(str, 'utf8'),
  };
}

module.exports = {
  normalizeEncoding,
  readTextFile,
  writeTextFile,
  readDirTree,
  searchInFolder,
  computeHashes,
  existsSync: fs.existsSync,
};
