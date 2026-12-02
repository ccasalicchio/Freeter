/*
 * Copyright: (c) 2026, Freeter contributors
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { widgetComp } from '@/widgets/timer/widget'
import { act, screen } from '@testing-library/react';
import { setupWidgetSut } from '@tests/widgets/setupSut'
import { fixtureSettings } from './fixtures';

jest.useFakeTimers()

/** the Start button, after checking the display shows the time box it starts */
function startButton(mmss: string) {
  expect(screen.getByText(mmss)).toBeInTheDocument();
  return screen.getByRole('button', { name: 'Start' });
}

const notifications: { title: string; body?: string }[] = [];
class FakeNotification {
  constructor(title: string, opts?: { body?: string }) {
    notifications.push({ title, body: opts?.body });
  }
}

beforeEach(() => {
  notifications.length = 0;
  (window as unknown as { Notification: unknown }).Notification = FakeNotification;
});
afterEach(() => {
  delete (window as unknown as { Notification?: unknown }).Notification;
});

describe('Timer Widget: quick time boxes', () => {
  it('shows a button per quick time box and none when the list is empty', () => {
    const { comp } = setupWidgetSut(widgetComp, fixtureSettings({ quickPicks: [15, 25, 90, 120] }));
    const group = screen.getByRole('group', { name: 'Time box' });
    expect(Array.from(group.querySelectorAll('button')).map(b => b.textContent)).toEqual(['15m', '25m', '1h 30m', '2h']);
    expect(screen.getByRole('button', { name: '25m' })).toHaveAttribute('aria-pressed', 'true');
    comp.unmount();

    setupWidgetSut(widgetComp, fixtureSettings({ quickPicks: [] }));
    expect(screen.queryByRole('group', { name: 'Time box' })).not.toBeInTheDocument();
  })

  it('starts the picked time box, and hides the picks while running', async () => {
    const { userEvent } = setupWidgetSut(widgetComp, fixtureSettings({ mins: 25, quickPicks: [15, 25, 50] }));
    const user = userEvent.setup({ delay: null });

    await user.click(screen.getByRole('button', { name: '50m' }));
    expect(screen.getByRole('button', { name: '50m' })).toHaveAttribute('aria-pressed', 'true');
    await user.click(startButton('50:00'));
    expect(screen.queryByRole('group', { name: 'Time box' })).not.toBeInTheDocument();

    act(() => jest.advanceTimersByTime(5000));
    expect(screen.getByText('49:55')).toBeInTheDocument();
  })

  it('does not show picks in stopwatch mode', () => {
    setupWidgetSut(widgetComp, fixtureSettings({ mode: 'stopwatch', quickPicks: [15, 25] }));
    expect(screen.queryByRole('group', { name: 'Time box' })).not.toBeInTheDocument();
  })
})

describe('Timer Widget: work/break cycles', () => {
  it('goes focus, break, focus, and a long break after every N focus boxes, with notifications', async () => {
    const { userEvent } = setupWidgetSut(widgetComp, fixtureSettings({
      mode: 'cycle', mins: 25, breakMins: 5, longBreakMins: 15, longBreakEvery: 2
    }));
    const user = userEvent.setup({ delay: null });
    const phase = () => screen.getByTestId('timer-phase');

    expect(phase()).toHaveTextContent('Focus 1/2');
    await user.click(startButton('25:00'));
    act(() => jest.advanceTimersByTime(26 * 60000));
    expect(phase()).toHaveTextContent('Break');
    expect(notifications).toEqual([{ title: 'Focus time is over', body: 'Time for a 5-minute break.' }]);

    // not auto-started: the break waits for Start
    await user.click(startButton('05:00'));
    act(() => jest.advanceTimersByTime(6 * 60000));
    expect(phase()).toHaveTextContent('Focus 2/2');
    expect(notifications[1]).toEqual({ title: 'Break is over', body: 'Time to focus.' });

    await user.click(startButton('25:00'));
    act(() => jest.advanceTimersByTime(26 * 60000));
    expect(phase()).toHaveTextContent('Long break');
    expect(notifications[2]).toEqual({ title: 'Focus time is over', body: 'Time for a 15-minute long break.' });
    startButton('15:00');
  })

  it('starts the next time box by itself when auto-start is on', async () => {
    const { userEvent } = setupWidgetSut(widgetComp, fixtureSettings({
      mode: 'cycle', mins: 25, breakMins: 5, longBreakEvery: 0, cycleAutoStart: true
    }));
    const user = userEvent.setup({ delay: null });

    await user.click(startButton('25:00'));
    act(() => jest.advanceTimersByTime(26 * 60000));
    expect(screen.getByTestId('timer-phase')).toHaveTextContent('Break');
    expect(screen.getByRole('button', { name: /reset/i })).toBeInTheDocument();
    act(() => jest.advanceTimersByTime(60000));
    expect(screen.getByText(/^0[34]:\d\d$/)).toBeInTheDocument(); // the break is counting down
  })

  it('skips to the break and back, and Reset starts the cycle over', async () => {
    const { userEvent } = setupWidgetSut(widgetComp, fixtureSettings({ mode: 'cycle', mins: 25, longBreakEvery: 4, quickPicks: [50] }));
    const user = userEvent.setup({ delay: null });
    const phase = () => screen.getByTestId('timer-phase');

    await user.click(startButton('25:00'));
    await user.click(screen.getByRole('button', { name: 'Skip to break' }));
    expect(phase()).toHaveTextContent('Break');
    expect(screen.queryByRole('group', { name: 'Time box' })).not.toBeInTheDocument();
    expect(notifications).toEqual([]);

    await user.click(screen.getByRole('button', { name: 'Skip break' }));
    expect(phase()).toHaveTextContent('Focus 2/4');
    await user.click(screen.getByRole('button', { name: '50m' }));
    await user.click(startButton('50:00'));
    await user.click(screen.getByRole('button', { name: /reset/i }));
    expect(phase()).toHaveTextContent('Focus 1/4');
  })
})
