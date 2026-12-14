/**
 * Table editing helpers for the visual editor. Tables are GFM tables: one
 * header row (`<thead>`) and plain cells (no line breaks inside a cell).
 */

export function tableHtml(columns = 3, rows = 2): string {
  const head = Array.from({ length: columns }, (_, i) => `<th>Columna ${i + 1}</th>`).join('');
  const row = `<tr>${'<td><br></td>'.repeat(columns)}</tr>`;
  return `<table><thead><tr>${head}</tr></thead><tbody>${row.repeat(rows)}</tbody></table>`;
}

function emptyCell(tag: 'td' | 'th'): HTMLTableCellElement {
  const cell = document.createElement(tag);
  cell.appendChild(document.createElement('br'));
  return cell;
}

export function placeCaret(cell: HTMLElement, atEnd = false): void {
  const range = document.createRange();
  range.selectNodeContents(cell);
  range.collapse(!atEnd);
  const sel = document.getSelection();
  sel?.removeAllRanges();
  sel?.addRange(range);
}

function rowsOf(table: HTMLTableElement): HTMLTableRowElement[] {
  return Array.from(table.rows);
}

function bodyOf(table: HTMLTableElement): HTMLTableSectionElement {
  return table.tBodies[0] ?? table.appendChild(document.createElement('tbody'));
}

export function addRow(cell: HTMLTableCellElement, below = true): HTMLTableRowElement {
  const row = cell.parentElement as HTMLTableRowElement;
  const table = row.closest('table') as HTMLTableElement;
  const columns = Math.max(...rowsOf(table).map((r) => r.cells.length));
  const next = document.createElement('tr');
  for (let i = 0; i < columns; i++) next.appendChild(emptyCell('td'));
  if (row.parentElement?.nodeName === 'THEAD') {
    bodyOf(table).prepend(next);
  } else if (below) {
    row.after(next);
  } else {
    row.before(next);
  }
  return next;
}

export function addColumn(cell: HTMLTableCellElement, after = true): void {
  const table = cell.closest('table') as HTMLTableElement;
  const index = cell.cellIndex;
  for (const row of rowsOf(table)) {
    const isHead = row.parentElement?.nodeName === 'THEAD';
    const created = emptyCell(isHead ? 'th' : 'td');
    if (isHead) created.textContent = `Columna ${row.cells.length + 1}`;
    const ref = row.cells[index];
    if (!ref) row.appendChild(created);
    else if (after) ref.after(created);
    else ref.before(created);
  }
}

/** Removes the cell's row (not the header). Returns a cell to move to. */
export function deleteRow(cell: HTMLTableCellElement): HTMLTableCellElement | null {
  const row = cell.parentElement as HTMLTableRowElement;
  if (row.parentElement?.nodeName === 'THEAD') return null;
  const table = row.closest('table') as HTMLTableElement;
  const index = cell.cellIndex;
  const sibling =
    (row.nextElementSibling as HTMLTableRowElement | null) ??
    (row.previousElementSibling as HTMLTableRowElement | null) ??
    table.tHead?.rows[0] ??
    null;
  row.remove();
  return sibling?.cells[Math.min(index, sibling.cells.length - 1)] ?? null;
}

/** Removes the cell's column (keeps at least one). Returns a cell to move to. */
export function deleteColumn(cell: HTMLTableCellElement): HTMLTableCellElement | null {
  const table = cell.closest('table') as HTMLTableElement;
  const row = cell.parentElement as HTMLTableRowElement;
  if (row.cells.length <= 1) return null;
  const index = cell.cellIndex;
  for (const r of rowsOf(table)) r.cells[index]?.remove();
  return row.cells[Math.min(index, row.cells.length - 1)] ?? null;
}

/**
 * Cell after / before `cell` (row-major). With `grow`, Tab in the last cell
 * adds a row.
 */
export function siblingCell(
  cell: HTMLTableCellElement,
  forward: boolean,
  grow: boolean,
): HTMLTableCellElement | null {
  const table = cell.closest('table') as HTMLTableElement;
  const cells = rowsOf(table).flatMap((r) => Array.from(r.cells));
  const at = cells.indexOf(cell);
  const next = cells[at + (forward ? 1 : -1)];
  if (next) return next;
  if (forward && grow) return addRow(cell).cells[0] ?? null;
  return null;
}

/** Cell below `cell` (adds a row when on the last one). */
export function cellBelow(cell: HTMLTableCellElement): HTMLTableCellElement | null {
  const row = cell.parentElement as HTMLTableRowElement;
  const table = row.closest('table') as HTMLTableElement;
  const rows = rowsOf(table);
  const next = rows[rows.indexOf(row) + 1] ?? addRow(cell);
  return next.cells[Math.min(cell.cellIndex, next.cells.length - 1)] ?? null;
}
