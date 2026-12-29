import { getPreferenceValues } from '@raycast/api';
import { askFans, boost, run, stopBoost, typed } from './fans';

/** Stops the running boost, or starts one at the usual speed and length. */
export default () =>
  run(async () => {
    const usual = getPreferenceValues<Preferences>();
    const fans = await askFans({ action: 'status' });
    return fans === null || fans.level === null ? boost(usual.speed, typed(usual.minutes)) : stopBoost();
  });
