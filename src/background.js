/* Background service worker (MV3)
 * - Provides a context menu entry for selection-based explain
 * - Opens the browser Side Panel and renders output there
 * - Reads config from chrome.storage.sync
 * - Reads API key from chrome.storage.local (or chrome.storage.session)
 * - Calls Azure OpenAI "responses" API
 */

importScripts('shared/toml_lite.js');
importScripts('shared/markdown.js');

const MENU_ID = 'esl-news-helper-explain';
const PENDING_SELECTION_KEY = 'pendingSelection';

async function ensureContextMenu() {
  try {
    await chrome.contextMenus.removeAll();
  } catch (_) {
    // ignore
  }

  chrome.contextMenus.create({
    id: MENU_ID,
    title: 'Read Buddy (Chinese)',
    contexts: ['selection']
  });
}

chrome.runtime.onInstalled.addListener(() => {
  ensureContextMenu();
});

chrome.runtime.onStartup.addListener(() => {
  ensureContextMenu();
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (!info || info.menuItemId !== MENU_ID) return;
  const selected = String(info.selectionText || '').trim();
  if (!selected) return;

  const tabId = tab && typeof tab.id === 'number' ? tab.id : undefined;
  // Store selection for side panel fetch (fire-and-forget to keep gesture intact)
  chrome.storage.session.set({
    [PENDING_SELECTION_KEY]: {
      text: selected,
      pageUrl: tab && tab.url ? tab.url : ''
    }
  });

  // Notify any open side panel to refresh immediately.
  try {
    chrome.runtime.sendMessage({
      type: 'NEW_SELECTION',
      text: selected,
      pageUrl: tab && tab.url ? tab.url : ''
    });
  } catch (_) {
    // ignore
  }

  if (tabId === undefined || !chrome.sidePanel || !chrome.sidePanel.open) return;

  const opts = { tabId, path: 'sidebar/sidebar.html', enabled: true };
  const openPanel = () => {
    chrome.sidePanel.open({ tabId }, () => {
      const err = chrome.runtime.lastError;
      if (err) console.error('Failed to open side panel from context menu gesture:', err);
    });
  };

  if (chrome.sidePanel.setOptions) {
    chrome.sidePanel.setOptions(opts, () => {
      // Ignore setOptions errors; still attempt open
      openPanel();
    });
  } else {
    openPanel();
  }
});

function getOutputText(respJson) {
  if (!respJson || typeof respJson !== 'object') return '';
  if (typeof respJson.output_text === 'string') return respJson.output_text;

  // Fallback: attempt to traverse output structure
  try {
    const out = respJson.output;
    if (Array.isArray(out)) {
      for (const item of out) {
        if (item && Array.isArray(item.content)) {
          for (const c of item.content) {
            if (c && c.type === 'output_text' && typeof c.text === 'string') return c.text;
            if (c && c.type === 'text' && typeof c.text === 'string') return c.text;
          }
        }
      }
    }
  } catch (_) {
    // ignore
  }
  return '';
}

function extractJson(text) {
  const s = String(text || '').trim();
  if (!s) return null;

  // Prefer direct JSON parse
  try {
    return JSON.parse(s);
  } catch (_) {
    // Try extracting the first JSON object in the text
    const start = s.indexOf('{');
    const end = s.lastIndexOf('}');
    if (start !== -1 && end !== -1 && end > start) {
      const candidate = s.slice(start, end + 1);
      try {
        return JSON.parse(candidate);
      } catch (_) {
        return null;
      }
    }
    return null;
  }
}

async function getConfigAndKey() {
  const sync = await chrome.storage.sync.get(['llmConfig']);
  const local = await chrome.storage.local.get(['apiKey']);
  const session = await chrome.storage.session.get(['apiKey']);

  const config = sync.llmConfig || null;
  const apiKey = local.apiKey || session.apiKey || '';

  return { config, apiKey };
}

function buildSystemPrompt(targetLanguage) {
  const lang = targetLanguage || 'Chinese (Simplified)';
  return [
    'You are a bilingual English reading tutor for ESL learners (around Grade 5 reading level).',
    'Return ONLY strict JSON (no markdown, no prose, no code fences).',
    `All explanations must be in ${lang}.`,
    'Do NOT translate proper nouns (people, places, org names); keep them in English.',
    'Focus on learning English: highlight words a Grade 5 learner is unlikely to know, grammar patterns, and any historical/cultural terms.',
    'Vocabulary selection rules:',
    '- Return 1-12 items.',
    '- Exclude high-frequency/simple words a Grade 6 speaker knows (common function words, basic verbs like go/do/make, basic nouns like time/day/people).',
    '- Prioritize less-common / academic / cultural / idiomatic / technical terms present in the text.',
    '- Do not skip advanced or domain-specific words that appear.',
    'Output MUST match this exact schema and include every field even when empty (use empty arrays, not null):',
    '{',
    '  "translation": string,',
    '  "explanation": string,',
    '  "key_points": string[],',
    '  "grammar": string[],',
    '  "vocab": Array<{"word": string, "phonetic": string, "pos": string, "meaning": string, "example": string}>,',
    '  "background_intro": string[],',
    '  "further_dive": string[]',
    '}',
    'Rules:',
    '- Do not add fields.',
    '- Do not wrap JSON in text.',
    '- Ensure valid JSON (double quotes, no trailing commas).'
  ].join('\n');
}

function buildUserPrompt(selectedText, pageUrl) {
  return [
    'Analyze the following English text from a news page.',
    'Requirements:',
    '- Translate it, but keep names/places/organizations in English (do not transliterate).',
    '- Explain the meaning simply.',
    '- Provide detailed grammar/syntax notes.',
    '- Extract important vocabulary (5-12 items) focusing on words a Grade 5 learner would likely not know; avoid high-frequency/basic words; include any academic, idiomatic, cultural, or technical terms present.',
    '- For each vocab entry include phonetic/IPA in "phonetic".',
    '- Provide background introduction if there is historical/cultural context.',
    '- Provide further dive points (nuances, implications, or additional helpful notes for the learner).',
    '- Use the original text as examples.',
    '',
    `Source URL: ${pageUrl || ''}`,
    '',
    'Text:',
    selectedText
  ].join('\n');
}

async function callResponsesApi({ baseUrl, provider, model, reasoningEffort, apiKey, selectedText, pageUrl }) {
  const url = String(baseUrl || '').replace(/\/+$/, '') + '/responses';
  if (!/^https?:\/\//i.test(url)) {
    throw new Error('Invalid base_url. Expected https://...');
  }

  const headers = {
    'Content-Type': 'application/json'
  };

  if (provider === 'azure') {
    headers['api-key'] = apiKey;
  } else {
    headers['Authorization'] = `Bearer ${apiKey}`;
  }

  const body = {
    model,
    input: [
      {
        role: 'system',
        content: [{ type: 'input_text', text: buildSystemPrompt('Chinese (Simplified)') }]
      },
      {
        role: 'user',
        content: [{ type: 'input_text', text: buildUserPrompt(selectedText, pageUrl) }]
      }
    ]
  };

  if (reasoningEffort) {
    body.reasoning = { effort: reasoningEffort };
  }

  const resp = await fetch(url, {
    method: 'POST',
    headers,
    body: JSON.stringify(body)
  });

  const text = await resp.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch (_) {
    throw new Error(`API returned non-JSON (HTTP ${resp.status}): ${text.slice(0, 300)}`);
  }

  if (!resp.ok) {
    const msg = (json && (json.error?.message || json.message)) ? (json.error?.message || json.message) : text;
    throw new Error(`API error (HTTP ${resp.status}): ${msg}`);
  }

  return json;
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || typeof message.type !== 'string') return;

  if (message.type === 'GET_PENDING_SELECTION') {
    (async () => {
      const sess = await chrome.storage.session.get([PENDING_SELECTION_KEY]);
      const pending = sess[PENDING_SELECTION_KEY] || null;
      // Keep it (so reopening panel still shows it) but allow overriding by next context menu click.
      sendResponse({
        ok: true,
        text: pending ? pending.text : '',
        pageUrl: pending ? pending.pageUrl : ''
      });
    })().catch((err) => {
      sendResponse({
        ok: false,
        error: err && err.message ? err.message : String(err)
      });
    });
    return true;
  }

  if (message.type !== 'EXPLAIN_TEXT') return;

  (async () => {
    const { config, apiKey } = await getConfigAndKey();
    if (!config) {
      throw new Error('No LLM config found. Open Options and paste your TOML.');
    }
    if (!apiKey) {
      throw new Error('No API key set. Open Options and paste your API key.');
    }
    if (!config.baseUrl) {
      throw new Error('Missing baseUrl in config. Ensure [model_providers.azure].base_url exists.');
    }
    if (!config.model) {
      throw new Error('Missing model in config. Ensure model = "..." exists.');
    }

    const apiResp = await callResponsesApi({
      baseUrl: config.baseUrl,
      provider: config.provider || 'azure',
      model: config.model,
      reasoningEffort: config.reasoningEffort || 'medium',
      apiKey,
      selectedText: message.text,
      pageUrl: message.pageUrl
    });

    const outText = getOutputText(apiResp);
    const parsed = extractJson(outText);

    sendResponse({
      ok: true,
      raw: outText,
      data: parsed
    });
  })().catch((err) => {
    sendResponse({
      ok: false,
      error: err && err.message ? err.message : String(err)
    });
  });

  return true; // keep the message channel open
});
