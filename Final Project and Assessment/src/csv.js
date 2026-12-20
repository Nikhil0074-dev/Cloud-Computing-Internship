'use strict';

// Spreadsheet programs run a cell as a formula if it starts with = + - @ (CSV injection).
// A leading apostrophe makes Excel and Sheets treat the cell as plain text.
function safeCell(value) {
  if (value === null || value === undefined) return '';
  let s = String(value);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  if (/[",\n\r]/.test(s)) s = `"${s.replace(/"/g, '""')}"`;
  return s;
}

function toCsv(rows, columns) {
  const header = columns.map((c) => c.header).join(',');
  const lines = rows.map((r) => columns.map((c) => safeCell(r[c.key])).join(','));
  return [header, ...lines].join('\r\n') + '\r\n';
}

module.exports = { toCsv, safeCell };
