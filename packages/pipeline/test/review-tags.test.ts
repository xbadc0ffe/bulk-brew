// The review's `tags` arm: theme jobs back on their tag and text rules, by
// style, by side, or all at once (algos/tags.ts).
import { describe, expect, it } from 'vitest';
import type { ThemeRulesFile } from '@bulk-brew/core';
import { rulesOnTags, tagsStyles } from '../src/review/algos/tags.ts';

const RULE = { job: 'old', weight: 1, anyTags: ['x'] };
const LABEL = { job: 'new', weight: 1, labels: [{ anyLabels: ['token-maker'] }] };
const RULES: ThemeRulesFile = {
  version: 't',
  styles: {
    tokens: {
      resource: 'tokens',
      setup: [RULE],
      payoff: [RULE],
      labels: {
        setup: [LABEL],
        payoff: [LABEL],
        exclude: [{ job: 'no', labels: [{ anyLabels: ['sweeper'] }] }],
      },
    },
    mill: { resource: 'mill', setup: [RULE], payoff: [RULE] },
  },
  tribes: { resource: 'tribe', setup: [RULE], payoff: [RULE], labels: { setup: [LABEL] } },
};

describe('the tags arm', () => {
  it('reads the styles and sides to take back from the environment, every one by default', () => {
    expect(tagsStyles(undefined)).toBe('all');
    expect(tagsStyles(' ')).toBe('all');
    expect(tagsStyles('tokens, aristocrats.payoff,tokens')).toEqual([
      'aristocrats.payoff',
      'tokens',
    ]);
    expect(tagsStyles('tokens,all')).toBe('all');
  });

  it('leaves out every label rule for all, the tribe template included', () => {
    const out = rulesOnTags(RULES, 'all');
    expect(out.styles.tokens!.labels).toBeUndefined();
    expect(out.tribes!.labels).toBeUndefined();
    expect(out.styles.tokens!.setup).toEqual([RULE]);
    expect(out.styles.mill).toBe(RULES.styles.mill);
  });

  it('takes back one side and keeps the other with the exclusions', () => {
    const out = rulesOnTags(RULES, ['tokens.payoff']);
    expect(out.styles.tokens!.labels).toEqual({
      setup: [LABEL],
      exclude: RULES.styles.tokens!.labels!.exclude,
    });
    expect(out.tribes).toBe(RULES.tribes);
    // Exclusions alone give no job, so a block with no side left goes whole.
    expect(
      rulesOnTags(RULES, ['tokens.payoff', 'tokens.setup']).styles.tokens!.labels,
    ).toBeUndefined();
    expect(rulesOnTags(RULES, ['tribes']).tribes!.labels).toBeUndefined();
    expect(rulesOnTags(RULES, ['tribes']).styles.tokens).toBe(RULES.styles.tokens);
  });
});
