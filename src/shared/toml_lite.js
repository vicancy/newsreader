/* Minimal TOML parser for our config shape.
 * Supports:
 * - key = "value" / key = 'value'
 * - key = bareword
 * - [table] and [a.b.c] nesting
 * - ignores comments starting with #
 */
(function () {
  function stripComments(line) {
    const hash = line.indexOf('#');
    if (hash === -1) return line;
    return line.slice(0, hash);
  }

  function parseValue(raw) {
    const v = raw.trim();
    if (!v) return "";

    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
      return v.slice(1, -1);
    }

    if (v === 'true') return true;
    if (v === 'false') return false;

    const num = Number(v);
    if (!Number.isNaN(num) && String(num) === v) return num;

    return v;
  }

  function ensurePath(obj, pathParts) {
    let cur = obj;
    for (const part of pathParts) {
      if (!Object.prototype.hasOwnProperty.call(cur, part) || typeof cur[part] !== 'object' || cur[part] === null) {
        cur[part] = {};
      }
      cur = cur[part];
    }
    return cur;
  }

  function parse(tomlText) {
    const root = {};
    let current = root;

    const lines = String(tomlText || '').split(/\r?\n/);
    for (const originalLine of lines) {
      const line = stripComments(originalLine).trim();
      if (!line) continue;

      const tableMatch = line.match(/^\[(.+)\]$/);
      if (tableMatch) {
        const path = tableMatch[1].trim();
        const parts = path.split('.').map(s => s.trim()).filter(Boolean);
        current = ensurePath(root, parts);
        continue;
      }

      const eq = line.indexOf('=');
      if (eq === -1) continue;

      const key = line.slice(0, eq).trim();
      const rawValue = line.slice(eq + 1).trim();
      if (!key) continue;
      current[key] = parseValue(rawValue);
    }

    return root;
  }

  self.TomlLite = { parse };
})();
