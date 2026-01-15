(function () {
  const BUTTON_ID = 'esl-news-helper-explain-btn';
  const PANEL_ID = 'esl-news-helper-panel';

  function getSelectionText() {
    const sel = window.getSelection();
    if (!sel) return '';
    return String(sel.toString() || '').trim();
  }

  function getSelectionRect() {
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return null;
    const range = sel.getRangeAt(0);
    const rect = range.getBoundingClientRect();
    if (!rect || (rect.width === 0 && rect.height === 0)) return null;
    return rect;
  }

  function ensureButton() {
    let btn = document.getElementById(BUTTON_ID);
    if (btn) return btn;

    btn = document.createElement('button');
    btn.id = BUTTON_ID;
    btn.type = 'button';
    btn.textContent = 'Explain';

    btn.addEventListener('click', async () => {
      const text = getSelectionText();
      if (!text) return;

      const panel = ensurePanel();
      openPanel(panel);
      setPanelLoading(panel, text);

      try {
        const resp = await chrome.runtime.sendMessage({
          type: 'EXPLAIN_SELECTION',
          text,
          pageUrl: location.href
        });

        if (!resp || !resp.ok) {
          throw new Error(resp && resp.error ? resp.error : 'Unknown error');
        }

        renderResult(panel, resp.data, resp.raw);
      } catch (e) {
        setPanelError(panel, e && e.message ? e.message : String(e));
      }
    });

    document.documentElement.appendChild(btn);
    return btn;
  }

  function ensurePanel() {
    let panel = document.getElementById(PANEL_ID);
    if (panel) return panel;

    panel = document.createElement('div');
    panel.id = PANEL_ID;
    panel.innerHTML = `
      <div class="esl-header">
        <div class="esl-title">ESL Explain</div>
        <div class="esl-actions">
          <button type="button" class="esl-btn" data-action="copy">Copy</button>
          <button type="button" class="esl-btn" data-action="close">Close</button>
        </div>
      </div>
      <div class="esl-body"></div>
    `;

    panel.addEventListener('click', async (ev) => {
      const t = ev.target;
      if (!(t instanceof HTMLElement)) return;
      const action = t.getAttribute('data-action');
      if (action === 'close') {
        panel.classList.remove('open');
      }
      if (action === 'copy') {
        const body = panel.querySelector('.esl-body');
        const text = body ? body.innerText : '';
        try {
          await navigator.clipboard.writeText(text);
          t.textContent = 'Copied';
          setTimeout(() => (t.textContent = 'Copy'), 900);
        } catch (_) {
          // ignore
        }
      }
    });

    document.documentElement.appendChild(panel);
    return panel;
  }

  function openPanel(panel) {
    panel.classList.add('open');
  }

  function setPanelLoading(panel, selectedText) {
    const body = panel.querySelector('.esl-body');
    if (!body) return;
    body.innerHTML = `
      <div class="esl-section">
        <div class="esl-label">Selected text</div>
        <div class="esl-quote"></div>
      </div>
      <div class="esl-loading">Analyzing…</div>
    `;
    const q = body.querySelector('.esl-quote');
    if (q) q.textContent = selectedText;
  }

  function setPanelError(panel, message) {
    const body = panel.querySelector('.esl-body');
    if (!body) return;
    body.innerHTML = `
      <div class="esl-error">${escapeHtml(message)}</div>
      <div class="esl-hint">Open the extension Options to set TOML + API key.</div>
    `;
  }

  function escapeHtml(s) {
    return String(s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  function renderResult(panel, data, raw) {
    const body = panel.querySelector('.esl-body');
    if (!body) return;

    if (!data) {
      body.innerHTML = `
        <div class="esl-error">Could not parse JSON output.</div>
        <div class="esl-section">
          <div class="esl-label">Raw output</div>
          <pre class="esl-pre"></pre>
        </div>
      `;
      const pre = body.querySelector('.esl-pre');
      if (pre) pre.textContent = raw || '';
      return;
    }

    const translation = data.translation || '';
    const explanation = data.explanation || '';
    const keyPoints = Array.isArray(data.key_points) ? data.key_points : [];
    const grammar = Array.isArray(data.grammar) ? data.grammar : [];
    const vocab = Array.isArray(data.vocab) ? data.vocab : [];

    body.innerHTML = `
      <div class="esl-section">
        <div class="esl-label">翻译</div>
        <div class="esl-text" data-k="translation"></div>
      </div>
      <div class="esl-section">
        <div class="esl-label">解释</div>
        <div class="esl-text" data-k="explanation"></div>
      </div>
      <div class="esl-section">
        <div class="esl-label">要点</div>
        <ul class="esl-list" data-k="key_points"></ul>
      </div>
      <div class="esl-section">
        <div class="esl-label">语法/句法</div>
        <ul class="esl-list" data-k="grammar"></ul>
      </div>
      <div class="esl-section">
        <div class="esl-label">词汇</div>
        <div class="esl-table-wrap">
          <table class="esl-table">
            <thead><tr><th>Word</th><th>POS</th><th>中文</th><th>Example</th></tr></thead>
            <tbody data-k="vocab"></tbody>
          </table>
        </div>
      </div>
    `;

    const t = body.querySelector('[data-k="translation"]');
    if (t) t.textContent = translation;

    const e = body.querySelector('[data-k="explanation"]');
    if (e) e.textContent = explanation;

    const kp = body.querySelector('[data-k="key_points"]');
    if (kp) kp.innerHTML = keyPoints.map(x => `<li>${escapeHtml(x)}</li>`).join('') || '<li class="esl-muted">(none)</li>';

    const gr = body.querySelector('[data-k="grammar"]');
    if (gr) gr.innerHTML = grammar.map(x => `<li>${escapeHtml(x)}</li>`).join('') || '<li class="esl-muted">(none)</li>';

    const vb = body.querySelector('[data-k="vocab"]');
    if (vb) {
      vb.innerHTML = vocab.map(v => {
        const word = v.word || '';
        const pos = v.pos || '';
        const meaning = v.meaning || '';
        const example = v.example || '';
        return `<tr><td>${escapeHtml(word)}</td><td>${escapeHtml(pos)}</td><td>${escapeHtml(meaning)}</td><td>${escapeHtml(example)}</td></tr>`;
      }).join('') || '<tr><td colspan="4" class="esl-muted">(none)</td></tr>';
    }
  }

  // Handle background fallback request to render in-page panel
  chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (!msg || msg.type !== 'EXPLAIN_IN_PAGE') return;
    const text = String(msg.text || '').trim();
    if (!text) return;

    const panel = ensurePanel();
    openPanel(panel);
    setPanelLoading(panel, text);

    chrome.runtime.sendMessage({
      type: 'EXPLAIN_TEXT',
      text,
      pageUrl: msg.pageUrl || location.href
    }).then((resp) => {
      if (!resp || !resp.ok) {
        throw new Error(resp && resp.error ? resp.error : 'Unknown error');
      }
      renderResult(panel, resp.data, resp.raw);
    }).catch((err) => {
      setPanelError(panel, err && err.message ? err.message : String(err));
    });
  });

  function positionButton(btn, rect) {
    const top = window.scrollY + rect.top - 36;
    const left = window.scrollX + rect.left;
    btn.style.top = `${Math.max(8, top)}px`;
    btn.style.left = `${Math.max(8, left)}px`;
  }

  function hideButton() {
    const btn = document.getElementById(BUTTON_ID);
    if (btn) btn.style.display = 'none';
  }

  function showButton() {
    const text = getSelectionText();
    if (!text || text.length < 3) {
      hideButton();
      return;
    }

    const rect = getSelectionRect();
    if (!rect) {
      hideButton();
      return;
    }

    const btn = ensureButton();
    btn.style.display = 'block';
    positionButton(btn, rect);
  }

  document.addEventListener('mouseup', () => {
    setTimeout(showButton, 0);
  });

  document.addEventListener('keyup', () => {
    setTimeout(showButton, 0);
  });

  document.addEventListener('scroll', () => {
    hideButton();
  }, { passive: true });
})();
