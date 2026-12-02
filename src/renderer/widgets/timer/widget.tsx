import { Button, ReactComponent, WidgetReactComponentProps } from '@/widgets/appModules';
import { Settings, formatTimeBox } from './settings';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import styles from './widget.module.scss';
import { useAudioFile } from '@/widgets/timer/useAudioFile';
import { timerEndSoundFilesById } from '@/widgets/timer/audio/timer-end';

function padTime(time: number) {
  return ('0' + time).slice(-2);
}

function msecsToMMSS(msecs: number) {
  const secs = Math.floor(msecs / 1000);
  const m = Math.floor(secs / 60);
  const s = Math.floor(secs - m * 60);
  return `${padTime(m)}:${padTime(s)}`;
}

/** cycle mode: what the current time box is */
type Phase = 'focus' | 'break' | 'longBreak';

/** the phase after `phase`, given how many focus boxes are done once it ends */
function nextPhase(phase: Phase, focusDoneAfter: number, longBreakEvery: number): Phase {
  if (phase !== 'focus') {
    return 'focus';
  }
  return longBreakEvery > 0 && focusDoneAfter % longBreakEvery === 0 ? 'longBreak' : 'break';
}

function WidgetComp({settings}: WidgetReactComponentProps<Settings>) {
  const [endMsecs, setEndMsecs] = useState(0);
  const [startMsecs, setStartMsecs] = useState(0);
  const [mmss, setMmss] = useState('00:00');
  const notifiedRef = useRef(false);
  /** a quick-pick time box chosen on the widget (minutes), null = the Duration setting */
  const [pickedMins, setPickedMins] = useState<number | null>(null);
  const [phase, setPhase] = useState<Phase>('focus');
  const [focusDone, setFocusDone] = useState(0);

  const isStopwatch = settings.mode === 'stopwatch';
  const isCycle = settings.mode === 'cycle';

  // a changed Duration setting wins over an earlier pick
  useEffect(() => {
    setPickedMins(null);
  }, [settings.mins, settings.customSecs]);
  // switching modes starts over
  useEffect(() => {
    setPhase('focus');
    setFocusDone(0);
    setEndMsecs(0);
    setStartMsecs(0);
  }, [settings.mode]);

  const focusMsecs = pickedMins !== null ? pickedMins * 60000 : settings.mins * 60000 + settings.customSecs * 1000;
  const phaseMsecs = useCallback((p: Phase) => {
    if (p === 'break') {
      return settings.breakMins * 60000;
    }
    if (p === 'longBreak') {
      return settings.longBreakMins * 60000;
    }
    return focusMsecs;
  }, [focusMsecs, settings.breakMins, settings.longBreakMins]);
  const totalMsecs = isStopwatch ? 0 : phaseMsecs(isCycle ? phase : 'focus');

  const endSound = useAudioFile(timerEndSoundFilesById[settings.endSound]?.path || '', settings.endSoundVol);

  const startPhase = useCallback((p: Phase) => {
    const msecs = phaseMsecs(p);
    notifiedRef.current = false;
    setEndMsecs(Date.now() + msecs + 500);
    setMmss(msecsToMMSS(msecs));
  }, [phaseMsecs]);

  const tick = useCallback(() => {
    if (isStopwatch) {
      const elapsed = Date.now() - startMsecs;
      setMmss(msecsToMMSS(elapsed));
    } else {
      const msecsLeft = endMsecs - Date.now();
      if (msecsLeft <= 0) {
        setEndMsecs(0);
        if (!notifiedRef.current) {
          notifiedRef.current = true;
          endSound.play();
          let title = 'Timer Complete';
          let body = 'Your timer has finished.';
          if (isCycle) {
            const doneAfter = phase === 'focus' ? focusDone + 1 : focusDone;
            const next = nextPhase(phase, doneAfter, settings.longBreakEvery);
            if (phase === 'focus') {
              title = 'Focus time is over';
              body = `Time for a ${next === 'longBreak' ? settings.longBreakMins : settings.breakMins}-minute ${next === 'longBreak' ? 'long ' : ''}break.`;
            } else {
              title = 'Break is over';
              body = 'Time to focus.';
            }
            setFocusDone(doneAfter);
            setPhase(next);
            if (settings.cycleAutoStart) {
              startPhase(next);
            }
          }
          if (settings.endDesktop && 'Notification' in window) {
            new Notification(title, { body });
          }
        }
      } else {
        setMmss(msecsToMMSS(msecsLeft));
      }
    }
  }, [endMsecs, endSound, isStopwatch, isCycle, startMsecs, phase, focusDone, startPhase,
    settings.endDesktop, settings.longBreakEvery, settings.longBreakMins, settings.breakMins, settings.cycleAutoStart]);

  useEffect(() => {
    if (isStopwatch) {
      if (startMsecs > 0) {
        const interval = setInterval(tick, 100);
        return () => clearInterval(interval);
      }
    } else {
      if (endMsecs > 0) {
        const interval = setInterval(tick, 1000);
        return () => clearInterval(interval);
      }
    }
    return undefined;
  }, [endMsecs, startMsecs, tick, isStopwatch]);

  const totalMmss = useMemo(() => msecsToMMSS(totalMsecs), [totalMsecs]);

  const start = useCallback(() => {
    if (isStopwatch) {
      setStartMsecs(Date.now());
      setMmss('00:00');
    } else {
      startPhase(isCycle ? phase : 'focus');
    }
  }, [isStopwatch, isCycle, phase, startPhase]);

  const reset = useCallback(() => {
    setEndMsecs(0);
    setStartMsecs(0);
    setMmss(isStopwatch ? '00:00' : msecsToMMSS(totalMsecs));
    notifiedRef.current = false;
    if (isCycle) {
      setPhase('focus');
      setFocusDone(0);
    }
  }, [isStopwatch, isCycle, totalMsecs]);

  // cycle mode: end the current focus box or break now, without its notification
  const skip = useCallback(() => {
    const doneAfter = phase === 'focus' ? focusDone + 1 : focusDone;
    const next = nextPhase(phase, doneAfter, settings.longBreakEvery);
    setEndMsecs(0);
    notifiedRef.current = false;
    setFocusDone(doneAfter);
    setPhase(next);
  }, [phase, focusDone, settings.longBreakEvery]);

  const progressPercent = useMemo(() => {
    if (isStopwatch) {
      return 0;
    }
    if (endMsecs === 0) {
      return 0;
    }
    const remaining = Math.max(0, endMsecs - Date.now());
    return ((totalMsecs - remaining) / totalMsecs) * 100;
  }, [endMsecs, totalMsecs, isStopwatch]);

  const isRunning = isStopwatch ? startMsecs > 0 : endMsecs > 0;
  const showPicks = !isStopwatch && !isRunning && phase === 'focus' && settings.quickPicks.length > 0;
  const currentFocusMins = pickedMins ?? (settings.customSecs === 0 ? settings.mins : null);

  let phaseLabel = '';
  if (isCycle) {
    if (phase === 'focus') {
      const round = settings.longBreakEvery > 0 ? (focusDone % settings.longBreakEvery) + 1 : focusDone + 1;
      phaseLabel = settings.longBreakEvery > 0 ? `Focus ${round}/${settings.longBreakEvery}` : `Focus ${round}`;
    } else {
      phaseLabel = phase === 'longBreak' ? 'Long break' : 'Break';
    }
  }

  return (
    <div className={styles['timer-screen']}>
      {isCycle && <div className={styles['timer-phase']} data-testid='timer-phase'>{phaseLabel}</div>}
      <svg className={styles['progress-ring']} viewBox="0 0 100 100">
        <circle className={styles['progress-ring-bg']} cx="50" cy="50" r="45" />
        {!isStopwatch && (
          <circle
            className={styles['progress-ring-fill']}
            cx="50" cy="50" r="45"
            style={{
              strokeDasharray: `${2 * Math.PI * 45}`,
              strokeDashoffset: `${2 * Math.PI * 45 * (1 - progressPercent / 100)}`,
            }}
          />
        )}
      </svg>
      <div className={styles['timer-mmss']}>{isRunning ? mmss : totalMmss}</div>
      {!isRunning && (
        <Button onClick={start} caption='Start' size='Fill' className={styles['timer-button']} />
      )}
      {isRunning && (
        <Button caption='Reset' onClick={reset} size='M' />
      )}
      {isCycle && (isRunning || phase !== 'focus') && (
        <button type='button' className={styles['timer-skip']} onClick={skip}>
          {phase === 'focus' ? 'Skip to break' : 'Skip break'}
        </button>
      )}
      {showPicks && (
        <div className={styles['timer-picks']} role='group' aria-label='Time box'>
          {settings.quickPicks.map(mins => (
            <button
              key={mins}
              type='button'
              className={styles['timer-pick']}
              aria-pressed={currentFocusMins === mins}
              title={`${mins} minutes`}
              onClick={() => setPickedMins(mins)}
            >{formatTimeBox(mins)}</button>
          ))}
        </div>
      )}
    </div>
  );
}

export const widgetComp: ReactComponent<WidgetReactComponentProps<Settings>> = {
  type: 'react',
  Comp: WidgetComp
}
