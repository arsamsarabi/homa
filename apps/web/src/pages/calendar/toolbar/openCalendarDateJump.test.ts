import { expect, test } from 'bun:test';
import { bindCalendarDateJump, openCalendarDateJump } from './openCalendarDateJump';
import { bindCalendarNewEvent, openCalendarNewEvent } from './openCalendarNewEvent';

test('a date jump requested before the toolbar mounts opens when it binds', () => {
  let opened = 0;
  openCalendarDateJump();
  const stop = bindCalendarDateJump((): void => {
    opened += 1;
  });
  expect(opened).toBe(1);
  stop();
});

test('a new event requested before the calendar mounts opens when it binds', () => {
  let opened = 0;
  openCalendarNewEvent();
  const stop = bindCalendarNewEvent((): void => {
    opened += 1;
  });
  expect(opened).toBe(1);
  stop();
});
