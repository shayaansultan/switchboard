import { getPreferenceValues } from '@raycast/api';
import { boost, run } from './fans';

/** Boosts to the typed speed and minutes; an empty field takes the usual one from the preferences. */
export default (props: { arguments: Arguments.Boost }) => {
  const usual = getPreferenceValues<Preferences>();
  const { speed, minutes } = props.arguments;
  return run(() => boost(speed || usual.speed, minutes || usual.minutes));
};
