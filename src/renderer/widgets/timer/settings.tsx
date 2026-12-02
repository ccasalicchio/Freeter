import { CreateSettingsState, ReactComponent, SettingsEditorReactComponentProps, SettingBlock, SettingRow, SettingActions } from '@/widgets/appModules';
import { glockenspielArpeggioId, timerEndSoundFiles, timerEndSoundFilesById } from '@/widgets/timer/audio/timer-end';
import { playSvg } from '@/widgets/timer/icons';
import { useAudioFile } from '@/widgets/timer/useAudioFile';
import { useCallback } from 'react';

export interface Settings {
  /** cycle: focus time boxes alternating with breaks (a long break every few rounds) */
  mode: 'timer' | 'stopwatch' | 'cycle';
  mins: number;
  customSecs: number;
  endSound: string;
  endSoundVol: number;
  endDesktop: boolean;
  /** time boxes (minutes) offered as buttons on the widget, empty = none */
  quickPicks: number[];
  /** cycle mode: short break, long break (minutes), a long break after every N focus boxes (0 = never) */
  breakMins: number;
  longBreakMins: number;
  longBreakEvery: number;
  /** cycle mode: start the next focus box or break as soon as one ends */
  cycleAutoStart: boolean;
}

/** the time boxes offered for the widget's quick-pick buttons */
export const quickPickOptions = [5, 10, 15, 20, 25, 30, 45, 50, 60, 90, 120, 180, 240];
export const defaultQuickPicks = [15, 25, 50, 90];

/** "25m", "1h", "1h 30m" */
export function formatTimeBox(mins: number): string {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return h === 0 ? `${m}m` : m === 0 ? `${h}h` : `${h}h ${m}m`;
}

function sanitizeQuickPicks(val: unknown): number[] {
  if (!Array.isArray(val)) {
    return defaultQuickPicks;
  }
  return quickPickOptions.filter(opt => val.includes(opt));
}

const breakMinsOptions = [1, 2, 3, 4, 5, 10, 15, 20, 25, 30];
const longBreakMinsOptions = [5, 10, 15, 20, 25, 30, 45, 60];
const longBreakEveryOptions = [0, 2, 3, 4, 5, 6];

function pickNumber(val: unknown, allowed: number[], dflt: number): number {
  return typeof val === 'number' && allowed.includes(val) ? val : dflt;
}

interface SelectOption<T> {
  value: T;
  label: string;
}

const timerMinsOptions: SelectOption<number>[] = [];
for (let mins = 5; mins <= 90; mins += 5) {
  timerMinsOptions.push({
    label: mins + ' minutes',
    value: mins
  });
}

const timerCustomOptions: SelectOption<number>[] = [];
for (let secs = 0; secs <= 300; secs += 10) {
  timerCustomOptions.push({
    label: secs + ' seconds',
    value: secs
  });
}

export const endSoundOptions: SelectOption<string>[] = [
  {
    label: '(No Sound)',
    value: ''
  },
  ...timerEndSoundFiles.map(item=>({
    label: item.name,
    value: item.id
  }))
];
const endSoundValues = endSoundOptions.map(item=>item.value);
function isEndSoundValue(val: unknown): val is string {
  if (typeof val !== 'string') {
    return false;
  }

  if (endSoundValues.indexOf(val as string)>-1) {
    return true;
  }

  return false;
}
const defaultEndSound = glockenspielArpeggioId;

const endSoundVolOptions: SelectOption<number>[] = [];
for (let vol = 0; vol <= 100; vol += 10) {
  endSoundVolOptions.push({
    label: vol + '%',
    value: vol
  });
}

export const createSettingsState: CreateSettingsState<Settings> = (settings) => ({
  mode: (settings.mode === 'timer' || settings.mode === 'stopwatch' || settings.mode === 'cycle') ? settings.mode : 'timer',
  mins: typeof settings.mins === 'number' ? settings.mins : 25,
  customSecs: typeof settings.customSecs === 'number' ? settings.customSecs : 0,
  endDesktop: typeof settings.endDesktop === 'boolean' ? settings.endDesktop : true,
  endSound: isEndSoundValue(settings.endSound) ? settings.endSound : defaultEndSound,
  endSoundVol: typeof settings.endSoundVol === 'number' ? settings.endSoundVol : 70,
  quickPicks: sanitizeQuickPicks(settings.quickPicks),
  breakMins: pickNumber(settings.breakMins, breakMinsOptions, 5),
  longBreakMins: pickNumber(settings.longBreakMins, longBreakMinsOptions, 15),
  longBreakEvery: pickNumber(settings.longBreakEvery, longBreakEveryOptions, 4),
  cycleAutoStart: typeof settings.cycleAutoStart === 'boolean' ? settings.cycleAutoStart : false,
})

function SettingsEditorComp({settings, settingsApi}: SettingsEditorReactComponentProps<Settings>) {
  const {updateSettings} = settingsApi;
  const endSound = useAudioFile(timerEndSoundFilesById[settings.endSound]?.path || '', settings.endSoundVol);

  const testSoundAction = useCallback(async () => {
    endSound.play();
  }, [endSound])

  return (
    <>
      <SettingBlock
        titleForId='timer-mode'
        title='Mode'
      >
        <select id="timer-mode" value={settings.mode} onChange={e => {
          updateSettings({
            ...settings,
            mode: e.target.value as Settings['mode']
          })
        }}>
          <option value="timer">Timer (countdown)</option>
          <option value="stopwatch">Stopwatch (count up)</option>
          <option value="cycle">Work/break cycles</option>
        </select>
      </SettingBlock>

      {settings.mode !== 'stopwatch' && (
        <SettingBlock
          titleForId='timer-mins'
          title={settings.mode === 'cycle' ? 'Focus Duration' : 'Duration'}
        >
          <select id="timer-mins" value={settings.mins} onChange={e => {
            updateSettings({
              ...settings,
              mins: Number(e.target.value) || 5
            })
          }}>
            {
              timerMinsOptions.map(opt=>(
                <option key={opt.value} value={opt.value}>{opt.label}</option>
              ))
            }
          </select>
          <div style={{marginTop: 4}}>
            <label style={{fontSize: 11, color: 'var(--freeter-mutedText)'}}>
              Custom seconds:
              <select value={settings.customSecs} onChange={e => updateSettings({...settings, customSecs: Number(e.target.value)})} style={{marginLeft: 4}}>
                {timerCustomOptions.map(opt => <option key={opt.value} value={opt.value}>{opt.label}</option>)}
              </select>
            </label>
          </div>
        </SettingBlock>
      )}

      {settings.mode !== 'stopwatch' && (
        <SettingBlock
          title='Quick Time Boxes'
          moreInfo='Buttons on the widget that pick another time box before you start, without opening the settings. Uncheck all to hide them.'
        >
          <div role='group' aria-label='Quick time boxes'>
            {quickPickOptions.map(mins => (
              <label key={mins} style={{marginRight: 8, whiteSpace: 'nowrap'}}>
                <input
                  type='checkbox'
                  checked={settings.quickPicks.includes(mins)}
                  onChange={e => updateSettings({
                    ...settings,
                    quickPicks: quickPickOptions.filter(opt => opt === mins ? e.target.checked : settings.quickPicks.includes(opt))
                  })}
                />
                {' '}{formatTimeBox(mins)}
              </label>
            ))}
          </div>
        </SettingBlock>
      )}

      {settings.mode === 'cycle' && (
        <>
          <SettingBlock titleForId='timer-breakMins' title='Break Duration'>
            <select id='timer-breakMins' value={settings.breakMins} onChange={e => updateSettings({ ...settings, breakMins: Number(e.target.value) })}>
              {breakMinsOptions.map(mins => <option key={mins} value={mins}>{mins + ' minutes'}</option>)}
            </select>
          </SettingBlock>
          <SettingBlock titleForId='timer-longBreakEvery' title='Long Break'>
            <SettingRow>
              <select id='timer-longBreakEvery' value={settings.longBreakEvery} onChange={e => updateSettings({ ...settings, longBreakEvery: Number(e.target.value) })}>
                {longBreakEveryOptions.map(n => <option key={n} value={n}>{n === 0 ? 'Never' : `After every ${n} focus boxes`}</option>)}
              </select>
              {settings.longBreakEvery > 0 && (
                <select aria-label='Long break duration' value={settings.longBreakMins} onChange={e => updateSettings({ ...settings, longBreakMins: Number(e.target.value) })}>
                  {longBreakMinsOptions.map(mins => <option key={mins} value={mins}>{mins + ' minutes'}</option>)}
                </select>
              )}
            </SettingRow>
          </SettingBlock>
          <SettingBlock titleForId='timer-cycleAutoStart' title='Next Time Box'>
            <label>
              <input type='checkbox' id='timer-cycleAutoStart' checked={settings.cycleAutoStart} onChange={() => updateSettings({ ...settings, cycleAutoStart: !settings.cycleAutoStart })} />
              {' '}Start the next focus box or break automatically
            </label>
          </SettingBlock>
        </>
      )}

      <SettingBlock
        titleForId='timer-endDesktop'
        title='Desktop Notification'
      >
        <div>
          <label>
            <input type="checkbox" id="timer-endDesktop" checked={settings.endDesktop} onChange={_=>updateSettings({
              ...settings,
              endDesktop: !settings.endDesktop
            })}/>
            {' '}Show notification when timer ends
          </label>
        </div>
      </SettingBlock>

      <SettingBlock
        titleForId='timer-endSound'
        title='Play Sound When Timer Ends'
      >
        <select id="timer-endSound" value={settings.endSound} onChange={e => {
          updateSettings({
            ...settings,
            endSound: e.target.value
          })
        }}>
          {
            endSoundOptions.map(opt=>(
              <option key={opt.value} value={opt.value}>{opt.label}</option>
            ))
          }
        </select>
      </SettingBlock>

      <SettingBlock
        titleForId='timer-endSoundVol'
        title='End Sound Volume'
      >
        <SettingRow>
          <select id="timer-endSoundVol" value={settings.endSoundVol} onChange={e => {
            updateSettings({
              ...settings,
              endSoundVol: Number(e.target.value) || 80
            })
          }}>
            {
              endSoundVolOptions.map(opt=>(
                <option key={opt.value} value={opt.value}>{opt.label}</option>
              ))
            }
          </select>
          <SettingActions
            actions={[{
              id: 'TEST-SOUND',
              icon: playSvg,
              title: 'Test Sound',
              doAction: testSoundAction
            }]}
          />
        </SettingRow>
      </SettingBlock>
    </>
  )
}

export const settingsEditorComp: ReactComponent<SettingsEditorReactComponentProps<Settings>> = {
  type: 'react',
  Comp: SettingsEditorComp
}
