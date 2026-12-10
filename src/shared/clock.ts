/**
 * One local-calendar clock for everything that depends on "today".
 *
 * Daily Documents, Stream headers, the Focus rail's buckets and the midnight
 * timer all read the same seam. Production passes the system clock; tests pass
 * a controllable one so a UTC+14 morning does not have to be waited for.
 */

import { formatCalendarDay } from './filename'

export interface Clock {
  /** The current instant in the writer's local zone. */
  now: () => Date
  /** The local calendar day as `YYYY-MM-DD`. */
  today: () => string
}

export interface TestClock extends Clock {
  /** Jump to an instant, keeping the same controllable clock. */
  set: (now: Date) => void
  /** Move forward (or back) by a number of milliseconds. */
  advance: (milliseconds: number) => void
}

export function createClock(read: () => number = Date.now): Clock {
  const now = (): Date => new Date(read())
  return {
    now,
    today: () => formatCalendarDay(now())
  }
}

/** A clock whose instant only moves when a test says so. */
export function createTestClock(initial: Date = new Date()): TestClock {
  let current = initial.getTime()
  const now = (): Date => new Date(current)

  return {
    now,
    today: () => formatCalendarDay(now()),
    set(next) {
      current = next.getTime()
    },
    advance(milliseconds) {
      current += milliseconds
    }
  }
}

/** The first instant of the next local calendar day. */
export function nextLocalMidnight(now: Date): Date {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)
}

/**
 * How long a midnight timer should wait. Built from local calendar components,
 * so a daylight-saving day and a UTC+14 morning both land on local midnight.
 */
export function millisecondsUntilNextLocalMidnight(now: Date): number {
  return Math.max(1, nextLocalMidnight(now).getTime() - now.getTime())
}
