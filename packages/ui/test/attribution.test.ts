import { describe, expect, it } from 'vitest';
import { FAN_CONTENT_NOTICE } from '../src/attribution.ts';
import attributionMd from '../../../ATTRIBUTION.md?raw';
import readme from '../../../README.md?raw';

// The Fan Content Policy asks for this sentence word for word, with the title filled in.
const POLICY_NOTICE =
  'Bulk Brew is unofficial Fan Content permitted under the Fan Content Policy. Not approved/endorsed by Wizards. Portions of the materials used are property of Wizards of the Coast. ©Wizards of the Coast LLC.';

describe('the Fan Content notice', () => {
  it('is the policy sentence exactly, in the app and both documents', () => {
    expect(FAN_CONTENT_NOTICE).toBe(POLICY_NOTICE);
    expect(attributionMd).toContain(POLICY_NOTICE);
    expect(readme).toContain(POLICY_NOTICE);
  });
});
