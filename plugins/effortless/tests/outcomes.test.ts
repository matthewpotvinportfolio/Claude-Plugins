import { expect, test } from 'claude-code/testing'
import { isAppNotice } from '../hooks/outcomes.ts'

test('messages the app sends are not logged as typed', () => {
  expect(isAppNotice('<system-reminder> The session "x" you started finished a turn.</system-reminder>')).toBe(true)
  expect(isAppNotice('<system-reminder> cut off')).toBe(true)
  expect(isAppNotice('<side-sessions-event>done</side-sessions-event>')).toBe(true)
  expect(isAppNotice('<task-notification>done</task-notification>')).toBe(true)
  expect(isAppNotice('<system-reminder>note</system-reminder>\nfix the log')).toBe(false)
  expect(isAppNotice('what is a system-reminder?')).toBe(false)
})
