import { getPreferenceValues } from '@raycast/api';
import { askFans, boost, run, stopBoost } from './fans';

/** Stops the running boost, or starts one at the usual speed and length. */
export default () =>
  run(async () => {
    const usual = getPreferenceValues<Preferences>();
    const fans = await askFans({ action: 'status' });
    return fans === null || fans.level === null ? boost(usual.speed, usual.minutes) : stopBoost();
  });
