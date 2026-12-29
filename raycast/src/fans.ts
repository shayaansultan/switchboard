// What the Raycast commands share: asking the running Switchboard app about
// its fans over the same control socket the CLI uses, and saying the result.
// Every rule and message about a boost stays in src/shared/fans.ts.
import { execFile } from 'node:child_process';
import { setTimeout } from 'node:timers/promises';
import { promisify } from 'node:util';
import { launchCommand, LaunchType, PopToRootType, showHUD, showToast, Toast } from '@raycast/api';
import { requestApp, type AppCommand } from '../../src/app-control';
import { CliError } from '../../src/cli/output';
import { isFanLevel, isFanMinutes, NOTICE_TEXT, UNAVAILABLE_TEXT, type FanState } from '../../src/shared/fans';

type FanRequest = Omit<Extract<AppCommand, { command: 'fans' }>, 'command'>;
export type Fans = Extract<FanState, { status: 'ready' }>;

/**
 * Sends one fan request, or returns null when Switchboard is not running; macOS has the fans then,
 * since a boost never outlives the app. Throws, in words to show, when fan control is unavailable.
 */
export async function askFans(request: FanRequest): Promise<Fans | null> {
  let state: FanState;
  try {
    state = (await requestApp({ command: 'fans', ...request })) as FanState;
  } catch (error) {
    if (error instanceof CliError && error.code === 'app-unavailable') return null;
    throw error;
  }
  if (state.status === 'ready') return state;
  throw new Error(state.status === 'unavailable' ? UNAVAILABLE_TEXT[state.reason] : 'Still checking the fans.');
}

/** Starts Switchboard behind other windows, then sends the request once it answers. */
async function openAndAsk(request: FanRequest): Promise<Fans> {
  await showToast(Toast.Style.Animated, 'Opening Switchboard');
  await promisify(execFile)('/usr/bin/open', ['-gj', '-b', 'dev.shayaan.switchboard']);
  // A cold start takes a few seconds; null means the request was never sent, so asking again is safe.
  for (let tries = 0; tries < 60; tries++) {
    await setTimeout(250);
    const fans = await askFans(request);
    if (fans) return fans;
  }
  throw new Error('Switchboard did not start');
}

// A field left blank, in Raycast or its settings, is not a 0.
const whole = (text: string) => (/^\d+%?$/.test(text.trim()) ? parseInt(text, 10) : NaN);
const length = (minutes: number) => (minutes === 0 ? 'until you stop it' : `for ${minutes} min`);

/** Starts a boost from what was typed, or throws with why it did not start. Returns what to say. */
export async function boost(speed: string, minutes: string): Promise<string> {
  const level = whole(speed);
  if (!isFanLevel(level)) throw new Error('Speed is 0 to 100 in steps of 5');
  const time = whole(minutes);
  if (!isFanMinutes(time)) throw new Error('Minutes is a whole number from 0 (until you stop it) to 1440');
  const request: FanRequest = { action: 'set', level, minutes: time };
  const fans = (await askFans(request)) ?? (await openAndAsk(request));
  // The app answers with the state it observed, so a refused boost is not an error reply.
  if (fans.level !== level) throw new Error(NOTICE_TEXT[fans.notice ?? 'control-failed']);
  return `Boosting the fans to ${level}% ${length(time)}`;
}

/** Hands the fans back to macOS, or throws with why that failed. Returns what to say. */
export async function stopBoost(): Promise<string> {
  const fans = await askFans({ action: 'system' });
  if (fans && fans.level !== null) throw new Error(NOTICE_TEXT[fans.notice ?? 'helper-unavailable']);
  return 'macOS controls the fans';
}

/** One short line: the boost and its time left, or that macOS has the fans, and the CPU temperature. */
export function summary(fans: Fans | null, now = Date.now()): string {
  if (!fans) return 'macOS controls the fans · Switchboard is closed';
  const heat = fans.temperature === null ? '' : ` · ${Math.round(fans.temperature)} °C`;
  if (fans.level === null) return `macOS controls the fans${heat}`;
  const left = fans.endsAt === null ? 'until stopped' : `${Math.max(1, Math.ceil((fans.endsAt - now) / 60_000))}m left`;
  return `✓ Boosting at ${fans.level}% · ${left}${heat}`;
}

/** Runs a command's action, then shows its message, or its error while Raycast is still open. */
export async function run(action: () => Promise<string>): Promise<void> {
  try {
    const message = await action();
    // Fan Status shows the change at once; it can be turned off in Raycast's settings.
    await launchCommand({ name: 'status', type: LaunchType.Background }).catch(() => {});
    await showHUD(message, { clearRootSearch: true, popToRootType: PopToRootType.Immediate });
  } catch (error) {
    await showToast(Toast.Style.Failure, 'Fans', error instanceof Error ? error.message : String(error));
  }
}
