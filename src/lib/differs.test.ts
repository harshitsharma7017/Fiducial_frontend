import { expect, it } from 'vitest';
import { differs } from './differs';

it('shades only a real change from the existing policy', () => {
  expect(differs('Rs. 1 Cr', 'Rs. 2 Cr')).toBe(true);
  expect(differs(null, 'Covered')).toBe(true);
  expect(differs('Covered', null)).toBe(true);
  expect(differs('Worldwide  excl. USA', 'worldwide excl. usa')).toBe(false);
  expect(differs('Rs. 1 Cr', 'As per expiring policy')).toBe(false);
  expect(differs(null, '')).toBe(false);
});
