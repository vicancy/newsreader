/* Minimal, safe Markdown renderer.
 * - Escapes all HTML first (no raw HTML support)
 * - Supports: headings (#, ##, ###), paragraphs, bullet lists (-), bold/italic, inline code, fenced code blocks
 */
(function () {
  function escapeHtml(s) {
    return String(s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  function renderInline(text) {
    let t = escapeHtml(text);

    // Inline code
    t = t.replace(/`([^`]+)`/g, '<code>$1</code>');

    // Bold **text**
    t = t.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');

    // Italic *text*
    t = t.replace(/(^|[^*])\*([^*]+)\*(?!\*)/g, '$1<em>$2</em>');

    return t;
  }

  function render(md) {
    const src = String(md || '');

    // Extract fenced code blocks first
    const codeBlocks = [];
    const withoutCode = src.replace(/```([\s\S]*?)```/g, (_, code) => {
      const idx = codeBlocks.length;
      codeBlocks.push(code);
      return `\n@@CODEBLOCK_${idx}@@\n`;
    });

    const lines = withoutCode.split(/\r?\n/);
    let html = '';
    let inList = false;

    function closeList() {
      if (inList) {
        html += '</ul>';
        inList = false;
      }
    }

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const trimmed = line.trim();

      if (!trimmed) {
        closeList();
        continue;
      }

      const h3 = trimmed.match(/^###\s+(.*)$/);
      const h2 = trimmed.match(/^##\s+(.*)$/);
      const h1 = trimmed.match(/^#\s+(.*)$/);
      if (h1 || h2 || h3) {
        closeList();
        const text = (h1 || h2 || h3)[1];
        const tag = h1 ? 'h1' : (h2 ? 'h2' : 'h3');
        html += `<${tag}>${renderInline(text)}</${tag}>`;
        continue;
      }

      const li = trimmed.match(/^[-*]\s+(.*)$/);
      if (li) {
        if (!inList) {
          html += '<ul>';
          inList = true;
        }
        html += `<li>${renderInline(li[1])}</li>`;
        continue;
      }

      closeList();

      // Code block placeholder
      const cb = trimmed.match(/^@@CODEBLOCK_(\d+)@@$/);
      if (cb) {
        const idx = Number(cb[1]);
        const code = codeBlocks[idx] ?? '';
        html += `<pre><code>${escapeHtml(code.replace(/^\n+|\n+$/g, ''))}</code></pre>`;
        continue;
      }

      // Paragraph
      html += `<p>${renderInline(trimmed)}</p>`;
    }

    closeList();
    return html;
  }

  self.MarkdownLite = { render };
})();
