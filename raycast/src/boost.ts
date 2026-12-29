import { getPreferenceValues } from '@raycast/api';
import { boost, run, typed } from './fans';

/** Boosts for the typed hours and minutes at the typed speed; what is left empty comes from the preferences. */
export default (props: { arguments: Arguments.Boost }) => {
  const usual = getPreferenceValues<Preferences>();
  const { hours, minutes, speed } = props.arguments;
  const time = hours || minutes ? typed(hours || '0') * 60 + typed(minutes || '0') : typed(usual.minutes);
  return run(() => boost(speed || usual.speed, time));
};
