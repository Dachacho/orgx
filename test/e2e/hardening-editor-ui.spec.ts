import { test } from './support'

/*
 * Track C (#20) E2E regressions.
 *
 * One worker owns each block, so the file merges without conflicts. Fill only
 * your block; keep the block titles stable.
 *
 *   A — hidden-property guards: Delete over a collapsed deadline/closed line,
 *       mid-block Backspace, IME Enter/Escape in the deadline input.
 *   B — overlay keyboard safety: panel padding click then Esc/arrows, Esc
 *       during an in-flight Quick Capture write, IME Enter in Quick Capture.
 *   C — draft and title safety: ⌘⇧N then ⌘K then Esc creates no Untitled.md,
 *       IME Enter/Escape in the Inline Title.
 */

test.describe('hidden property guards', () => {})

test.describe('overlay keyboard safety', () => {})

test.describe('draft and title safety', () => {})
