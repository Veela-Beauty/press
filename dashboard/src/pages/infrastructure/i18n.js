// The Press dashboard has no translation plugin yet. Every new string on the Infrastructure page goes through this one
// function, so the day a translation table is loaded (window.__messages, Frappe's own name) nothing else changes.
// {0}, {1} are filled from args, as in Frappe's __().
export function __(text, args = []) {
  const table = (typeof window !== 'undefined' && window.__messages) || {};
  return String(table[text] || text).replace(/\{(\d+)\}/g, (_, i) => (args[i] === undefined ? '' : String(args[i])));
}
