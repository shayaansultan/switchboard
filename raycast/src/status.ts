import { environment, LaunchType, showHUD, updateCommandMetadata } from '@raycast/api';
import { askFans, summary } from './fans';

/** Keeps the fans' state beside this command in Raycast's search, and shows it when opened. */
export default async () => {
  const text = await askFans({ action: 'status' }).then(
    (fans) => summary(fans),
    (error: Error) => error.message,
  );
  await updateCommandMetadata({ subtitle: text });
  if (environment.launchType === LaunchType.UserInitiated) await showHUD(text);
};
