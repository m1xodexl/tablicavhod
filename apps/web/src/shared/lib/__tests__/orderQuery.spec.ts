import { expect, it } from 'vitest';
import { headers, queryText } from '../orderQuery';
it('копирует все страницы в 28 колонок, разделяет текст и числа', () => {
  const cells = Array<string | number | null>(28).fill(null);
  cells[0] = '17.12.2026';
  cells[5] = '=1+1';
  cells[6] = 'тест\nисточник';
  cells[13] = -300;
  cells[14] = 12.332;
  const rows = Array(105).fill({ cells, orderId: '1', missing: false });
  const lines = queryText(rows, true).split('\n');
  expect(lines).toHaveLength(106);
  expect(lines[0]!.split('\t')).toEqual(headers);
  expect(lines[105]!.split('\t')).toHaveLength(28);
  expect(lines[1]).toContain("'=1+1\tтест источник");
  expect(lines[1]).toContain('-300\t12,332');
  expect(queryText(rows, false).split('\n')).toEqual(lines.slice(1));
});
