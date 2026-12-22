import { describe, expect, test } from 'bun:test';

import { detectPriority } from '../priority';
import { validatePin } from '../pin';

describe('smart priority detection', () => {
  test('high-priority finance keywords map to Bills & Finance', () => {
    for (const [title, keyword] of [
      ['Pay credit card bill', 'credit card'],
      ['Mortgage payment due', 'mortgage'],
      ['Send rent', 'rent'],
      ['File taxes', 'tax'],
      ['Car insurance renewal', 'insurance'],
      ['Loan instalment', 'loan'],
      ['Project deadline', 'deadline'],
      ['Pay the bills', 'bill'],
    ] as const) {
      const result = detectPriority(title);
      expect(result.priority).toBe('high');
      expect(result.category).toBe('bills');
      expect(result.matchedKeyword).toBe(keyword);
      expect(result.source).toBe('financial');
    }
  });

  test('personal high-priority terms stay Personal', () => {
    expect(detectPriority('Renew passport')).toMatchObject({
      priority: 'high',
      category: 'personal',
      matchedKeyword: 'passport',
    });
    expect(detectPriority('Visa application')).toMatchObject({
      priority: 'high',
      category: 'personal',
      matchedKeyword: 'visa',
    });
    expect(detectPriority('Book medical checkup')).toMatchObject({
      priority: 'high',
      category: 'personal',
      matchedKeyword: 'medical',
    });
  });

  test('pickup and medicine terms are high priority in Personal', () => {
    expect(detectPriority('Pick up child from school early')).toMatchObject({
      priority: 'high',
      category: 'personal',
      matchedKeyword: 'pick up',
    });
    expect(detectPriority('Take pills')).toMatchObject({
      priority: 'high',
      category: 'personal',
      matchedKeyword: 'pill',
    });
    expect(detectPriority('Morning dose')).toMatchObject({
      priority: 'high',
      category: 'personal',
      matchedKeyword: 'dose',
    });
  });

  test('milestones are high priority in Birthdays & Anniversaries', () => {
    expect(detectPriority("Mom's birthday")).toMatchObject({
      priority: 'high',
      category: 'birthdays',
      matchedKeyword: 'birthday',
      source: 'milestone',
    });
    expect(detectPriority('Wedding anniversary dinner')).toMatchObject({
      priority: 'high',
      category: 'birthdays',
      matchedKeyword: 'anniversary',
    });
    expect(detectPriority('Our wedding photos')).toMatchObject({
      priority: 'high',
      category: 'birthdays',
      matchedKeyword: 'wedding',
    });
    expect(detectPriority('Team anniversaries')).toMatchObject({
      priority: 'high',
      matchedKeyword: 'anniversary',
    });
  });

  test('medium keywords map to Medium and Personal', () => {
    for (const title of [
      'Dentist appointment',
      'Gym membership renewal',
      'Buy groceries',
      'Track my order',
      'Team meeting',
      'Call the plumber',
      'Water the plants then call mom',
      'Recall the meeting notes',
    ]) {
      const result = detectPriority(title);
      expect(result.priority).toBe('medium');
      expect(result.category).toBe('personal');
    }
  });

  test('unknown or empty titles default to Low and Personal', () => {
    expect(detectPriority('Read a book')).toEqual({
      priority: 'low',
      category: 'personal',
      matchedKeyword: null,
      source: 'default',
      reason: 'No urgent keyword found',
    });
    expect(detectPriority('   ')).toMatchObject({ priority: 'low', category: 'personal' });
    expect(detectPriority('Fix billboard')).toMatchObject({ priority: 'low', matchedKeyword: null });
    expect(detectPriority('Recall the vote')).toMatchObject({ priority: 'low' });
  });

  test('keywords are case-insensitive and tolerate simple plurals', () => {
    expect(detectPriority('CREDIT CARD payment')).toMatchObject({
      priority: 'high',
      matchedKeyword: 'credit card',
    });
    expect(detectPriority('Two birthdays this week')).toMatchObject({
      priority: 'high',
      matchedKeyword: 'birthday',
    });
  });
});

describe('master PIN validation', () => {
  test('requires 6 to 12 digits', () => {
    expect(validatePin('12345').valid).toBe(false);
    expect(validatePin('12345a').valid).toBe(false);
    expect(validatePin('1234567890123').valid).toBe(false);
    expect(validatePin('482913').valid).toBe(true);
    expect(validatePin('48291370').strength).toBe('strong');
  });

  test('warns about guessable PINs without rejecting them', () => {
    const sequential = validatePin('123456');
    expect(sequential.valid).toBe(true);
    expect(sequential.message).toContain('easy to guess');
    const repeated = validatePin('777777');
    expect(repeated.valid).toBe(true);
    expect(repeated.message).toContain('easy to guess');
  });
});
