(function () {
  const els = {
    toml: document.getElementById('toml'),
    parsed: document.getElementById('parsed'),
    btnParse: document.getElementById('btnParse'),
    btnSave: document.getElementById('btnSave'),
    btnReset: document.getElementById('btnReset'),
    apiKey: document.getElementById('apiKey'),
    rememberKey: document.getElementById('rememberKey'),
    btnSaveKey: document.getElementById('btnSaveKey'),
    btnClearKey: document.getElementById('btnClearKey'),
    keyStatus: document.getElementById('keyStatus'),
    savedList: document.getElementById('savedList'),
    savedEmpty: document.getElementById('savedEmpty')
  };

  const SAVED_KEY = 'savedVocab';

  function deriveConfig(tomlObj) {
    const model = tomlObj.model || '';
    const provider = tomlObj.model_provider || 'azure';
    const reasoningEffort = tomlObj.model_reasoning_effort || 'medium';

    const azure = (tomlObj.model_providers && tomlObj.model_providers.azure) ? tomlObj.model_providers.azure : {};
    const baseUrl = azure.base_url || '';
    const wireApi = azure.wire_api || 'responses';
    const envKeyName = azure.env_key || '';

    return {
      model,
      provider,
      reasoningEffort,
      baseUrl,
      wireApi,
      envKeyName
    };
  }

  function renderPreview(config) {
    els.parsed.textContent = JSON.stringify(config, null, 2);
  }

  async function refreshFromStorage() {
    const sync = await chrome.storage.sync.get(['tomlText', 'llmConfig']);
    const local = await chrome.storage.local.get(['apiKey']);

    if (sync.tomlText) els.toml.value = sync.tomlText;
    if (sync.llmConfig) renderPreview(sync.llmConfig);

    const hasKey = Boolean(local.apiKey);
    els.keyStatus.textContent = hasKey
      ? 'API key is saved locally on this machine.'
      : 'No locally saved API key. Paste one above.';

    await refreshSavedList();
  }

  function tryParseToml() {
    try {
      const obj = TomlLite.parse(els.toml.value);
      const config = deriveConfig(obj);
      renderPreview(config);
      return { ok: true, config };
    } catch (e) {
      els.parsed.textContent = 'Parse error: ' + (e && e.message ? e.message : String(e));
      return { ok: false, error: e };
    }
  }

  els.btnParse.addEventListener('click', () => {
    tryParseToml();
  });

  els.btnSave.addEventListener('click', async () => {
    const parsed = tryParseToml();
    if (!parsed.ok) return;

    await chrome.storage.sync.set({
      tomlText: els.toml.value,
      llmConfig: parsed.config
    });

    await saveApiKeyIfPresent();

    await refreshFromStorage();
  });

  async function saveApiKeyIfPresent() {
    const key = String(els.apiKey.value || '').trim();
    if (!key) return;

    if (els.rememberKey.checked) {
      await chrome.storage.local.set({ apiKey: key });
      await chrome.storage.session.remove(['apiKey']);
    } else {
      await chrome.storage.session.set({ apiKey: key });
      await chrome.storage.local.remove(['apiKey']);
    }
    els.apiKey.value = '';
  }

  els.btnSaveKey.addEventListener('click', async () => {
    await saveApiKeyIfPresent();
    await refreshFromStorage();
  });

  // Press Enter in the key field to save.
  els.apiKey.addEventListener('keydown', async (ev) => {
    if (ev.key === 'Enter') {
      ev.preventDefault();
      await saveApiKeyIfPresent();
      await refreshFromStorage();
    }
  });

  els.btnReset.addEventListener('click', async () => {
    await chrome.storage.sync.remove(['tomlText', 'llmConfig']);
    els.toml.value = '';
    els.parsed.textContent = '';
  });

  els.btnClearKey.addEventListener('click', async () => {
    await chrome.storage.local.remove(['apiKey']);
    await chrome.storage.session.remove(['apiKey']);
    await refreshFromStorage();
  });

  async function loadSavedVocab() {
    const syncStored = await chrome.storage.sync.get([SAVED_KEY]);
    if (Array.isArray(syncStored[SAVED_KEY])) return syncStored[SAVED_KEY];
    const localStored = await chrome.storage.local.get([SAVED_KEY]);
    return Array.isArray(localStored[SAVED_KEY]) ? localStored[SAVED_KEY] : [];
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

  async function updateScore(word, score) {
    const list = await loadSavedVocab();
    const idx = list.findIndex((x) => (x.word || '').toLowerCase() === word.toLowerCase());
    if (idx === -1) return;
    list[idx].score = score;
    await chrome.storage.sync.set({ [SAVED_KEY]: list });
    await chrome.storage.local.set({ [SAVED_KEY]: list });
  }

  async function refreshSavedList() {
    const items = await loadSavedVocab();
    els.savedList.innerHTML = '';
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
      const metaParts = [];
      if (item.phonetic) metaParts.push(item.phonetic);
      if (item.pos) metaParts.push(item.pos);
      metaParts.push(`Added ${formatDate(item.addedAt)}`);
      meta.textContent = metaParts.join(' • ');
      left.appendChild(word);
      left.appendChild(meta);

      const right = document.createElement('div');
      right.className = 'saved-right';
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
      els.savedList.appendChild(row);
    }
  }

  refreshFromStorage();
})();
