import type { Category, Priority } from '../types/models';

export type SuggestionSource = 'financial' | 'milestone' | 'medium' | 'default';

export interface PrioritySuggestion {
  priority: Priority;
  category: Category;
  matchedKeyword: string | null;
  source: SuggestionSource;
  /** Short explanation shown in the task editor. */
  reason: string;
}

interface KeywordRule {
  keyword: string;
  priority: Priority;
  category: Category;
  source: SuggestionSource;
}

/**
 * High-priority money and life-admin terms. These map to Bills & Finance,
 * except the personal-document and health terms, which map to Personal.
 */
const FINANCIAL_KEYWORDS: { keyword: string; category: Category }[] = [
  { keyword: 'credit card', category: 'bills' },
  { keyword: 'loan', category: 'bills' },
  { keyword: 'mortgage', category: 'bills' },
  { keyword: 'rent', category: 'bills' },
  { keyword: 'tax', category: 'bills' },
  { keyword: 'bill', category: 'bills' },
  { keyword: 'insurance', category: 'bills' },
  { keyword: 'payment', category: 'bills' },
  { keyword: 'due', category: 'bills' },
  { keyword: 'deadline', category: 'bills' },
  { keyword: 'passport', category: 'personal' },
  { keyword: 'visa', category: 'personal' },
  { keyword: 'medical', category: 'personal' },
  { keyword: 'pick up', category: 'personal' },
  { keyword: 'pickup', category: 'personal' },
  { keyword: 'medicine', category: 'personal' },
  { keyword: 'medication', category: 'personal' },
  { keyword: 'pill', category: 'personal' },
  { keyword: 'dose', category: 'personal' },
];

const MILESTONE_KEYWORDS = ['birthday', 'anniversary', 'wedding'];

const MEDIUM_KEYWORDS = ['appointment', 'renewal', 'grocery', 'order', 'meeting', 'call'];

const RULES: KeywordRule[] = [
  ...FINANCIAL_KEYWORDS.map(
    (entry): KeywordRule => ({
      keyword: entry.keyword,
      priority: 'high',
      category: entry.category,
      source: 'financial',
    }),
  ),
  ...MILESTONE_KEYWORDS.map(
    (keyword): KeywordRule => ({
      keyword,
      priority: 'high',
      category: 'birthdays',
      source: 'milestone',
    }),
  ),
  ...MEDIUM_KEYWORDS.map(
    (keyword): KeywordRule => ({
      keyword,
      priority: 'medium',
      category: 'personal',
      source: 'medium',
    }),
  ),
];

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Build a word-boundary pattern that accepts simple plurals:
 * bill -> bills, tax -> taxes, anniversary -> anniversaries.
 * It never matches inside a different word (call does not match recall).
 */
function keywordPattern(keyword: string): RegExp {
  const words = keyword.toLowerCase().split(/\s+/);
  const parts = words.map((word, index) => {
    if (index < words.length - 1) return escapeRegex(word);
    if (word.endsWith('y')) {
      // birthday -> birthdays, anniversary -> anniversaries
      return `${escapeRegex(word.slice(0, -1))}(?:y|ies)s?`;
    }
    return `${escapeRegex(word)}(?:s|es)?`;
  });
  return new RegExp(`\\b${parts.join('\\s+')}\\b`, 'i');
}

const COMPILED_RULES = RULES.map((rule) => ({
  ...rule,
  pattern: keywordPattern(rule.keyword),
}));

/**
 * On-device keyword rule engine. No network, no model, no state.
 * Earlier rules win, so high-priority money terms beat milestone terms.
 */
export function detectPriority(title: string): PrioritySuggestion {
  const text = title.trim();
  if (text.length > 0) {
    for (const rule of COMPILED_RULES) {
      const match = rule.pattern.exec(text);
      if (match) {
        return {
          priority: rule.priority,
          category: rule.category,
          matchedKeyword: rule.keyword,
          source: rule.source,
          reason: `Matched “${match[0]}”`,
        };
      }
    }
  }

  return {
    priority: 'low',
    category: 'personal',
    matchedKeyword: null,
    source: 'default',
    reason: 'No urgent keyword found',
  };
}
