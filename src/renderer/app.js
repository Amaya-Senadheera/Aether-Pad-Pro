/* global monaco, lucide, marked, AetherTransforms, AetherThemes, AetherSnippets, AetherLanguages */

(() => {
  const api = window.aetherAPI;
  const T = window.AetherTransforms;

  // ---------------- STATE ----------------
  const state = {
    tabs: [],
    activeTabId: null,
    secondaryTabId: null,
    splitMode: false,
    diffMode: false,
    theme: 'obsidian',
    sidebarOpen: true,
    sidebarTab: 'explorer',
    drawerOpen: false,
    drawerTab: 'markdown',
    terminalOpen: false,
    zenMode: false,
    wordWrap: false,
    showWhitespace: false,
    minimap: true,
    fontSize: 14,
    tabSize: 2,
    insertSpaces: true,
    workspacePath: null,
    workspaceTree: [],
    clipboardHistory: [],
    macroRecording: false,
    currentMacro: [],
    savedMacros: [],
    lastSearchResults: [],
    recentFiles: [],
    pendingExternalChange: null,
  };

  let primaryEditor = null;
  let secondaryEditor = null;
  let diffEditor = null;
  let tabCounter = 1;
  let suppressMacroCapture = false;
  let sessionSaveTimer = null;

  const $ = (id) => document.getElementById(id);

  // ---------------- HELPERS ----------------
  function refreshIcons() {
    if (window.lucide) {
      lucide.createIcons();
    }
  }

  function showToast(message, type = 'info') {
    const container = $('toastContainer');
    const toast = document.createElement('div');
    toast.className = 'toast';
    const color =
      type === 'error'
        ? 'var(--danger)'
        : type === 'success'
        ? 'var(--success)'
        : type === 'warning'
        ? 'var(--warning)'
        : 'var(--accent)';
    toast.innerHTML = `<span style="width:8px;height:8px;border-radius:50%;background:${color};flex-shrink:0;"></span><span>${escapeHtml(
      message
    )}</span>`;
    container.appendChild(toast);
    setTimeout(() => {
      toast.style.opacity = '0';
      toast.style.transition = 'opacity 0.2s';
      setTimeout(() => toast.remove(), 220);
    }, 2800);
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function getActiveTab() {
    return state.tabs.find((t) => t.id === state.activeTabId) || null;
  }

  function getSecondaryTab() {
    return state.tabs.find((t) => t.id === state.secondaryTabId) || null;
  }

  function scheduleSessionSave() {
    clearTimeout(sessionSaveTimer);
    sessionSaveTimer = setTimeout(persistSession, 600);
  }

  async function persistSession() {
    const serializedTabs = state.tabs.map((tab) => ({
      title: tab.title,
      filePath: tab.filePath,
      language: tab.language,
      encoding: tab.encoding,
      eol: tab.eol,
      pinned: tab.pinned,
      readOnly: tab.readOnly,
      bookmarks: [...tab.bookmarks],
      content: tab.filePath && !tab.dirty ? null : tab.model.getValue(),
      dirty: tab.dirty,
    }));

    const activeIdx = state.tabs.findIndex((t) => t.id === state.activeTabId);

    await api.saveSession({
      theme: state.theme,
      fontSize: state.fontSize,
      wordWrap: state.wordWrap,
      minimap: state.minimap,
      showWhitespace: state.showWhitespace,
      tabSize: state.tabSize,
      insertSpaces: state.insertSpaces,
      workspacePath: state.workspacePath,
      recentFiles: state.recentFiles.slice(0, 15),
      savedMacros: state.savedMacros.slice(0, 20),
      activeTabIndex: activeIdx,
      tabs: serializedTabs,
    });
  }

  // ---------------- THEME ----------------
  function applyTheme(themeId) {
    const valid = AetherThemes.LIST.some((t) => t.id === themeId) ? themeId : 'obsidian';
    state.theme = valid;
    document.documentElement.setAttribute('data-theme', valid);
    if (window.monaco) {
      monaco.editor.setTheme(valid);
    }
    scheduleSessionSave();
  }

  // ---------------- MONACO INIT ----------------
  function initMonaco() {
    return new Promise((resolve) => {
      window.require.config({ paths: { vs: '../../node_modules/monaco-editor/min/vs' } });
      window.require(['vs/editor/editor.main'], () => {
        AetherThemes.registerAll(monaco);

        const baseOptions = {
          theme: state.theme,
          fontSize: state.fontSize,
          fontFamily: "'Cascadia Code', 'JetBrains Mono', 'Fira Code', Consolas, monospace",
          fontLigatures: true,
          automaticLayout: true,
          minimap: { enabled: state.minimap },
          wordWrap: state.wordWrap ? 'on' : 'off',
          renderWhitespace: state.showWhitespace ? 'all' : 'selection',
          smoothScrolling: true,
          cursorBlinking: 'smooth',
          cursorSmoothCaretAnimation: 'on',
          bracketPairColorization: { enabled: true },
          guides: { bracketPairs: true, indentation: true },
          glyphMargin: true,
          folding: true,
          multiCursorModifier: 'alt',
          stickyScroll: { enabled: true },
          tabSize: state.tabSize,
          insertSpaces: state.insertSpaces,
          padding: { top: 10, bottom: 16 },
        };

        primaryEditor = monaco.editor.create($('monacoPrimary'), baseOptions);
        secondaryEditor = monaco.editor.create($('monacoSecondary'), { ...baseOptions });
        diffEditor = monaco.editor.createDiffEditor($('monacoDiff'), {
          ...baseOptions,
          readOnly: false,
          renderSideBySide: true,
        });

        primaryEditor.onDidChangeCursorSelection(() => {
          updateStatusBar();
        });

        primaryEditor.onDidFocusEditorText(() => {
          updateStatusBar();
        });

        // Capture copy actions into Clipboard History
        primaryEditor.onKeyDown((e) => {
          if ((e.ctrlKey || e.metaKey) && e.keyCode === monaco.KeyCode.KeyC) {
            setTimeout(captureSelectionToClipboardHistory, 30);
          }
        });

        resolve();
      });
    });
  }

  function captureSelectionToClipboardHistory() {
    if (!primaryEditor) return;
    const sel = primaryEditor.getSelection();
    const model = primaryEditor.getModel();
    if (!sel || !model || sel.isEmpty()) return;
    const text = model.getValueInRange(sel);
    if (!text) return;
    pushClipboardHistory(text);
  }

  function pushClipboardHistory(text) {
    if (!text) return;
    state.clipboardHistory = [text, ...state.clipboardHistory.filter((x) => x !== text)].slice(0, 30);
    if (state.sidebarOpen && state.sidebarTab === 'clipboard') {
      renderSidebarContent();
    }
  }

  // ---------------- TABS MANAGEMENT ----------------
  function createTab({
    title,
    filePath = null,
    content = '',
    language = null,
    encoding = 'utf8',
    eol = 'LF',
    pinned = false,
    readOnly = false,
    bookmarks = [],
    dirty = false,
    activate = true,
  } = {}) {
    if (filePath) {
      const existing = state.tabs.find((t) => t.filePath === filePath);
      if (existing) {
        if (activate) setActiveTab(existing.id);
        return existing;
      }
    }

    const tabTitle = title || (filePath ? filePath.split(/[\\/]/).pop() : `Untitled-${tabCounter++}`);
    const detectedLang = language || T.detectLanguage(tabTitle);
    const model = monaco.editor.createModel(content, detectedLang);
    model.updateOptions({ tabSize: state.tabSize, insertSpaces: state.insertSpaces });
    if (eol === 'CRLF') {
      model.setEOL(monaco.editor.EndOfLineSequence.CRLF);
    } else {
      model.setEOL(monaco.editor.EndOfLineSequence.LF);
    }

    const tab = {
      id: `tab-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      title: tabTitle,
      filePath,
      language: detectedLang,
      encoding,
      eol,
      dirty,
      pinned,
      readOnly,
      model,
      viewState: null,
      bookmarks: new Set(bookmarks),
      bookmarkDecorations: [],
    };

    model.onDidChangeContent((event) => {
      if (!tab.dirty) {
        tab.dirty = true;
        renderTabs();
      }
      if (state.macroRecording && !suppressMacroCapture) {
        for (const change of event.changes) {
          state.currentMacro.push({ type: 'insertText', text: change.text });
        }
      }
      if (tab.id === state.activeTabId) {
        updateStatusBar();
        if (state.drawerOpen) renderDrawerBody();
        if (state.sidebarOpen && state.sidebarTab === 'bookmarks') renderSidebarContent();
      }
      scheduleSessionSave();
    });

    state.tabs.push(tab);
    if (filePath) {
      api.watchFile(filePath);
      addRecentFile(filePath);
    }

    if (activate) {
      setActiveTab(tab.id);
    } else {
      renderTabs();
    }
    syncBookmarkDecorations(tab);
    scheduleSessionSave();
    return tab;
  }

  function addRecentFile(filePath) {
    if (!filePath) return;
    state.recentFiles = [filePath, ...state.recentFiles.filter((p) => p !== filePath)].slice(0, 15);
  }

  function setActiveTab(tabId) {
    const prev = getActiveTab();
    if (prev && primaryEditor) {
      prev.viewState = primaryEditor.saveViewState();
    }

    const next = state.tabs.find((t) => t.id === tabId);
    if (!next) return;

    state.activeTabId = tabId;
    primaryEditor.setModel(next.model);
    primaryEditor.updateOptions({ readOnly: next.readOnly });
    if (next.viewState) {
      primaryEditor.restoreViewState(next.viewState);
    }
    primaryEditor.focus();

    $('titleFileDisplay').textContent = next.filePath ? next.filePath : next.title;
    syncBookmarkDecorations(next);
    renderTabs();
    updateStatusBar();
    if (state.drawerOpen) renderDrawerBody();
    if (state.sidebarOpen && state.sidebarTab === 'bookmarks') renderSidebarContent();
    scheduleSessionSave();
  }

  function closeTab(tabId) {
    const idx = state.tabs.findIndex((t) => t.id === tabId);
    if (idx === -1) return;
    const tab = state.tabs[idx];

    if (tab.dirty) {
      const ok = confirm(`"${tab.title}" has unsaved changes. Close anyway?`);
      if (!ok) return;
    }

    if (tab.filePath) {
      api.unwatchFile(tab.filePath);
    }

    if (state.secondaryTabId === tabId) {
      state.secondaryTabId = null;
      if (state.splitMode) toggleSplitMode(false);
    }

    state.tabs.splice(idx, 1);

    if (state.tabs.length === 0) {
      createTab({ content: '' });
    } else if (state.activeTabId === tabId) {
      const nextTab = state.tabs[Math.min(idx, state.tabs.length - 1)];
      setActiveTab(nextTab.id);
    } else {
      renderTabs();
    }
    tab.model.dispose();
    scheduleSessionSave();
  }

  function renderTabs() {
    const bar = $('tabsBar');
    bar.innerHTML = '';

    // Sort pinned tabs first visually while preserving order
    const ordered = [
      ...state.tabs.filter((t) => t.pinned),
      ...state.tabs.filter((t) => !t.pinned),
    ];

    ordered.forEach((tab) => {
      const el = document.createElement('div');
      el.className = `tab-item${tab.id === state.activeTabId ? ' active' : ''}${tab.pinned ? ' pinned' : ''}`;
      el.title = tab.filePath || tab.title;
      el.draggable = true;

      el.innerHTML = `
        <div class="tab-label-wrap">
          <span class="tab-lang-dot"></span>
          ${tab.readOnly ? '<i data-lucide="lock" width="11" height="11"></i>' : ''}
          <span class="tab-title">${escapeHtml(tab.title)}</span>
          ${tab.dirty ? '<span class="tab-dirty" title="Unsaved changes"></span>' : ''}
        </div>
        <button class="tab-close" title="Close (Middle-click)">
          <i data-lucide="x" width="12" height="12"></i>
        </button>
      `;

      el.addEventListener('click', (e) => {
        if (e.target.closest('.tab-close')) {
          closeTab(tab.id);
        } else {
          setActiveTab(tab.id);
        }
      });

      el.addEventListener('auxclick', (e) => {
        if (e.button === 1) closeTab(tab.id);
      });

      el.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        openTabContextMenu(e.clientX, e.clientY, tab);
      });

      // Drag reorder
      el.addEventListener('dragstart', (e) => {
        e.dataTransfer.setData('text/tab-id', tab.id);
      });
      el.addEventListener('dragover', (e) => e.preventDefault());
      el.addEventListener('drop', (e) => {
        const draggedId = e.dataTransfer.getData('text/tab-id');
        if (!draggedId || draggedId === tab.id) return;
        const fromIdx = state.tabs.findIndex((t) => t.id === draggedId);
        const toIdx = state.tabs.findIndex((t) => t.id === tab.id);
        if (fromIdx !== -1 && toIdx !== -1) {
          const [moved] = state.tabs.splice(fromIdx, 1);
          state.tabs.splice(toIdx, 0, moved);
          renderTabs();
          scheduleSessionSave();
        }
      });

      bar.appendChild(el);
    });

    refreshIcons();
  }

  // ---------------- FILE OPERATIONS ----------------
  async function openFiles() {
    const files = await api.openFilesDialog();
    for (const f of files) {
      createTab({
        filePath: f.path,
        title: f.name,
        content: f.content,
        encoding: f.encoding,
        eol: f.eol,
        dirty: false,
      });
    }
  }

  async function openFileByPath(filePath) {
    try {
      const existing = state.tabs.find((t) => t.filePath === filePath);
      if (existing) {
        setActiveTab(existing.id);
        return;
      }
      const f = await api.readFile(filePath);
      createTab({
        filePath: f.path,
        title: f.name,
        content: f.content,
        encoding: f.encoding,
        eol: f.eol,
        dirty: false,
      });
    } catch (err) {
      showToast(`Failed to open file: ${err.message}`, 'error');
    }
  }

  async function saveActiveTab(saveAs = false) {
    const tab = getActiveTab();
    if (!tab) return;
    const content = tab.model.getValue();

    let saved;
    if (!tab.filePath || saveAs) {
      saved = await api.saveFileDialog(tab.filePath || tab.title, content, tab.encoding);
      if (!saved) return;
      if (tab.filePath && tab.filePath !== saved.path) {
        api.unwatchFile(tab.filePath);
      }
      tab.filePath = saved.path;
      tab.title = saved.name;
      const newLang = T.detectLanguage(saved.name);
      if (newLang !== tab.language) {
        tab.language = newLang;
        monaco.editor.setModelLanguage(tab.model, newLang);
      }
      api.watchFile(tab.filePath);
      addRecentFile(tab.filePath);
    } else {
      saved = await api.saveFile(tab.filePath, content, tab.encoding);
    }

    tab.dirty = false;
    $('titleFileDisplay').textContent = tab.filePath || tab.title;
    renderTabs();
    updateStatusBar();
    scheduleSessionSave();
    showToast(`Saved ${tab.title}`, 'success');
    if (state.workspacePath) refreshWorkspaceTree();
  }

  async function openFolder() {
    const res = await api.openFolderDialog();
    if (!res) return;
    state.workspacePath = res.folderPath;
    state.workspaceTree = res.tree;
    state.sidebarOpen = true;
    state.sidebarTab = 'explorer';
    updateLayoutVisibility();
    renderSidebarContent();
    $('termCwdLabel').textContent = res.folderPath;
    scheduleSessionSave();
    showToast(`Opened folder: ${res.name}`, 'success');
  }

  async function refreshWorkspaceTree() {
    if (!state.workspacePath) return;
    state.workspaceTree = await api.readDirTree(state.workspacePath);
    if (state.sidebarOpen && state.sidebarTab === 'explorer') {
      renderSidebarContent();
    }
  }

  // ---------------- BOOKMARKS ----------------
  function toggleBookmark(lineNumber = null) {
    const tab = getActiveTab();
    if (!tab || !primaryEditor) return;
    const ln = lineNumber || primaryEditor.getPosition().lineNumber;
    if (tab.bookmarks.has(ln)) {
      tab.bookmarks.delete(ln);
    } else {
      tab.bookmarks.add(ln);
    }
    syncBookmarkDecorations(tab);
    if (state.sidebarOpen && state.sidebarTab === 'bookmarks') renderSidebarContent();
    scheduleSessionSave();
  }

  function jumpBookmark(direction = 1) {
    const tab = getActiveTab();
    if (!tab || !tab.bookmarks.size) {
      showToast('No bookmarks in current file', 'warning');
      return;
    }
    const sorted = [...tab.bookmarks].sort((a, b) => a - b);
    const cur = primaryEditor.getPosition().lineNumber;
    let target;
    if (direction > 0) {
      target = sorted.find((l) => l > cur) ?? sorted[0];
    } else {
      target = [...sorted].reverse().find((l) => l < cur) ?? sorted[sorted.length - 1];
    }
    primaryEditor.revealLineInCenter(target);
    primaryEditor.setPosition({ lineNumber: target, column: 1 });
    primaryEditor.focus();
  }

  function syncBookmarkDecorations(tab) {
    if (!primaryEditor || tab.id !== state.activeTabId) return;
    const decs = [...tab.bookmarks].map((ln) => ({
      range: new monaco.Range(ln, 1, ln, 1),
      options: {
        isWholeLine: true,
        className: 'bookmark-line-highlight',
        glyphMarginClassName: 'bookmark-glyph',
        glyphMarginHoverMessage: { value: `Bookmark (Line ${ln})` },
      },
    }));
    tab.bookmarkDecorations = primaryEditor.deltaDecorations(tab.bookmarkDecorations || [], decs);
  }

  // ---------------- TEXT TRANSFORMS & MACROS ----------------
  function applyTransform(name, fn) {
    const tab = getActiveTab();
    if (!tab || !primaryEditor) return;
    if (tab.readOnly) {
      showToast('File is Read-Only', 'warning');
      return;
    }

    const selection = primaryEditor.getSelection();
    const hasSelection = selection && !selection.isEmpty();
    const targetRange = hasSelection ? selection : tab.model.getFullModelRange();
    const input = tab.model.getValueInRange(targetRange);

    try {
      const output = fn(input);
      suppressMacroCapture = true;
      primaryEditor.executeEdits('aether-transform', [
        { range: targetRange, text: output, forceMoveMarkers: true },
      ]);
      suppressMacroCapture = false;

      if (state.macroRecording) {
        state.currentMacro.push({ type: 'transform', name });
      }
      showToast(`Applied: ${name}`, 'success');
    } catch (err) {
      suppressMacroCapture = false;
      showToast(`Transform error: ${err.message}`, 'error');
    }
  }

  const TRANSFORM_REGISTRY = {
    'UPPERCASE': T.toUpper,
    'lowercase': T.toLower,
    'Title Case': T.toTitleCase,
    'camelCase': T.toCamelCase,
    'snake_case': T.toSnakeCase,
    'kebab-case': T.toKebabCase,
    'Invert Case': T.invertCase,
    'Sort Lines (A-Z)': T.sortLinesAsc,
    'Sort Lines (Z-A)': T.sortLinesDesc,
    'Sort Lines (Numeric)': T.sortLinesNumeric,
    'Sort Lines (By Length)': T.sortLinesLength,
    'Reverse Lines': T.reverseLines,
    'Remove Duplicate Lines': T.removeDuplicateLines,
    'Remove Empty Lines': T.removeEmptyLines,
    'Trim Lines': T.trimLines,
    'Add Line Numbers': T.addLineNumbers,
    'Join Lines': T.joinLines,
    'Format JSON': (s) => T.formatJson(s, state.tabSize),
    'Minify JSON': T.minifyJson,
    'Sort JSON Keys': (s) => T.sortJsonKeys(s, state.tabSize),
    'Format XML / HTML': T.formatXml,
    'Minify XML / HTML': T.minifyXml,
    'CSV to Markdown Table': T.csvToMarkdownTable,
    'Base64 Encode': T.base64Encode,
    'Base64 Decode': T.base64Decode,
    'URL Encode': T.urlEncode,
    'URL Decode': T.urlDecode,
    'HTML Entity Encode': T.htmlEncode,
    'HTML Entity Decode': T.htmlDecode,
    'Decode JWT Token': T.decodeJwt,
  };

  function toggleMacroRecording() {
    state.macroRecording = !state.macroRecording;
    if (state.macroRecording) {
      state.currentMacro = [];
      $('btnToggleMacroRec').classList.add('recording');
      $('statusMacro').style.display = 'inline-flex';
      showToast('Macro recording started...', 'info');
    } else {
      $('btnToggleMacroRec').classList.remove('recording');
      $('statusMacro').style.display = 'none';
      if (state.currentMacro.length > 0) {
        const name = `Macro #${state.savedMacros.length + 1} (${state.currentMacro.length} steps)`;
        state.savedMacros.unshift({ name, steps: [...state.currentMacro] });
        scheduleSessionSave();
        showToast(`Macro saved: ${name}`, 'success');
      } else {
        showToast('Macro recording stopped (empty)', 'warning');
      }
      if (state.sidebarOpen && state.sidebarTab === 'macros') renderSidebarContent();
    }
  }

  function playMacro(macroSteps = null, repeat = 1) {
    const steps = macroSteps || state.currentMacro;
    if (!steps || !steps.length) {
      showToast('No macro recorded yet', 'warning');
      return;
    }
    for (let r = 0; r < repeat; r++) {
      for (const step of steps) {
        if (step.type === 'transform' && TRANSFORM_REGISTRY[step.name]) {
          applyTransform(step.name, TRANSFORM_REGISTRY[step.name]);
        } else if (step.type === 'insertText' && primaryEditor) {
          const pos = primaryEditor.getPosition();
          suppressMacroCapture = true;
          primaryEditor.executeEdits('macro-play', [
            { range: new monaco.Range(pos.lineNumber, pos.column, pos.lineNumber, pos.column), text: step.text },
          ]);
          suppressMacroCapture = false;
        }
      }
    }
    showToast(`Played macro (${repeat}x)`, 'success');
  }

  // ---------------- SPLIT VIEW & DIFF COMPARE ----------------
  function toggleSplitMode(forceState = null) {
    if (state.diffMode) toggleDiffMode(false);
    state.splitMode = forceState !== null ? forceState : !state.splitMode;
    $('btnToggleSplit').classList.toggle('active', state.splitMode);

    if (state.splitMode) {
      const targetTab =
        state.tabs.find((t) => t.id !== state.activeTabId) || getActiveTab();
      state.secondaryTabId = targetTab ? targetTab.id : null;
      if (targetTab) {
        secondaryEditor.setModel(targetTab.model);
      }
      $('monacoSecondary').classList.remove('hidden');
      $('splitDivider').classList.remove('hidden');
    } else {
      $('monacoSecondary').classList.add('hidden');
      $('splitDivider').classList.add('hidden');
    }
    primaryEditor.layout();
    secondaryEditor.layout();
  }

  function toggleDiffMode(forceState = null, leftId = null, rightId = null) {
    if (state.splitMode) toggleSplitMode(false);
    state.diffMode = forceState !== null ? forceState : !state.diffMode;
    $('btnToggleDiff').classList.toggle('active', state.diffMode);

    if (state.diffMode) {
      if (state.tabs.length < 2) {
        showToast('Open at least 2 tabs to compare side-by-side', 'warning');
        state.diffMode = false;
        $('btnToggleDiff').classList.remove('active');
        return;
      }
      $('monacoPrimary').classList.add('hidden');
      $('monacoDiff').classList.remove('hidden');
      $('diffToolbar').classList.remove('hidden');

      const leftSelect = $('diffLeftSelect');
      const rightSelect = $('diffRightSelect');
      leftSelect.innerHTML = state.tabs.map((t) => `<option value="${t.id}">${escapeHtml(t.title)}</option>`).join('');
      rightSelect.innerHTML = state.tabs.map((t) => `<option value="${t.id}">${escapeHtml(t.title)}</option>`).join('');

      leftSelect.value = leftId || state.tabs[0].id;
      rightSelect.value = rightId || (state.activeTabId !== leftSelect.value ? state.activeTabId : state.tabs[1].id);
      updateDiffModels();
    } else {
      $('monacoDiff').classList.add('hidden');
      $('diffToolbar').classList.add('hidden');
      $('monacoPrimary').classList.remove('hidden');
      primaryEditor.layout();
    }
  }

  function updateDiffModels() {
    const leftTab = state.tabs.find((t) => t.id === $('diffLeftSelect').value);
    const rightTab = state.tabs.find((t) => t.id === $('diffRightSelect').value);
    if (leftTab && rightTab) {
      diffEditor.setModel({ original: leftTab.model, modified: rightTab.model });
      diffEditor.layout();
    }
  }

  // ---------------- SIDEBAR VIEWS ----------------
  function updateLayoutVisibility() {
    $('sidebar').classList.toggle('hidden', !state.sidebarOpen);
    $('resizerLeft').classList.toggle('hidden', !state.sidebarOpen);
    $('btnToggleSidebar').classList.toggle('active', state.sidebarOpen);

    $('rightDrawer').classList.toggle('hidden', !state.drawerOpen);
    $('resizerRight').classList.toggle('hidden', !state.drawerOpen);
    $('btnToggleDrawer').classList.toggle('active', state.drawerOpen);

    $('bottomPanel').classList.toggle('hidden', !state.terminalOpen);
    $('resizerBottom').classList.toggle('hidden', !state.terminalOpen);
    $('btnToggleTerminal').classList.toggle('active', state.terminalOpen);

    document.querySelectorAll('.activity-btn[data-side]').forEach((btn) => {
      btn.classList.toggle('active', state.sidebarOpen && btn.dataset.side === state.sidebarTab);
    });

    setTimeout(() => {
      primaryEditor?.layout();
      secondaryEditor?.layout();
      diffEditor?.layout();
    }, 30);
  }

  function switchSidebar(tabName) {
    if (state.sidebarOpen && state.sidebarTab === tabName) {
      state.sidebarOpen = false;
    } else {
      state.sidebarOpen = true;
      state.sidebarTab = tabName;
    }
    updateLayoutVisibility();
    if (state.sidebarOpen) renderSidebarContent();
  }

  function renderSidebarContent() {
    const content = $('sidebarContent');
    const actions = $('sidebarActions');
    const titleEl = $('sidebarTitle');
    actions.innerHTML = '';

    if (state.sidebarTab === 'explorer') {
      titleEl.textContent = 'Explorer';
      actions.innerHTML = `
        <button class="icon-btn" id="sbNewFile" title="New File in Folder"><i data-lucide="file-plus" width="13" height="13"></i></button>
        <button class="icon-btn" id="sbRefresh" title="Refresh Folder"><i data-lucide="refresh-cw" width="13" height="13"></i></button>
        <button class="icon-btn" id="sbOpenFolder" title="Open Folder"><i data-lucide="folder-open" width="13" height="13"></i></button>
      `;

      if (!state.workspacePath) {
        content.innerHTML = `
          <div class="sidebar-empty">
            <i data-lucide="folder-kanban" width="34" height="34" style="color:var(--accent);"></i>
            <div>No folder opened yet</div>
            <button class="primary-btn" id="sbOpenFolderBig">Open Workspace Folder</button>
            ${
              state.recentFiles.length
                ? `<div style="width:100%;text-align:left;margin-top:14px;">
                    <div class="tool-title">Recent Files</div>
                    ${state.recentFiles
                      .map(
                        (rf) =>
                          `<div class="tree-item recent-file-item" data-path="${escapeHtml(rf)}" title="${escapeHtml(rf)}">
                            <i data-lucide="file-text" width="13" height="13"></i>
                            <span>${escapeHtml(rf.split(/[\\/]/).pop())}</span>
                          </div>`
                      )
                      .join('')}
                  </div>`
                : ''
            }
          </div>
        `;
        $('sbOpenFolderBig')?.addEventListener('click', openFolder);
        content.querySelectorAll('.recent-file-item').forEach((el) => {
          el.addEventListener('click', () => openFileByPath(el.dataset.path));
        });
      } else {
        content.innerHTML = `<div style="font-size:11px;font-weight:700;color:var(--accent);padding:4px 6px;margin-bottom:4px;">${escapeHtml(
          state.workspacePath.split(/[\\/]/).pop()
        )}</div>`;
        const treeRoot = document.createElement('div');
        renderTreeNodes(state.workspaceTree, treeRoot);
        content.appendChild(treeRoot);
      }

      $('sbOpenFolder')?.addEventListener('click', openFolder);
      $('sbRefresh')?.addEventListener('click', refreshWorkspaceTree);
      $('sbNewFile')?.addEventListener('click', async () => {
        if (!state.workspacePath) return openFolder();
        const name = prompt('Enter new file name (e.g. notes.md or src/app.js):');
        if (!name) return;
        const created = await api.createEntry(state.workspacePath, name, false);
        await refreshWorkspaceTree();
        await openFileByPath(created);
      });
    } else if (state.sidebarTab === 'search') {
      titleEl.textContent = 'Find in Folder';
      content.innerHTML = `
        <div style="display:flex;flex-direction:column;gap:6px;">
          <input class="panel-input" id="wsSearchInput" placeholder="Search text or regex in folder..." />
          <div class="search-options-row">
            <button class="chip-toggle" id="wsCase">Aa Case</button>
            <button class="chip-toggle" id="wsWord">\\b Word</button>
            <button class="chip-toggle" id="wsRegex">.* Regex</button>
            <button class="primary-btn" id="wsRunSearch" style="padding:4px 10px;margin-left:auto;">Search</button>
          </div>
          <div id="wsSearchResults" style="margin-top:6px;">
            ${
              !state.workspacePath
                ? '<div style="color:var(--text-muted);font-size:12px;margin-top:10px;">Open a folder first to search across files.</div>'
                : ''
            }
          </div>
        </div>
      `;

      let optCase = false;
      let optWord = false;
      let optRegex = false;
      $('wsCase').addEventListener('click', (e) => {
        optCase = !optCase;
        e.currentTarget.classList.toggle('active', optCase);
      });
      $('wsWord').addEventListener('click', (e) => {
        optWord = !optWord;
        e.currentTarget.classList.toggle('active', optWord);
      });
      $('wsRegex').addEventListener('click', (e) => {
        optRegex = !optRegex;
        e.currentTarget.classList.toggle('active', optRegex);
      });

      const execSearch = async () => {
        if (!state.workspacePath) return openFolder();
        const q = $('wsSearchInput').value.trim();
        if (!q) return;
        $('wsSearchResults').innerHTML = '<div style="color:var(--text-muted);">Searching...</div>';
        const results = await api.searchInFolder({
          rootDir: state.workspacePath,
          query: q,
          caseSensitive: optCase,
          wholeWord: optWord,
          isRegex: optRegex,
        });
        if (!results.length) {
          $('wsSearchResults').innerHTML = '<div style="color:var(--text-muted);">No matches found.</div>';
          return;
        }
        $('wsSearchResults').innerHTML =
          `<div style="font-size:11px;color:var(--text-muted);margin-bottom:4px;">${results.length} matches</div>` +
          results
            .map(
              (m, i) => `
              <div class="match-card" data-idx="${i}">
                <div class="match-file">
                  <span>${escapeHtml(m.relativePath)}</span>
                  <span>:${m.line}</span>
                </div>
                <div class="match-preview">${escapeHtml(m.preview)}</div>
              </div>`
            )
            .join('');

        $('wsSearchResults')
          .querySelectorAll('.match-card')
          .forEach((card) => {
            card.addEventListener('click', async () => {
              const m = results[Number(card.dataset.idx)];
              await openFileByPath(m.filePath);
              primaryEditor.revealLineInCenter(m.line);
              primaryEditor.setPosition({ lineNumber: m.line, column: m.column });
              primaryEditor.focus();
            });
          });
      };

      $('wsRunSearch').addEventListener('click', execSearch);
      $('wsSearchInput').addEventListener('keydown', (e) => {
        if (e.key === 'Enter') execSearch();
      });
    } else if (state.sidebarTab === 'bookmarks') {
      titleEl.textContent = 'Bookmarks & Outline';
      const tab = getActiveTab();
      const bms = tab ? [...tab.bookmarks].sort((a, b) => a - b) : [];
      const outline = extractOutline(tab ? tab.model.getValue() : '');

      content.innerHTML = `
        <div class="tool-section">
          <div class="tool-title">Line Bookmarks (${bms.length})</div>
          ${
            bms.length
              ? bms
                  .map((ln) => {
                    const lineText = tab.model.getLineContent(ln).trim().slice(0, 60);
                    return `<div class="tree-item bm-jump" data-line="${ln}">
                      <i data-lucide="bookmark" width="13" height="13" style="color:var(--accent);"></i>
                      <span>Ln ${ln}: ${escapeHtml(lineText || '(empty)')}</span>
                    </div>`;
                  })
                  .join('')
              : '<div style="color:var(--text-muted);font-size:12px;">Press Ctrl+F2 to bookmark any line.</div>'
          }
        </div>
        <div class="tool-section">
          <div class="tool-title">Document Outline (${outline.length})</div>
          ${
            outline.length
              ? outline
                  .map(
                    (item) => `<div class="tree-item bm-jump" data-line="${item.line}">
                      <i data-lucide="hash" width="12" height="12" style="color:var(--accent-2);"></i>
                      <span>${escapeHtml(item.label)}</span>
                    </div>`
                  )
                  .join('')
              : '<div style="color:var(--text-muted);font-size:12px;">No functions or headings detected.</div>'
          }
        </div>
      `;

      content.querySelectorAll('.bm-jump').forEach((el) => {
        el.addEventListener('click', () => {
          const ln = Number(el.dataset.line);
          primaryEditor.revealLineInCenter(ln);
          primaryEditor.setPosition({ lineNumber: ln, column: 1 });
          primaryEditor.focus();
        });
      });
    } else if (state.sidebarTab === 'snippets') {
      titleEl.textContent = 'Snippets';
      content.innerHTML = AetherSnippets.map(
        (s, idx) => `
        <div class="match-card snippet-card" data-idx="${idx}">
          <div class="match-file">
            <span>${escapeHtml(s.title)}</span>
            <span style="color:var(--text-muted);">${s.lang}</span>
          </div>
          <div class="match-preview">${escapeHtml(s.code.split('\n')[0])}</div>
        </div>`
      ).join('');
      content.querySelectorAll('.snippet-card').forEach((card) => {
        card.addEventListener('click', () => {
          const s = AetherSnippets[Number(card.dataset.idx)];
          const pos = primaryEditor.getPosition();
          primaryEditor.executeEdits('insert-snippet', [
            {
              range: new monaco.Range(pos.lineNumber, pos.column, pos.lineNumber, pos.column),
              text: s.code,
            },
          ]);
          primaryEditor.focus();
          showToast(`Inserted snippet: ${s.title}`, 'success');
        });
      });
    } else if (state.sidebarTab === 'clipboard') {
      titleEl.textContent = 'Clipboard Ring';
      content.innerHTML = state.clipboardHistory.length
        ? state.clipboardHistory
            .map(
              (clip, idx) => `
            <div class="match-card clip-card" data-idx="${idx}">
              <div class="match-file"><span>Clip #${idx + 1}</span><span>${clip.length} chars</span></div>
              <div class="match-preview">${escapeHtml(clip)}</div>
            </div>`
            )
            .join('')
        : '<div class="sidebar-empty">Copy text in the editor (Ctrl+C) to build your clipboard history ring.</div>';

      content.querySelectorAll('.clip-card').forEach((card) => {
        card.addEventListener('click', () => {
          const text = state.clipboardHistory[Number(card.dataset.idx)];
          const sel = primaryEditor.getSelection();
          primaryEditor.executeEdits('clip-paste', [{ range: sel, text }]);
          primaryEditor.focus();
        });
      });
    } else if (state.sidebarTab === 'macros') {
      titleEl.textContent = 'Saved Macros';
      content.innerHTML = `
        <div style="display:flex;gap:6px;margin-bottom:10px;">
          <button class="primary-btn" id="sbRecMacro" style="flex:1;">${
            state.macroRecording ? 'Stop Recording' : 'Record New Macro'
          }</button>
        </div>
        ${
          state.savedMacros.length
            ? state.savedMacros
                .map(
                  (m, i) => `
                <div class="match-card macro-card" data-idx="${i}">
                  <div class="match-file">
                    <span>${escapeHtml(m.name)}</span>
                    <span style="color:var(--success);">Play ▶</span>
                  </div>
                </div>`
                )
                .join('')
            : '<div style="color:var(--text-muted);font-size:12px;">No saved macros yet. Record edits or text transforms and replay them anytime!</div>'
        }
      `;
      $('sbRecMacro')?.addEventListener('click', () => {
        toggleMacroRecording();
        renderSidebarContent();
      });
      content.querySelectorAll('.macro-card').forEach((card) => {
        card.addEventListener('click', () => {
          const m = state.savedMacros[Number(card.dataset.idx)];
          playMacro(m.steps, 1);
        });
      });
    }

    refreshIcons();
  }

  function renderTreeNodes(nodes, parentEl) {
    for (const node of nodes) {
      if (node.isDirectory) {
        const folderRow = document.createElement('div');
        folderRow.className = 'tree-item';
        folderRow.innerHTML = `<i data-lucide="chevron-right" width="13" height="13"></i><i data-lucide="folder" width="14" height="14" style="color:var(--warning);"></i><span>${escapeHtml(
          node.name
        )}</span>`;
        const childrenWrap = document.createElement('div');
        childrenWrap.className = 'tree-children';
        childrenWrap.style.display = 'none';

        let expanded = false;
        folderRow.addEventListener('click', async () => {
          expanded = !expanded;
          childrenWrap.style.display = expanded ? 'block' : 'none';
          if (expanded && childrenWrap.childElementCount === 0) {
            const kids = node.children && node.children.length ? node.children : await api.readDirTree(node.path);
            renderTreeNodes(kids, childrenWrap);
            refreshIcons();
          }
        });

        parentEl.appendChild(folderRow);
        parentEl.appendChild(childrenWrap);
      } else {
        const fileRow = document.createElement('div');
        fileRow.className = 'tree-item';
        fileRow.title = node.path;
        fileRow.innerHTML = `<i data-lucide="file-code-2" width="13" height="13" style="color:var(--accent);"></i><span>${escapeHtml(
          node.name
        )}</span>`;
        fileRow.addEventListener('click', () => openFileByPath(node.path));
        fileRow.addEventListener('contextmenu', (e) => {
          e.preventDefault();
          openFileTreeContextMenu(e.clientX, e.clientY, node);
        });
        parentEl.appendChild(fileRow);
      }
    }
  }

  function extractOutline(text) {
    const lines = text.split(/\r?\n/);
    const out = [];
    const patterns = [
      /^(#{1,4})\s+(.+)/, // Markdown headings
      /^\s*(?:async\s+)?function\s+([a-zA-Z0-9_$]+)/, // JS/TS function
      /^\s*(?:export\s+)?class\s+([a-zA-Z0-9_$]+)/, // Class
      /^\s*def\s+([a-zA-Z0-9_]+)/, // Python def
      /^\s*(?:const|let|var)\s+([a-zA-Z0-9_$]+)\s*=\s*(?:async\s*)?\(/, // Arrow fn
    ];
    for (let i = 0; i < lines.length && out.length < 80; i++) {
      const line = lines[i];
      for (const p of patterns) {
        const m = line.match(p);
        if (m) {
          out.push({ line: i + 1, label: m[2] ? `${m[1]} ${m[2]}` : m[1] });
          break;
        }
      }
    }
    return out;
  }

  // ---------------- RIGHT UTILITY DRAWER ----------------
  function toggleDrawer(tabName = null) {
    if (tabName) {
      if (state.drawerOpen && state.drawerTab === tabName) {
        state.drawerOpen = false;
      } else {
        state.drawerOpen = true;
        state.drawerTab = tabName;
      }
    } else {
      state.drawerOpen = !state.drawerOpen;
    }
    document.querySelectorAll('.drawer-tab').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.drawer === state.drawerTab);
    });
    updateLayoutVisibility();
    if (state.drawerOpen) renderDrawerBody();
  }

  async function renderDrawerBody() {
    const body = $('drawerBody');
    const tab = getActiveTab();
    const content = tab ? tab.model.getValue() : '';

    if (state.drawerTab === 'markdown') {
      const html = window.marked ? marked.parse(content) : `<pre>${escapeHtml(content)}</pre>`;
      body.innerHTML = `
        <div style="display:flex;gap:6px;margin-bottom:12px;">
          <button class="secondary-btn" id="btnExportHtml">Export HTML</button>
          <button class="primary-btn" id="btnExportPdf">Export PDF</button>
        </div>
        <div class="md-preview">${html}</div>
      `;
      $('btnExportHtml')?.addEventListener('click', () => exportDocument('html'));
      $('btnExportPdf')?.addEventListener('click', () => exportDocument('pdf'));
    } else if (state.drawerTab === 'json') {
      try {
        const parsed = JSON.parse(content);
        body.innerHTML = `
          <div style="display:flex;gap:6px;margin-bottom:10px;">
            <button class="secondary-btn" id="btnJsonPretty">Pretty</button>
            <button class="secondary-btn" id="btnJsonMin">Minify</button>
            <button class="secondary-btn" id="btnJsonSort">Sort Keys</button>
          </div>
          <div id="jsonTreeContainer"></div>
        `;
        $('jsonTreeContainer').appendChild(buildJsonTreeDom(parsed, 'root'));
        $('btnJsonPretty')?.addEventListener('click', () => applyTransform('Format JSON', TRANSFORM_REGISTRY['Format JSON']));
        $('btnJsonMin')?.addEventListener('click', () => applyTransform('Minify JSON', TRANSFORM_REGISTRY['Minify JSON']));
        $('btnJsonSort')?.addEventListener('click', () => applyTransform('Sort JSON Keys', TRANSFORM_REGISTRY['Sort JSON Keys']));
      } catch (err) {
        body.innerHTML = `<div class="tool-section" style="color:var(--danger);">Invalid JSON: ${escapeHtml(err.message)}</div>`;
      }
    } else if (state.drawerTab === 'regex') {
      const prevPattern = $('regexPatternInput')?.value || '\\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\\.[A-Za-z]{2,}\\b';
      const prevFlags = $('regexFlagsInput')?.value || 'gi';
      body.innerHTML = `
        <div class="tool-section">
          <div class="tool-title">Live Regex Tester (against active document)</div>
          <input class="panel-input" id="regexPatternInput" value="${escapeHtml(prevPattern)}" placeholder="Regex pattern..." />
          <div style="display:flex;gap:6px;margin-top:6px;">
            <input class="panel-input" id="regexFlagsInput" value="${escapeHtml(prevFlags)}" style="width:70px;" placeholder="gi" />
            <button class="secondary-btn" data-preset="email">Email</button>
            <button class="secondary-btn" data-preset="url">URL</button>
            <button class="secondary-btn" data-preset="ip">IPv4</button>
          </div>
        </div>
        <div id="regexMatchesOut" class="tool-section"></div>
      `;

      const runRegexTest = () => {
        const pat = $('regexPatternInput').value;
        const flg = $('regexFlagsInput').value || 'g';
        const outEl = $('regexMatchesOut');
        if (!pat) {
          outEl.innerHTML = 'Enter a regex pattern above.';
          return;
        }
        try {
          const rx = new RegExp(pat, flg.includes('g') ? flg : `${flg}g`);
          const matches = [...content.matchAll(rx)].slice(0, 100);
          outEl.innerHTML = `<div class="tool-title">${matches.length} Match(es)</div>` +
            (matches.length
              ? matches
                  .map(
                    (m, i) =>
                      `<div class="mono-box">#${i + 1} (idx ${m.index}): ${escapeHtml(m[0])}</div>`
                  )
                  .join('')
              : '<div style="color:var(--text-muted);">No matches in current document.</div>');
        } catch (err) {
          outEl.innerHTML = `<span style="color:var(--danger);">${escapeHtml(err.message)}</span>`;
        }
      };

      $('regexPatternInput').addEventListener('input', runRegexTest);
      $('regexFlagsInput').addEventListener('input', runRegexTest);
      body.querySelectorAll('[data-preset]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const presets = {
            email: '[\\w.-]+@[\\w.-]+\\.[A-Za-z]{2,}',
            url: 'https?:\\/\\/[^\\s"\'<>]+',
            ip: '\\b(?:\\d{1,3}\\.){3}\\d{1,3}\\b',
          };
          $('regexPatternInput').value = presets[btn.dataset.preset];
          runRegexTest();
        });
      });
      runRegexTest();
    } else if (state.drawerTab === 'crypto') {
      const sel = primaryEditor?.getSelection();
      const targetText = sel && !sel.isEmpty() ? tab.model.getValueInRange(sel) : content;
      const hashes = await api.computeHashes(targetText);
      body.innerHTML = `
        <div class="tool-section">
          <div class="tool-title">Quick Encode / Decode (Active Text)</div>
          <div style="display:flex;flex-wrap:wrap;gap:6px;">
            <button class="secondary-btn" data-tr="Base64 Encode">Base64 Enc</button>
            <button class="secondary-btn" data-tr="Base64 Decode">Base64 Dec</button>
            <button class="secondary-btn" data-tr="URL Encode">URL Enc</button>
            <button class="secondary-btn" data-tr="URL Decode">URL Dec</button>
            <button class="secondary-btn" data-tr="Decode JWT Token">JWT Decode</button>
          </div>
        </div>
        <div class="tool-section">
          <div class="tool-title">Cryptographic Hashes (${hashes.byteLength} bytes)</div>
          <div style="font-size:11px;color:var(--text-muted);margin-top:4px;">MD5</div>
          <div class="mono-box">${hashes.md5}</div>
          <div style="font-size:11px;color:var(--text-muted);margin-top:6px;">SHA-1</div>
          <div class="mono-box">${hashes.sha1}</div>
          <div style="font-size:11px;color:var(--text-muted);margin-top:6px;">SHA-256</div>
          <div class="mono-box">${hashes.sha256}</div>
          <div style="font-size:11px;color:var(--text-muted);margin-top:6px;">SHA-512</div>
          <div class="mono-box">${hashes.sha512}</div>
        </div>
      `;
      body.querySelectorAll('[data-tr]').forEach((b) => {
        b.addEventListener('click', () => applyTransform(b.dataset.tr, TRANSFORM_REGISTRY[b.dataset.tr]));
      });
    } else if (state.drawerTab === 'stats') {
      const stats = T.computeDocumentStats(content);
      body.innerHTML = `
        <div class="stat-grid">
          <div class="stat-card"><div class="stat-value">${stats.lines}</div><div class="stat-label">Lines</div></div>
          <div class="stat-card"><div class="stat-value">${stats.words}</div><div class="stat-label">Words</div></div>
          <div class="stat-card"><div class="stat-value">${stats.chars}</div><div class="stat-label">Characters</div></div>
          <div class="stat-card"><div class="stat-value">${stats.bytes}</div><div class="stat-label">UTF-8 Bytes</div></div>
          <div class="stat-card"><div class="stat-value">${stats.paragraphs}</div><div class="stat-label">Paragraphs</div></div>
          <div class="stat-card"><div class="stat-value">${stats.readingTimeSec}s</div><div class="stat-label">Est. Read Time</div></div>
        </div>
        <div class="tool-section">
          <div class="tool-title">Top Frequent Words</div>
          ${
            stats.topWords.length
              ? stats.topWords
                  .map(
                    (w) =>
                      `<div style="display:flex;justify-content:space-between;padding:3px 0;border-bottom:1px solid var(--border-subtle);">
                        <span>${escapeHtml(w.word)}</span><span style="color:var(--accent);font-weight:600;">${w.count}</span>
                      </div>`
                  )
                  .join('')
              : '<div style="color:var(--text-muted);">Type more words to analyze frequency.</div>'
          }
        </div>
      `;
    }
  }

  function buildJsonTreeDom(val, keyName) {
    const wrap = document.createElement('div');
    wrap.className = 'json-node';
    if (val !== null && typeof val === 'object') {
      const isArr = Array.isArray(val);
      const keys = Object.keys(val);
      const header = document.createElement('div');
      header.style.cursor = 'pointer';
      header.innerHTML = `<span class="json-key">${escapeHtml(keyName)}</span>: <span style="color:var(--text-muted);">${
        isArr ? `Array(${keys.length})` : `Object{${keys.length}}`
      }</span>`;
      const children = document.createElement('div');
      keys.slice(0, 200).forEach((k) => children.appendChild(buildJsonTreeDom(val[k], k)));
      header.addEventListener('click', () => {
        children.style.display = children.style.display === 'none' ? 'block' : 'none';
      });
      wrap.appendChild(header);
      wrap.appendChild(children);
    } else {
      const cls =
        typeof val === 'string'
          ? 'json-str'
          : typeof val === 'number'
          ? 'json-num'
          : 'json-bool';
      wrap.innerHTML = `<span class="json-key">${escapeHtml(keyName)}</span>: <span class="${cls}">${escapeHtml(
        JSON.stringify(val)
      )}</span>`;
    }
    return wrap;
  }

  // ---------------- EXPORT ----------------
  async function exportDocument(kind) {
    const tab = getActiveTab();
    if (!tab) return;
    const raw = tab.model.getValue();
    const isMd = tab.language === 'markdown';
    const bodyHtml = isMd && window.marked ? marked.parse(raw) : `<pre>${escapeHtml(raw)}</pre>`;
    const fullHtml = `<!DOCTYPE html>
<html><head><meta charset="utf-8"><title>${escapeHtml(tab.title)}</title>
<style>
  body { font-family: 'Segoe UI', system-ui, sans-serif; max-width: 860px; margin: 40px auto; padding: 0 20px; line-height: 1.65; color: #0f172a; }
  pre { background: #f1f5f9; padding: 14px; border-radius: 8px; overflow-x: auto; font-family: Consolas, monospace; font-size: 13px; }
  code { background: #f1f5f9; padding: 2px 5px; border-radius: 4px; font-family: Consolas, monospace; }
  table { border-collapse: collapse; width: 100%; } th, td { border: 1px solid #cbd5e1; padding: 6px 10px; }
</style></head><body>${bodyHtml}</body></html>`;

    const baseName = tab.title.replace(/\.[^.]+$/, '');
    if (kind === 'html') {
      const out = await api.exportHtml(baseName, fullHtml);
      if (out) showToast(`Exported HTML to ${out}`, 'success');
    } else {
      const out = await api.exportPdf(baseName, fullHtml);
      if (out) showToast(`Exported PDF to ${out}`, 'success');
    }
  }

  // ---------------- INTEGRATED TERMINAL & RUNNER ----------------
  function appendTerm(text, cls = '') {
    const out = $('terminalOutput');
    const span = document.createElement('span');
    if (cls) span.className = cls;
    span.textContent = text;
    out.appendChild(span);
    out.scrollTop = out.scrollHeight;
  }

  async function runActiveScript() {
    const tab = getActiveTab();
    if (!tab) return;
    if (!tab.filePath || tab.dirty) {
      await saveActiveTab(false);
    }
    if (!tab.filePath) return;

    state.terminalOpen = true;
    updateLayoutVisibility();
    appendTerm(`\n$ Running ${tab.filePath}\n`, 'term-info');
    await api.runActiveFile(tab.filePath, state.workspacePath);
  }

  // ---------------- STATUS BAR ----------------
  function updateStatusBar() {
    const tab = getActiveTab();
    if (!tab || !primaryEditor) return;
    const pos = primaryEditor.getPosition() || { lineNumber: 1, column: 1 };
    const sel = primaryEditor.getSelection();
    const content = tab.model.getValue();
    const stats = T.computeDocumentStats(content);

    $('statusCursor').textContent = `Ln ${pos.lineNumber}, Col ${pos.column}`;
    if (sel && !sel.isEmpty()) {
      const selText = tab.model.getValueInRange(sel);
      const selLines = selText.split(/\r?\n/).length;
      $('statusSelection').style.display = 'inline-flex';
      $('statusSelection').textContent = `Sel ${selText.length} chars (${selLines} ln)`;
    } else {
      $('statusSelection').style.display = 'none';
    }

    $('statusCounts').textContent = `${stats.lines} lines · ${stats.words} words · ${stats.chars} chars`;
    $('statusReadOnly').textContent = tab.readOnly ? 'Read-Only' : 'Editable';
    $('statusIndent').textContent = `${state.insertSpaces ? 'Spaces' : 'Tabs'}: ${state.tabSize}`;
    $('statusEol').textContent = tab.eol;
    $('statusEncoding').textContent = tab.encoding.toUpperCase();
    const langObj = AetherLanguages.find((l) => l.id === tab.language);
    $('statusLanguage').textContent = langObj ? langObj.label : tab.language;
    $('statusZoom').textContent = `${Math.round((state.fontSize / 14) * 100)}%`;
  }

  // ---------------- MENUS & COMMAND PALETTE ----------------
  const MENUS = {
    file: [
      { label: 'New Tab', kbd: 'Ctrl+N', action: () => createTab() },
      { label: 'Open File(s)...', kbd: 'Ctrl+O', action: openFiles },
      { label: 'Open Folder...', kbd: 'Ctrl+Shift+O', action: openFolder },
      { sep: true },
      { label: 'Save', kbd: 'Ctrl+S', action: () => saveActiveTab(false) },
      { label: 'Save As...', kbd: 'Ctrl+Shift+S', action: () => saveActiveTab(true) },
      { label: 'Close Tab', kbd: 'Ctrl+W', action: () => getActiveTab() && closeTab(getActiveTab().id) },
      { sep: true },
      { label: 'Export to HTML...', action: () => exportDocument('html') },
      { label: 'Export to PDF...', action: () => exportDocument('pdf') },
    ],
    edit: [
      { label: 'Undo', kbd: 'Ctrl+Z', action: () => primaryEditor.trigger('menu', 'undo', null) },
      { label: 'Redo', kbd: 'Ctrl+Y', action: () => primaryEditor.trigger('menu', 'redo', null) },
      { sep: true },
      { label: 'Find', kbd: 'Ctrl+F', action: () => primaryEditor.getAction('actions.find').run() },
      { label: 'Find & Replace (Regex)', kbd: 'Ctrl+H', action: () => primaryEditor.getAction('editor.action.startFindReplaceAction').run() },
      { label: 'Add Cursor Above', kbd: 'Ctrl+Alt+Up', action: () => primaryEditor.getAction('editor.action.insertCursorAbove').run() },
      { label: 'Add Cursor Below', kbd: 'Ctrl+Alt+Down', action: () => primaryEditor.getAction('editor.action.insertCursorBelow').run() },
      { label: 'Select Next Occurrence', kbd: 'Ctrl+D', action: () => primaryEditor.getAction('editor.action.addSelectionToNextFindMatch').run() },
      { sep: true },
      { label: 'Toggle Line Bookmark', kbd: 'Ctrl+F2', action: () => toggleBookmark() },
      { label: 'Next Bookmark', kbd: 'F2', action: () => jumpBookmark(1) },
      { label: 'Toggle Read-Only Lock', action: () => toggleReadOnly() },
    ],
    view: [
      { label: 'Command Palette', kbd: 'Ctrl+K', action: () => openPalette('commands') },
      { label: 'Toggle Sidebar', kbd: 'Ctrl+B', action: () => { state.sidebarOpen = !state.sidebarOpen; updateLayoutVisibility(); } },
      { label: 'Toggle Power Drawer', kbd: 'Ctrl+Shift+U', action: () => toggleDrawer() },
      { label: 'Toggle Terminal', kbd: 'Ctrl+`', action: () => { state.terminalOpen = !state.terminalOpen; updateLayoutVisibility(); } },
      { sep: true },
      { label: 'Split View (Dual Pane)', kbd: 'Ctrl+\\', action: () => toggleSplitMode() },
      { label: 'Side-by-Side Diff Compare', action: () => toggleDiffMode() },
      { label: 'Toggle Word Wrap', kbd: 'Alt+Z', action: toggleWordWrap },
      { label: 'Toggle Minimap', action: toggleMinimap },
      { label: 'Toggle Whitespace Symbols', action: toggleWhitespace },
      { label: 'Zen / Focus Mode', kbd: 'F11', action: toggleZenMode },
      { sep: true },
      { label: 'Zoom In', kbd: 'Ctrl+=', action: () => changeZoom(1) },
      { label: 'Zoom Out', kbd: 'Ctrl+-', action: () => changeZoom(-1) },
      { label: 'Reset Zoom', action: () => changeZoom(0) },
    ],
    transform: Object.keys(TRANSFORM_REGISTRY).map((name) => ({
      label: name,
      action: () => applyTransform(name, TRANSFORM_REGISTRY[name]),
    })),
    tools: [
      { label: 'Markdown Live Preview', action: () => toggleDrawer('markdown') },
      { label: 'JSON Tree Inspector', action: () => toggleDrawer('json') },
      { label: 'Regex Live Tester', action: () => toggleDrawer('regex') },
      { label: 'Encode / Decode / Hash', action: () => toggleDrawer('crypto') },
      { label: 'Document Word & Reading Stats', action: () => toggleDrawer('stats') },
      { sep: true },
      { label: 'Select Syntax Language...', action: () => openPalette('languages') },
      { label: 'Toggle DevTools', action: () => api.windowControl('devtools') },
    ],
    macro: [
      { label: 'Start / Stop Macro Recording', kbd: 'Ctrl+Shift+R', action: toggleMacroRecording },
      { label: 'Play Last Macro (1x)', kbd: 'Ctrl+Shift+P', action: () => playMacro(null, 1) },
      {
        label: 'Play Last Macro (5x)',
        action: () => playMacro(null, 5),
      },
      {
        label: 'Play Last Macro (N times...)',
        action: () => {
          const n = Number(prompt('How many times to replay macro?', '10'));
          if (n > 0) playMacro(null, Math.min(n, 500));
        },
      },
    ],
    run: [
      { label: 'Run Active File (Node/Python/PS1)', kbd: 'Ctrl+F5', action: runActiveScript },
      { label: 'Open Integrated Terminal', kbd: 'Ctrl+`', action: () => { state.terminalOpen = true; updateLayoutVisibility(); $('terminalInput').focus(); } },
      { label: 'Kill Running Process', action: () => api.killProcess() },
    ],
    themes: AetherThemes.LIST.map((t) => ({
      label: t.name,
      action: () => applyTheme(t.id),
    })),
  };

  function openMenuDropdown(menuKey, anchorEl) {
    const dropdown = $('menuDropdown');
    const items = MENUS[menuKey];
    if (!items) return;

    dropdown.innerHTML = '';
    dropdown.style.maxHeight = '72vh';
    dropdown.style.overflowY = 'auto';

    items.forEach((item) => {
      if (item.sep) {
        const sep = document.createElement('div');
        sep.className = 'menu-sep';
        dropdown.appendChild(sep);
        return;
      }
      const btn = document.createElement('button');
      btn.className = 'menu-item';
      btn.innerHTML = `<span>${escapeHtml(item.label)}</span>${
        item.kbd ? `<span class="kbd">${escapeHtml(item.kbd)}</span>` : ''
      }`;
      btn.addEventListener('click', () => {
        closeAllMenus();
        item.action();
      });
      dropdown.appendChild(btn);
    });

    const rect = anchorEl.getBoundingClientRect();
    dropdown.style.left = `${rect.left}px`;
    dropdown.style.top = `${rect.bottom + 4}px`;
    dropdown.classList.add('open');
  }

  function closeAllMenus() {
    $('menuDropdown').classList.remove('open');
    $('contextMenu').classList.remove('open');
  }

  function openTabContextMenu(x, y, tab) {
    const cm = $('contextMenu');
    const items = [
      { label: tab.pinned ? 'Unpin Tab' : 'Pin Tab', action: () => { tab.pinned = !tab.pinned; renderTabs(); scheduleSessionSave(); } },
      { label: 'Open in Split Right', action: () => { state.splitMode = false; toggleSplitMode(true); secondaryEditor.setModel(tab.model); state.secondaryTabId = tab.id; } },
      { label: 'Compare with Active Tab', action: () => toggleDiffMode(true, tab.id, state.activeTabId) },
      { label: 'Duplicate Tab', action: () => createTab({ title: `${tab.title} (Copy)`, content: tab.model.getValue(), language: tab.language }) },
      { label: tab.filePath ? 'Copy File Path' : 'Copy Title', action: () => navigator.clipboard.writeText(tab.filePath || tab.title) },
      { label: 'Close Tab', action: () => closeTab(tab.id) },
      { label: 'Close Other Tabs', action: () => { state.tabs.filter((t) => t.id !== tab.id && !t.pinned).forEach((t) => closeTab(t.id)); } },
    ];
    renderContextMenu(x, y, items);
  }

  function openFileTreeContextMenu(x, y, node) {
    const cm = $('contextMenu');
    const items = [
      { label: 'Open File', action: () => openFileByPath(node.path) },
      { label: 'Compare with Active Tab', action: async () => { await openFileByPath(node.path); toggleDiffMode(true); } },
      { label: 'Rename...', action: async () => { const n = prompt('New name:', node.name); if (n) { await api.renameEntry(node.path, n); refreshWorkspaceTree(); } } },
      { label: 'Reveal in Explorer', action: () => api.revealInExplorer(node.path) },
      { label: 'Move to Trash', action: async () => { if (confirm(`Trash ${node.name}?`)) { await api.deleteEntry(node.path); refreshWorkspaceTree(); } } },
    ];
    renderContextMenu(x, y, items);
  }

  function renderContextMenu(x, y, items) {
    const cm = $('contextMenu');
    cm.innerHTML = '';
    items.forEach((it) => {
      const b = document.createElement('button');
      b.className = 'menu-item';
      b.textContent = it.label;
      b.addEventListener('click', () => {
        closeAllMenus();
        it.action();
      });
      cm.appendChild(b);
    });
    cm.style.left = `${Math.min(x, window.innerWidth - 210)}px`;
    cm.style.top = `${Math.min(y, window.innerHeight - 240)}px`;
    cm.classList.add('open');
  }

  // ---------------- COMMAND PALETTE ----------------
  let paletteItems = [];
  let paletteMode = 'commands';

  function openPalette(mode = 'commands') {
    paletteMode = mode;
    const backdrop = $('paletteBackdrop');
    const input = $('paletteInput');
    input.value = '';

    if (mode === 'languages') {
      input.placeholder = 'Select syntax highlighting language...';
      paletteItems = AetherLanguages.map((l) => ({
        cat: 'Language',
        label: l.label,
        kbd: l.id,
        action: () => {
          const tab = getActiveTab();
          if (tab) {
            tab.language = l.id;
            monaco.editor.setModelLanguage(tab.model, l.id);
            updateStatusBar();
            scheduleSessionSave();
          }
        },
      }));
    } else if (mode === 'themes') {
      input.placeholder = 'Select color theme...';
      paletteItems = AetherThemes.LIST.map((t) => ({
        cat: 'Theme',
        label: t.name,
        kbd: t.id === state.theme ? 'Active' : '',
        action: () => applyTheme(t.id),
      }));
    } else {
      input.placeholder = 'Type a command, transform, tab, or theme...';
      paletteItems = [];
      Object.entries(MENUS).forEach(([cat, list]) => {
        list.forEach((it) => {
          if (!it.sep) {
            paletteItems.push({ cat: cat.toUpperCase(), label: it.label, kbd: it.kbd || '', action: it.action });
          }
        });
      });
      state.tabs.forEach((tab) => {
        paletteItems.push({
          cat: 'TAB',
          label: `Switch to: ${tab.title}`,
          kbd: tab.language,
          action: () => setActiveTab(tab.id),
        });
      });
    }

    renderPaletteList('');
    backdrop.classList.add('open');
    input.focus();
  }

  function renderPaletteList(query) {
    const q = query.trim().toLowerCase();
    const filtered = paletteItems.filter(
      (it) => !q || it.label.toLowerCase().includes(q) || it.cat.toLowerCase().includes(q)
    );
    const list = $('paletteList');
    list.innerHTML = filtered
      .slice(0, 50)
      .map(
        (it, idx) => `
        <div class="palette-item${idx === 0 ? ' selected' : ''}" data-idx="${idx}">
          <div><span class="palette-item-cat">${escapeHtml(it.cat)}</span><span>${escapeHtml(it.label)}</span></div>
          ${it.kbd ? `<span class="kbd">${escapeHtml(it.kbd)}</span>` : ''}
        </div>`
      )
      .join('');

    list.querySelectorAll('.palette-item').forEach((el) => {
      el.addEventListener('click', () => {
        const chosen = filtered[Number(el.dataset.idx)];
        $('paletteBackdrop').classList.remove('open');
        if (chosen) chosen.action();
      });
    });

    list._filtered = filtered;
  }

  // ---------------- VIEW TOGGLES ----------------
  function toggleWordWrap() {
    state.wordWrap = !state.wordWrap;
    const mode = state.wordWrap ? 'on' : 'off';
    primaryEditor?.updateOptions({ wordWrap: mode });
    secondaryEditor?.updateOptions({ wordWrap: mode });
    $('qsWrap').classList.toggle('primary', state.wordWrap);
    scheduleSessionSave();
  }

  function toggleWhitespace() {
    state.showWhitespace = !state.showWhitespace;
    const mode = state.showWhitespace ? 'all' : 'selection';
    primaryEditor?.updateOptions({ renderWhitespace: mode });
    secondaryEditor?.updateOptions({ renderWhitespace: mode });
    $('qsWhitespace').classList.toggle('primary', state.showWhitespace);
    scheduleSessionSave();
  }

  function toggleMinimap() {
    state.minimap = !state.minimap;
    primaryEditor?.updateOptions({ minimap: { enabled: state.minimap } });
    secondaryEditor?.updateOptions({ minimap: { enabled: state.minimap } });
    scheduleSessionSave();
  }

  function toggleReadOnly() {
    const tab = getActiveTab();
    if (!tab) return;
    tab.readOnly = !tab.readOnly;
    primaryEditor?.updateOptions({ readOnly: tab.readOnly });
    renderTabs();
    updateStatusBar();
    scheduleSessionSave();
  }

  function toggleZenMode() {
    state.zenMode = !state.zenMode;
    document.body.classList.toggle('zen-mode', state.zenMode);
    setTimeout(() => primaryEditor?.layout(), 40);
  }

  function changeZoom(delta) {
    state.fontSize = delta === 0 ? 14 : Math.min(30, Math.max(10, state.fontSize + delta));
    primaryEditor?.updateOptions({ fontSize: state.fontSize });
    secondaryEditor?.updateOptions({ fontSize: state.fontSize });
    updateStatusBar();
    scheduleSessionSave();
  }

  // ---------------- RESIZERS ----------------
  function setupResizer(resizerEl, targetEl, axis, invert = false) {
    let dragging = false;
    resizerEl.addEventListener('mousedown', (e) => {
      e.preventDefault();
      dragging = true;
      resizerEl.classList.add('dragging');
    });
    window.addEventListener('mousemove', (e) => {
      if (!dragging) return;
      if (axis === 'x') {
        const rect = targetEl.getBoundingClientRect();
        const newWidth = invert ? rect.right - e.clientX : e.clientX - rect.left;
        if (newWidth >= 180 && newWidth <= 620) {
          targetEl.style.width = `${newWidth}px`;
          primaryEditor?.layout();
        }
      } else {
        const rect = targetEl.getBoundingClientRect();
        const newHeight = rect.bottom - e.clientY;
        if (newHeight >= 110 && newHeight <= window.innerHeight * 0.65) {
          targetEl.style.height = `${newHeight}px`;
          primaryEditor?.layout();
        }
      }
    });
    window.addEventListener('mouseup', () => {
      if (dragging) {
        dragging = false;
        resizerEl.classList.remove('dragging');
      }
    });
  }

  // ---------------- WIRE EVENTS ----------------
  function bindEvents() {
    // Window controls
    $('winMin').addEventListener('click', () => api.windowControl('minimize'));
    $('winMax').addEventListener('click', () => api.windowControl('maximize'));
    $('winClose').addEventListener('click', () => api.windowControl('close'));
    $('btnTogglePin').addEventListener('click', async () => {
      const st = await api.windowControl('toggle-pin');
      $('btnTogglePin').classList.toggle('active', st.isAlwaysOnTop);
    });

    // Titlebar / Strip buttons
    $('btnCommandPalette').addEventListener('click', () => openPalette('commands'));
    $('btnToggleSidebar').addEventListener('click', () => { state.sidebarOpen = !state.sidebarOpen; updateLayoutVisibility(); });
    $('btnToggleDrawer').addEventListener('click', () => toggleDrawer());
    $('btnToggleTerminal').addEventListener('click', () => { state.terminalOpen = !state.terminalOpen; updateLayoutVisibility(); });
    $('btnToggleSplit').addEventListener('click', () => toggleSplitMode());
    $('btnToggleDiff').addEventListener('click', () => toggleDiffMode());
    $('btnToggleMacroRec').addEventListener('click', toggleMacroRecording);
    $('btnZenMode').addEventListener('click', toggleZenMode);
    $('btnExitZen').addEventListener('click', toggleZenMode);
    $('btnAddTab').addEventListener('click', () => createTab());

    // Quick strip
    $('qsNew').addEventListener('click', () => createTab());
    $('qsOpen').addEventListener('click', openFiles);
    $('qsSave').addEventListener('click', () => saveActiveTab(false));
    $('qsFind').addEventListener('click', () => primaryEditor.getAction('editor.action.startFindReplaceAction').run());
    $('qsWrap').addEventListener('click', toggleWordWrap);
    $('qsWhitespace').addEventListener('click', toggleWhitespace);
    $('qsBookmark').addEventListener('click', () => toggleBookmark());
    $('qsFormatJson').addEventListener('click', () => applyTransform('Format JSON', TRANSFORM_REGISTRY['Format JSON']));
    $('qsSortLines').addEventListener('click', () => applyTransform('Sort Lines (A-Z)', TRANSFORM_REGISTRY['Sort Lines (A-Z)']));
    $('qsDedupe').addEventListener('click', () => applyTransform('Remove Duplicate Lines', TRANSFORM_REGISTRY['Remove Duplicate Lines']));
    $('qsPlayMacro').addEventListener('click', () => playMacro(null, 1));
    $('qsRunFile').addEventListener('click', runActiveScript);

    // Menus
    document.querySelectorAll('.menu-trigger').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        openMenuDropdown(btn.dataset.menu, btn);
      });
    });
    window.addEventListener('click', closeAllMenus);

    // Activity Bar
    document.querySelectorAll('.activity-btn[data-side]').forEach((btn) => {
      btn.addEventListener('click', () => switchSidebar(btn.dataset.side));
    });
    $('btnQuickThemes').addEventListener('click', () => openPalette('themes'));

    // Drawer tabs
    document.querySelectorAll('.drawer-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.drawerTab = btn.dataset.drawer;
        document.querySelectorAll('.drawer-tab').forEach((b) => b.classList.toggle('active', b === btn));
        renderDrawerBody();
      });
    });

    // Diff toolbar
    $('diffLeftSelect').addEventListener('change', updateDiffModels);
    $('diffRightSelect').addEventListener('change', updateDiffModels);
    $('btnCloseDiff').addEventListener('click', () => toggleDiffMode(false));

    // Terminal
    $('btnCloseTerm').addEventListener('click', () => { state.terminalOpen = false; updateLayoutVisibility(); });
    $('btnClearTerm').addEventListener('click', () => { $('terminalOutput').innerHTML = ''; });
    $('btnKillTerm').addEventListener('click', () => api.killProcess());
    $('terminalForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const cmd = $('terminalInput').value.trim();
      if (!cmd) return;
      $('terminalInput').value = '';
      appendTerm(`\n> ${cmd}\n`, 'term-info');
      await api.runCommand(cmd, state.workspacePath);
    });
    api.onTerminalOutput((data) => appendTerm(data.text, data.type === 'stderr' ? 'term-stderr' : ''));
    api.onTerminalExit((code) => appendTerm(`\n[Process exited with code ${code}]\n`, 'term-info'));

    // Status Bar Actions
    $('statusLanguage').addEventListener('click', () => openPalette('languages'));
    $('statusReadOnly').addEventListener('click', toggleReadOnly);
    $('statusZoom').addEventListener('click', () => changeZoom(0));
    $('statusEol').addEventListener('click', () => {
      const tab = getActiveTab();
      if (!tab) return;
      tab.eol = tab.eol === 'LF' ? 'CRLF' : 'LF';
      tab.model.setEOL(
        tab.eol === 'CRLF' ? monaco.editor.EndOfLineSequence.CRLF : monaco.editor.EndOfLineSequence.LF
      );
      tab.dirty = true;
      renderTabs();
      updateStatusBar();
    });

    // Command Palette Modal
    $('paletteBackdrop').addEventListener('click', (e) => {
      if (e.target === $('paletteBackdrop')) $('paletteBackdrop').classList.remove('open');
    });
    $('paletteInput').addEventListener('input', (e) => renderPaletteList(e.target.value));
    $('paletteInput').addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        $('paletteBackdrop').classList.remove('open');
      } else if (e.key === 'Enter') {
        const first = $('paletteList')._filtered?.[0];
        $('paletteBackdrop').classList.remove('open');
        if (first) first.action();
      }
    });

    // External File Change Watcher
    api.onExternalFileChange(({ filePath, event }) => {
      const tab = state.tabs.find((t) => t.filePath === filePath);
      if (!tab) return;
      if (event === 'change') {
        state.pendingExternalChange = tab;
        $('externalBannerText').textContent = `"${tab.title}" changed externally on disk.`;
        $('externalBanner').classList.remove('hidden');
      } else {
        showToast(`File deleted from disk: ${tab.title}`, 'warning');
      }
    });

    $('btnReloadDisk').addEventListener('click', async () => {
      const tab = state.pendingExternalChange;
      $('externalBanner').classList.add('hidden');
      if (!tab || !tab.filePath) return;
      const fresh = await api.readFile(tab.filePath, tab.encoding);
      tab.model.setValue(fresh.content);
      tab.dirty = false;
      renderTabs();
      showToast(`Reloaded ${tab.title} from disk`, 'success');
    });

    $('btnDismissExternal').addEventListener('click', () => {
      $('externalBanner').classList.add('hidden');
      state.pendingExternalChange = null;
    });

    api.onOpenExternalFile((fp) => openFileByPath(fp));

    // Drag & Drop files into window
    window.addEventListener('dragover', (e) => e.preventDefault());
    window.addEventListener('drop', (e) => {
      e.preventDefault();
      for (const file of e.dataTransfer.files) {
        if (file.path) openFileByPath(file.path);
      }
    });

    // Global Keyboard Shortcuts
    window.addEventListener('keydown', (e) => {
      const ctrl = e.ctrlKey || e.metaKey;
      if (ctrl && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        openPalette('commands');
      } else if (ctrl && e.key.toLowerCase() === 'n') {
        e.preventDefault();
        createTab();
      } else if (ctrl && e.key.toLowerCase() === 'o' && !e.shiftKey) {
        e.preventDefault();
        openFiles();
      } else if (ctrl && e.shiftKey && e.key.toLowerCase() === 'o') {
        e.preventDefault();
        openFolder();
      } else if (ctrl && e.key.toLowerCase() === 's' && !e.shiftKey) {
        e.preventDefault();
        saveActiveTab(false);
      } else if (ctrl && e.shiftKey && e.key.toLowerCase() === 's') {
        e.preventDefault();
        saveActiveTab(true);
      } else if (ctrl && e.key.toLowerCase() === 'w') {
        e.preventDefault();
        if (getActiveTab()) closeTab(getActiveTab().id);
      } else if (ctrl && e.key.toLowerCase() === 'b') {
        e.preventDefault();
        state.sidebarOpen = !state.sidebarOpen;
        updateLayoutVisibility();
      } else if (ctrl && e.shiftKey && e.key.toLowerCase() === 'u') {
        e.preventDefault();
        toggleDrawer();
      } else if (ctrl && e.key === '`') {
        e.preventDefault();
        state.terminalOpen = !state.terminalOpen;
        updateLayoutVisibility();
      } else if (ctrl && e.key === '\\') {
        e.preventDefault();
        toggleSplitMode();
      } else if (ctrl && e.key === 'F2') {
        e.preventDefault();
        toggleBookmark();
      } else if (e.key === 'F2' && !ctrl) {
        e.preventDefault();
        jumpBookmark(e.shiftKey ? -1 : 1);
      } else if (ctrl && e.shiftKey && e.key.toLowerCase() === 'r') {
        e.preventDefault();
        toggleMacroRecording();
      } else if (ctrl && e.shiftKey && e.key.toLowerCase() === 'p') {
        e.preventDefault();
        playMacro(null, 1);
      } else if (ctrl && e.key === 'F5') {
        e.preventDefault();
        runActiveScript();
      } else if (e.key === 'F11') {
        e.preventDefault();
        toggleZenMode();
      } else if (e.altKey && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        toggleWordWrap();
      } else if (ctrl && (e.key === '=' || e.key === '+')) {
        e.preventDefault();
        changeZoom(1);
      } else if (ctrl && e.key === '-') {
        e.preventDefault();
        changeZoom(-1);
      }
    });

    setupResizer($('resizerLeft'), $('sidebar'), 'x', false);
    setupResizer($('resizerRight'), $('rightDrawer'), 'x', true);
    setupResizer($('resizerBottom'), $('bottomPanel'), 'y', false);
  }

  // ---------------- BOOTSTRAP ----------------
  async function bootstrap() {
    refreshIcons();
    const session = await api.loadSession();

    if (session) {
      if (session.theme) state.theme = session.theme;
      if (session.fontSize) state.fontSize = session.fontSize;
      if (typeof session.wordWrap === 'boolean') state.wordWrap = session.wordWrap;
      if (typeof session.minimap === 'boolean') state.minimap = session.minimap;
      if (typeof session.showWhitespace === 'boolean') state.showWhitespace = session.showWhitespace;
      if (Array.isArray(session.recentFiles)) state.recentFiles = session.recentFiles;
      if (Array.isArray(session.savedMacros)) state.savedMacros = session.savedMacros;
      if (session.workspacePath) {
        state.workspacePath = session.workspacePath;
        try {
          state.workspaceTree = await api.readDirTree(session.workspacePath);
          $('termCwdLabel').textContent = session.workspacePath;
        } catch {
          state.workspacePath = null;
        }
      }
    }

    document.documentElement.setAttribute('data-theme', state.theme);
    await initMonaco();
    bindEvents();

    if (session?.tabs && session.tabs.length > 0) {
      for (const savedTab of session.tabs) {
        let content = savedTab.content ?? '';
        if (savedTab.filePath && !savedTab.dirty) {
          try {
            const disk = await api.readFile(savedTab.filePath, savedTab.encoding || 'utf8');
            content = disk.content;
          } catch {
            // Fall back to empty or skip if missing
          }
        }
        createTab({
          title: savedTab.title,
          filePath: savedTab.filePath,
          content,
          language: savedTab.language,
          encoding: savedTab.encoding,
          eol: savedTab.eol,
          pinned: savedTab.pinned,
          readOnly: savedTab.readOnly,
          bookmarks: savedTab.bookmarks || [],
          dirty: Boolean(savedTab.dirty),
          activate: false,
        });
      }
      const targetIdx = Math.max(0, Math.min(session.activeTabIndex ?? 0, state.tabs.length - 1));
      setActiveTab(state.tabs[targetIdx].id);
    } else {
      createTab({
        title: 'Welcome.md',
        language: 'markdown',
        content: `# Welcome to AetherPad Pro ✨

A **next-generation Node.js & Electron** desktop code and text editor built to go far beyond Notepad++.

## Quick Highlights
- **6 Premium Themes**: Obsidian Glass, Midnight Aurora, Tokyo Night, Dracula Pro, Nordic Frost, Paper Daylight (*Themes menu* or *Palette icon*).
- **Multi-Tab + Split View + Side-by-Side Diff Compare** (\`Ctrl+\\\` or Diff icon).
- **Advanced Text Transforms**: Case converters, Line Sorters, Dedupe, JSON/XML Formatter, CSV → Markdown Table, Base64/URL/JWT Decoder.
- **Power Tools Drawer** (\`Ctrl+Shift+U\`): Live Markdown Preview + PDF/HTML Export, Interactive JSON Tree, Live Regex Tester, MD5/SHA-256/SHA-512 Hasher, Document Statistics.
- **Macro Recorder** (\`Ctrl+Shift+R\`), **Line Bookmarks** (\`Ctrl+F2\` / \`F2\`), **Clipboard Ring**, and **Integrated Script Runner** (\`Ctrl+F5\`).
- **Command Palette**: Press \`Ctrl+K\` anytime!
`,
      });
    }

    updateLayoutVisibility();
    renderSidebarContent();
  }

  bootstrap();
})();
