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
import { duration } from '../../src/shared/time';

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

/** Closes Raycast and says what is happening; the command runs on, since stopped fans take seconds to start. */
const announce = (text: string) => showHUD(text, { clearRootSearch: true, popToRootType: PopToRootType.Immediate });

/** Starts Switchboard in the menu bar without its window, then sends the request once it answers. */
async function openAndAsk(request: FanRequest): Promise<Fans> {
  await showHUD('Opening Switchboard…');
  await promisify(execFile)('/usr/bin/open', ['-gj', '-b', 'dev.shayaan.switchboard', '--args', '--hidden']);
  // A cold start takes a few seconds; null means the request was never sent, so asking again is safe.
  for (let tries = 0; tries < 60; tries++) {
    await setTimeout(250);
    const fans = await askFans(request);
    if (fans) return fans;
  }
  throw new Error('Switchboard did not start');
}

/** A typed number, or NaN; a field left blank, in Raycast or its settings, is not a 0. */
export const typed = (text: string) => (/^\d+(\.\d+)?$/.test(text.trim()) ? Number(text) : NaN);

/** Starts a boost from a typed speed, or throws with why it did not start. Returns what to say. */
export async function boost(speed: string, minutes: number): Promise<string> {
  const level = typed(speed.replace('%', ''));
  if (!isFanLevel(level)) throw new Error('Speed is 0 to 100 in steps of 5');
  if (!isFanMinutes(minutes)) throw new Error('Time is whole minutes, up to 24 hours');
  const request: FanRequest = { action: 'set', level, minutes };
  await announce(`Starting the fans at ${level}%…`);
  const fans = (await askFans(request)) ?? (await openAndAsk(request));
  // The app answers with the state it observed, so a refused boost is not an error reply.
  if (fans.level !== level) throw new Error(NOTICE_TEXT[fans.notice ?? 'control-failed']);
  return `Boosting the fans to ${level}% ${minutes === 0 ? 'until you stop it' : `for ${duration(minutes * 60_000)}`}`;
}

/** Hands the fans back to macOS, or throws with why that failed. Returns what to say. */
export async function stopBoost(): Promise<string> {
  await announce('Stopping the fan boost…');
  const fans = await askFans({ action: 'system' });
  if (fans && fans.level !== null) throw new Error(NOTICE_TEXT[fans.notice ?? 'helper-unavailable']);
  return 'macOS controls the fans';
}

/** One short line: the boost and its time left, or that macOS has the fans, and the CPU temperature. */
export function summary(fans: Fans | null, now = Date.now()): string {
  if (!fans) return 'macOS controls the fans · Switchboard is closed';
  const heat = fans.temperature === null ? '' : ` · ${Math.round(fans.temperature)} °C`;
  if (fans.level === null) return `macOS controls the fans${heat}`;
  const left =
    fans.endsAt === null
      ? 'until stopped'
      : `${duration(Math.max(1, Math.ceil((fans.endsAt - now) / 60_000)) * 60_000)} left`;
  return `✓ Boosting at ${fans.level}% · ${left}${heat}`;
}

/** Runs a command's action, then shows its message or its error. */
export async function run(action: () => Promise<string>): Promise<void> {
  try {
    await showHUD(await action());
    // Fan Status shows the change at once; it can be turned off in Raycast's settings.
    await launchCommand({ name: 'status', type: LaunchType.Background }).catch(() => {});
  } catch (error) {
    // Raycast shows a toast as a HUD once its window is closed, so the reason is the title.
    await showToast(Toast.Style.Failure, error instanceof Error ? error.message : String(error));
  }
}
