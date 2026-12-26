import { describe, it, expect } from 'vitest';
import { toDisplayPhone } from '@/app/lib/phone';

describe('toDisplayPhone', () => {
  it('groups a mobile number however it was saved', () => {
    for (const saved of ['+919994449535', '919994449535', '09994449535', '9994449535', '+91 99944 49535', '99944-49535']) {
      expect(toDisplayPhone(saved)).toBe('99944 49535');
    }
  });
  it('leaves toll-free and landline numbers as saved', () => {
    expect(toDisplayPhone('1800 890 9669')).toBe('1800 890 9669');
    expect(toDisplayPhone('044 2626 1234')).toBe('044 2626 1234');
  });
  it('is empty for no number', () => {
    expect(toDisplayPhone('')).toBe('');
    expect(toDisplayPhone(undefined)).toBe('');
  });
});
