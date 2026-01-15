(function () {
  const els = {
    text: document.getElementById('text'),
    btnExplain: document.getElementById('btnExplain'),
    btnCopy: document.getElementById('btnCopy'),
    btnOpenOptions: document.getElementById('btnOpenOptions'),
    btnToggleInput: document.getElementById('btnToggleInput'),
    tabExplain: document.getElementById('tabExplain'),
    tabSaved: document.getElementById('tabSaved'),
    status: document.getElementById('status'),
    result: document.getElementById('result'),
    translateSection: document.getElementById('translateSection'),
    translationText: document.getElementById('translationText'),
    vocabSection: document.getElementById('vocabSection'),
    vocabInline: document.getElementById('vocabInline'),
    grammarSection: document.getElementById('grammarSection'),
    grammarInline: document.getElementById('grammarInline'),
    diveSection: document.getElementById('diveSection'),
    diveInline: document.getElementById('diveInline'),
    inputCard: document.getElementById('inputCard'),
    paneExplain: document.getElementById('paneExplain'),
    paneSaved: document.getElementById('paneSaved'),
    progress: document.getElementById('progress'),
    saveSection: document.getElementById('saveSection'),
    saveList: document.getElementById('saveList'),
    savedReview: document.getElementById('savedReview'),
    savedEmpty: document.getElementById('savedEmpty')
  };

  let inputVisible = false;
  let activeTab = 'explain';
  let currentPageUrl = '';
  const SAVED_KEY = 'savedVocab';
  const isMockMode = new URLSearchParams(location.search).get('mock') === '1';
  const hasChromeStorage = typeof chrome !== 'undefined' && chrome.storage && chrome.storage.sync && chrome.storage.local;

  const MOCK_DATA = {
    translation: '我决定把所有额外的时间和我的 ChatGPT Pro 订阅用起来。',
    explanation: '说话人计划利用付费订阅和时间来做更多事情。',
    key_points: ['表达决心与计划', '涉及订阅的价值利用'],
    grammar: ['decided to + verb (表达决定)', 'put ... to good use (善用资源)'],
    vocab: [
      { word: 'subscription', phonetic: '/səbˈskrɪpʃən/', pos: 'noun', meaning: '订阅；订阅服务', example: 'I pay for a ChatGPT Pro subscription.' },
      { word: 'put to good use', phonetic: '', pos: 'phrase', meaning: '好好利用', example: 'I put all this extra time to good use.' },
      { word: 'generator', phonetic: '/ˈdʒɛnəˌreɪtər/', pos: 'noun', meaning: '生成器；产生某物的东西', example: 'A QR-code generator created the code.' }
    ],
    background_intro: ['QR code 是一种二维条码，可被手机等设备扫描。'],
    further_dive: ['常见搭配：put something to good use 表示善加利用。']
  };
  let mockSaved = [
    { word: 'subscription', phonetic: '/səbˈskrɪpʃən/', pos: 'noun', meaning: '订阅；订阅服务', addedAt: new Date().toISOString(), score: 2 },
    { word: 'generator', phonetic: '/ˈdʒɛnəˌreɪtər/', pos: 'noun', meaning: '生成器；产生某物的东西', addedAt: new Date().toISOString(), score: 1 }
  ];

  function setStatus(s) {
    els.status.textContent = s || '';
  }

  function setLoading(isLoading) {
    if (isLoading) {
      els.progress.classList.remove('hidden');
      els.btnExplain.disabled = true;
      setStatus('Analyzing…');
      hideSections();
    } else {
      els.progress.classList.add('hidden');
      els.btnExplain.disabled = false;
      setStatus('');
    }
  }

  function setError(message) {
    els.result.innerHTML = `<div class="error">${escapeHtml(message)}</div>`;
    hideSaveSection();
  }

  function escapeHtml(s) {
    return String(s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  function renderTranslation(text) {
    const t = String(text || '').trim() || '(empty)';
    els.translationText.innerHTML = MarkdownLite.render(t);
    setSectionVisible(els.translateSection, Boolean(text));
  }

  function setSectionVisible(sectionEl, visible) {
    if (!sectionEl) return;
    sectionEl.classList.toggle('hidden', !visible);
  }

  function hideSections() {
    setSectionVisible(els.translateSection, false);
    setSectionVisible(els.vocabSection, false);
    setSectionVisible(els.grammarSection, false);
    setSectionVisible(els.diveSection, false);
  }

  function formatDate(dateStr) {
    const d = dateStr ? new Date(dateStr) : null;
    if (!d || Number.isNaN(d.getTime())) return '—';
    return d.toLocaleDateString();
  }

  function starString(score) {
    const s = Math.max(0, Math.min(5, Number(score) || 0));
    return '★★★★★'.slice(0, s) + '☆☆☆☆☆'.slice(s);
  }

  function hideSaveSection() {
    if (!els.saveSection || !els.saveList) return;
    els.saveSection.classList.add('collapsed');
    els.saveList.innerHTML = '';
  }

  async function loadSavedVocab() {
    if (hasChromeStorage) {
      const syncStored = await chrome.storage.sync.get([SAVED_KEY]);
      if (Array.isArray(syncStored[SAVED_KEY])) return syncStored[SAVED_KEY];
      const localStored = await chrome.storage.local.get([SAVED_KEY]);
      return Array.isArray(localStored[SAVED_KEY]) ? localStored[SAVED_KEY] : [];
    }
    return mockSaved;
  }

  async function upsertSavedVocab(item) {
    const list = await loadSavedVocab();
    const now = new Date().toISOString();
    const idx = list.findIndex((x) => (x.word || '').toLowerCase() === (item.word || '').toLowerCase());
    if (idx >= 0) {
      const existing = list[idx];
      list[idx] = {
        ...existing,
        ...item,
        addedAt: existing.addedAt || now,
        score: typeof existing.score === 'number' ? existing.score : 0
      };
    } else {
      list.push({
        ...item,
        addedAt: now,
        score: 0
      });
    }
    if (hasChromeStorage) {
      await chrome.storage.sync.set({ [SAVED_KEY]: list });
      await chrome.storage.local.set({ [SAVED_KEY]: list });
    } else {
      mockSaved = list;
    }
  }

  async function updateScore(word, score) {
    const list = await loadSavedVocab();
    const idx = list.findIndex((x) => (x.word || '').toLowerCase() === word.toLowerCase());
    if (idx === -1) return;
    list[idx].score = score;
    if (hasChromeStorage) {
      await chrome.storage.sync.set({ [SAVED_KEY]: list });
      await chrome.storage.local.set({ [SAVED_KEY]: list });
    } else {
      mockSaved = list;
    }
  }

  async function removeSavedVocab(word) {
    const list = await loadSavedVocab();
    const filtered = list.filter((x) => (x.word || '').toLowerCase() !== word.toLowerCase());
    if (hasChromeStorage) {
      await chrome.storage.sync.set({ [SAVED_KEY]: filtered });
      await chrome.storage.local.set({ [SAVED_KEY]: filtered });
    } else {
      mockSaved = filtered;
    }
  }

  function renderSaveList(vocab) {
    if (!els.saveSection || !els.saveList) return;
    if (!Array.isArray(vocab) || !vocab.length) {
      hideSaveSection();
      return;
    }
    els.saveList.innerHTML = '';

    loadSavedVocab().then((saved) => {
      const savedSet = new Set(saved.map((s) => (s.word || '').toLowerCase()));
      els.saveSection.classList.remove('collapsed');

      for (const v of vocab) {
        const wrapper = document.createElement('div');
        wrapper.className = 'save-item';

        const head = document.createElement('div');
        head.className = 'save-head';
        const wordEl = document.createElement('div');
        wordEl.className = 'save-word';
        wordEl.textContent = v.word || '(unknown)';
        const metaEl = document.createElement('div');
        metaEl.className = 'save-meta';
        const parts = [];
        if (v.phonetic) parts.push(v.phonetic);
        if (v.pos) parts.push(v.pos);
        metaEl.textContent = parts.join(' • ');
        head.appendChild(wordEl);
        head.appendChild(metaEl);

        const meaningEl = document.createElement('div');
        meaningEl.className = 'save-meaning';
        meaningEl.textContent = v.meaning || '';

        const btn = document.createElement('button');
        btn.className = 'save-btn';
        const lowerWord = (v.word || '').toLowerCase();
        const alreadySaved = savedSet.has(lowerWord);
        btn.textContent = alreadySaved ? 'Saved' : 'Save';
        btn.disabled = alreadySaved;
        btn.addEventListener('click', async () => {
          btn.disabled = true;
          btn.textContent = 'Saving…';
          try {
            await upsertSavedVocab({
              word: v.word || '',
              phonetic: v.phonetic || '',
              pos: v.pos || '',
              meaning: v.meaning || '',
              example: v.example || ''
            });
            btn.textContent = 'Saved';
            if (activeTab === 'saved') {
              renderSavedReview();
            }
          } catch (err) {
            btn.disabled = false;
            btn.textContent = 'Save';
            console.error('Failed to save vocab', err);
          }
        });

        wrapper.appendChild(head);
        if (v.meaning) wrapper.appendChild(meaningEl);
        wrapper.appendChild(btn);
        els.saveList.appendChild(wrapper);
      }
    }).catch((err) => {
      console.error('Failed to render save list', err);
      hideSaveSection();
    });
  }

  function renderVocabInline(vocab) {
    els.vocabInline.innerHTML = '';
    if (!Array.isArray(vocab) || !vocab.length) {
      setSectionVisible(els.vocabSection, false);
      return;
    }

    loadSavedVocab().then((saved) => {
      const savedSet = new Set(saved.map((s) => (s.word || '').toLowerCase()));

      for (const v of vocab) {
        const item = document.createElement('div');
        item.className = 'vocab-item';

        const head = document.createElement('div');
        head.className = 'vocab-head';

        const btn = document.createElement('button');
        btn.className = 'icon-btn';
        const lowerWord = (v.word || '').toLowerCase();
        let isSaved = savedSet.has(lowerWord);
        btn.textContent = isSaved ? '★' : '☆';
        btn.addEventListener('click', async () => {
          btn.disabled = true;
          try {
            if (isSaved) {
              await removeSavedVocab(v.word || '');
              isSaved = false;
              btn.textContent = '☆';
            } else {
              await upsertSavedVocab({
                word: v.word || '',
                phonetic: v.phonetic || '',
                pos: v.pos || '',
                meaning: v.meaning || '',
                example: v.example || ''
              });
              isSaved = true;
              btn.textContent = '★';
            }
            renderSaveList(vocab);
            if (activeTab === 'saved') renderSavedReview();
          } catch (err) {
            console.error('Failed to toggle save vocab', err);
          } finally {
            btn.disabled = false;
          }
        });

        const wordEl = document.createElement('div');
        wordEl.className = 'vocab-word';
        wordEl.textContent = v.word || '(unknown)';

        const metaEl = document.createElement('div');
        metaEl.className = 'vocab-meta';
        const metaParts = [];
        if (v.phonetic) metaParts.push(v.phonetic);
        if (v.pos) metaParts.push(v.pos);
        metaEl.textContent = metaParts.join(' • ');

        head.appendChild(btn);
        head.appendChild(wordEl);
        head.appendChild(metaEl);

        const meaningEl = document.createElement('div');
        meaningEl.className = 'vocab-meaning';
        meaningEl.textContent = v.meaning || '';

        const exampleEl = document.createElement('div');
        exampleEl.className = 'vocab-example';
        exampleEl.textContent = v.example || '';

        item.appendChild(head);
        if (v.meaning) item.appendChild(meaningEl);
        if (v.example) item.appendChild(exampleEl);
        els.vocabInline.appendChild(item);
      }
      setSectionVisible(els.vocabSection, true);
    }).catch((err) => {
      console.error('Failed to render inline vocab', err);
    });
  }

  function renderContextInline(items, containerEl, tag) {
    containerEl.innerHTML = '';
    if (!Array.isArray(items) || !items.length) {
      if (containerEl === els.grammarInline) setSectionVisible(els.grammarSection, false);
      if (containerEl === els.diveInline) setSectionVisible(els.diveSection, false);
      return;
    }

    loadSavedVocab().then((saved) => {
      const savedSet = new Set(saved.map((s) => (s.word || '').toLowerCase()));

      for (const text of items) {
        const row = document.createElement('div');
        row.className = 'context-item';

        const btn = document.createElement('button');
        btn.className = 'icon-btn';
        const lower = (text || '').toLowerCase();
        let isSaved = savedSet.has(lower);
        btn.textContent = isSaved ? '★' : '☆';
        btn.addEventListener('click', async () => {
          btn.disabled = true;
          try {
            if (isSaved) {
              await removeSavedVocab(text || '');
              isSaved = false;
              btn.textContent = '☆';
            } else {
              await upsertSavedVocab({
                word: text || '',
                phonetic: '',
                pos: tag,
                meaning: '',
                example: ''
              });
              isSaved = true;
              btn.textContent = '★';
            }
            renderSaveList([]);
            if (activeTab === 'saved') renderSavedReview();
          } catch (err) {
            console.error('Failed to toggle save context item', err);
          } finally {
            btn.disabled = false;
          }
        });

        row.appendChild(btn);
        const body = document.createElement('div');
        body.className = 'context-text';
        body.textContent = text;
        row.appendChild(body);
        containerEl.appendChild(row);
      }
      if (containerEl === els.grammarInline) setSectionVisible(els.grammarSection, items.length > 0);
      if (containerEl === els.diveInline) setSectionVisible(els.diveSection, items.length > 0);
    }).catch((err) => {
      console.error('Failed to render context inline', err);
    });
  }

  async function renderSavedReview() {
    try {
      const items = await loadSavedVocab();
      els.savedReview.innerHTML = '';
      if (!items.length) {
        els.savedEmpty.style.display = 'block';
        return;
      }
      els.savedEmpty.style.display = 'none';

      for (const item of items) {
        const row = document.createElement('div');
        row.className = 'saved-row';

        const left = document.createElement('div');
        left.className = 'saved-left';
        const word = document.createElement('div');
        word.className = 'saved-word';
        word.textContent = item.word || '(unknown)';
        const meta = document.createElement('div');
        meta.className = 'saved-meta';
        const parts = [];
        if (item.phonetic) parts.push(item.phonetic);
        if (item.pos) parts.push(item.pos);
        parts.push(`Added ${formatDate(item.addedAt)}`);
        meta.textContent = parts.join(' • ');
        left.appendChild(word);
        left.appendChild(meta);
        if (item.meaning) {
          const m = document.createElement('div');
          m.className = 'saved-meaning';
          m.textContent = item.meaning;
          left.appendChild(m);
        }

        const right = document.createElement('div');
        right.className = 'saved-right';
        const toggleBtn = document.createElement('button');
        toggleBtn.className = 'icon-btn';
        toggleBtn.textContent = '★';
        toggleBtn.title = 'Remove from saved';
        toggleBtn.addEventListener('click', async () => {
          toggleBtn.disabled = true;
          try {
            await removeSavedVocab(item.word || '');
            await renderSavedReview();
          } catch (err) {
            console.error('Failed to unsave item', err);
          } finally {
            toggleBtn.disabled = false;
          }
        });
        right.appendChild(toggleBtn);

        const select = document.createElement('select');
        select.className = 'saved-select';
        for (let i = 0; i <= 5; i++) {
          const opt = document.createElement('option');
          opt.value = String(i);
          opt.textContent = `${i} ${starString(i)}`;
          if (Number(item.score) === i) opt.selected = true;
          select.appendChild(opt);
        }
        select.addEventListener('change', async () => {
          const val = Number(select.value) || 0;
          await updateScore(item.word || '', val);
        });
        right.appendChild(select);

        row.appendChild(left);
        row.appendChild(right);
        els.savedReview.appendChild(row);
      }
    } catch (err) {
      console.error('Failed to render saved review', err);
      els.savedEmpty.style.display = 'block';
      els.savedReview.innerHTML = '';
    }
  }

  function showTab(tab) {
    activeTab = tab;
    if (tab === 'saved') {
      els.tabSaved.classList.add('active');
      els.tabSaved.setAttribute('aria-selected', 'true');
      els.tabExplain.classList.remove('active');
      els.tabExplain.setAttribute('aria-selected', 'false');
      els.paneExplain.classList.add('collapsed');
      els.paneSaved.classList.remove('collapsed');
      renderSavedReview();
    } else {
      els.tabExplain.classList.add('active');
      els.tabExplain.setAttribute('aria-selected', 'true');
      els.tabSaved.classList.remove('active');
      els.tabSaved.setAttribute('aria-selected', 'false');
      els.paneSaved.classList.add('collapsed');
      els.paneExplain.classList.remove('collapsed');
    }
  }

  async function explain() {
    const text = String(els.text.value || '').trim();
    if (!text) return;

    setLoading(true);
    els.result.innerHTML = '';

    try {
      let data;
      if (isMockMode || typeof chrome === 'undefined' || !chrome.runtime?.sendMessage) {
        data = MOCK_DATA;
      } else {
        const resp = await chrome.runtime.sendMessage({
          type: 'EXPLAIN_TEXT',
          text,
          pageUrl: currentPageUrl || ''
        });

        if (!resp || !resp.ok) {
          throw new Error(resp && resp.error ? resp.error : 'Unknown error');
        }
        data = resp.data;
      }

      renderTranslation(data.translation);

      const vocab = data && Array.isArray(data.vocab) ? data.vocab : [];
      const grammar = Array.isArray(data.grammar) ? data.grammar : [];
      const background = Array.isArray(data.background_intro) ? data.background_intro : [];
      const further = Array.isArray(data.further_dive) ? data.further_dive : [];
      const deep = [...background, ...further];
      renderVocabInline(vocab);
      renderContextInline(grammar, els.grammarInline, 'grammar');
      renderContextInline(deep, els.diveInline, 'deep-dive');
      renderSaveList(vocab);
      setLoading(false);
    } catch (e) {
      setLoading(false);
      setError(e && e.message ? e.message : String(e));
    }
  }

  els.btnExplain.addEventListener('click', explain);

  function updateInputVisibility(forceVisible) {
    inputVisible = typeof forceVisible === 'boolean' ? forceVisible : !inputVisible;
    if (inputVisible) {
      els.inputCard.classList.remove('collapsed');
      els.btnToggleInput.textContent = 'Hide input';
    } else {
      els.inputCard.classList.add('collapsed');
      els.btnToggleInput.textContent = 'Show input';
    }
  }

  els.btnToggleInput.addEventListener('click', () => {
    updateInputVisibility();
  });

  els.btnCopy.addEventListener('click', async () => {
    try {
      const text = els.result.innerText || '';
      await navigator.clipboard.writeText(text);
      els.btnCopy.textContent = 'Copied';
      setTimeout(() => (els.btnCopy.textContent = 'Copy'), 900);
    } catch (_) {
      // ignore
    }
  });

  els.btnOpenOptions.addEventListener('click', () => {
    chrome.runtime.openOptionsPage();
  });

  els.tabExplain.addEventListener('click', () => showTab('explain'));
  els.tabSaved.addEventListener('click', () => showTab('saved'));

  // Refresh when a new selection arrives while the side panel is already open.
  if (typeof chrome !== 'undefined' && chrome.runtime?.onMessage) {
    chrome.runtime.onMessage.addListener((msg) => {
      if (!msg || msg.type !== 'NEW_SELECTION') return;
      const newText = String(msg.text || '').trim();
      if (!newText) return;
      els.text.value = newText;
      currentPageUrl = msg.pageUrl || '';
      // Auto-run explain to refresh output without manual click.
      explain();
    });
  }

  // On open: fetch pending selection from the background
  if (isMockMode || typeof chrome === 'undefined' || !chrome.runtime?.sendMessage) {
    els.text.value = 'I decided to put all this extra time (and my ChatGPT Pro subscription) into good use and generated a QR-code generator.';
    updateInputVisibility(true);
    showTab('explain');
    explain();
  } else {
    chrome.runtime.sendMessage({ type: 'GET_PENDING_SELECTION' }, (resp) => {
      if (chrome.runtime.lastError) {
        // Happens if the extension was reloaded while panel is open.
        setError('Extension was reloaded. Close and reopen the side panel (or reload the extension).');
        return;
      }

      if (resp && resp.text) {
        els.text.value = resp.text;
        currentPageUrl = resp.pageUrl || '';
        explain();
      }

      // Default: keep input collapsed; user can expand to edit or re-run.
      updateInputVisibility(false);
      showTab('explain');
    });
  }
})();
