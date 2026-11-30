const assert = require('assert');
const path = require('path');
const os = require('os');
const fsp = require('fs/promises');
const fileService = require('../src/main/fileService');
const transforms = require('../src/renderer/services/transforms');

async function runTests() {
  console.log('Running AetherPad Pro smoke tests...');

  // 1. Text transform tests
  assert.strictEqual(transforms.toUpper('hello'), 'HELLO');
  assert.strictEqual(transforms.toLower('HELLO'), 'hello');
  assert.strictEqual(transforms.toTitleCase('hello world'), 'Hello World');
  assert.strictEqual(transforms.toCamelCase('hello_world_test'), 'helloWorldTest');
  assert.strictEqual(transforms.toSnakeCase('helloWorldTest'), 'hello_world_test');
  assert.strictEqual(transforms.toKebabCase('helloWorldTest'), 'hello-world-test');
  assert.strictEqual(transforms.invertCase('AbC'), 'aBc');

  assert.strictEqual(transforms.sortLinesAsc('c\na\nb'), 'a\nb\nc');
  assert.strictEqual(transforms.sortLinesDesc('a\nc\nb'), 'c\nb\na');
  assert.strictEqual(transforms.sortLinesNumeric('10\n2\n1'), '1\n2\n10');
  assert.strictEqual(transforms.removeDuplicateLines('a\nb\na\nc'), 'a\nb\nc');
  assert.strictEqual(transforms.removeEmptyLines('a\n\n  \nb'), 'a\nb');
  assert.strictEqual(transforms.addLineNumbers('x\ny'), '1: x\n2: y');

  const formattedJson = transforms.formatJson('{"b":1,"a":2}', 2);
  assert.ok(formattedJson.includes('\n  "b": 1'));
  assert.strictEqual(transforms.minifyJson('{\n "a": 1 \n}'), '{"a":1}');
  assert.strictEqual(transforms.sortJsonKeys('{"b":1,"a":2}', 0), '{"a":2,"b":1}');

  const b64 = transforms.base64Encode('AetherPad Pro');
  assert.strictEqual(transforms.base64Decode(b64), 'AetherPad Pro');
  assert.strictEqual(transforms.urlDecode(transforms.urlEncode('a b&c=1')), 'a b&c=1');
  assert.strictEqual(transforms.htmlDecode(transforms.htmlEncode('<div>"ok"</div>')), '<div>"ok"</div>');

  const mdTable = transforms.csvToMarkdownTable('Name,Role\nAmaya,Dev');
  assert.ok(mdTable.includes('| Name | Role |'));

  assert.strictEqual(transforms.detectLanguage('app.ts'), 'typescript');
  assert.strictEqual(transforms.detectLanguage('Dockerfile'), 'dockerfile');
  assert.strictEqual(transforms.detectLanguage('script.py'), 'python');

  const stats = transforms.computeDocumentStats('Hello world\nHello again');
  assert.strictEqual(stats.lines, 2);
  assert.strictEqual(stats.words, 4);

  // 2. File service tests
  const tmpDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'aetherpad-test-'));
  try {
    const fileA = path.join(tmpDir, 'sample.txt');
    const fileB = path.join(tmpDir, 'nested', 'code.js');
    await fileService.writeTextFile(fileA, 'Line one\r\nFindMe here\r\n');
    await fileService.writeTextFile(fileB, 'const findMe = 42;\n');

    const readA = await fileService.readTextFile(fileA);
    assert.strictEqual(readA.eol, 'CRLF');
    assert.ok(readA.content.includes('FindMe'));

    const tree = await fileService.readDirTree(tmpDir);
    assert.strictEqual(tree.length, 2);

    const searchMatches = await fileService.searchInFolder({
      rootDir: tmpDir,
      query: 'findme',
      caseSensitive: false,
    });
    assert.strictEqual(searchMatches.length, 2);

    const hashes = fileService.computeHashes('abc');
    assert.strictEqual(hashes.sha256, 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  } finally {
    await fsp.rm(tmpDir, { recursive: true, force: true });
  }

  console.log('ALL SMOKE TESTS PASSED!');
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
