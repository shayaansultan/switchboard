import { run, stopBoost } from './fans';

/** Hands the fans back to macOS. */
export default () => run(stopBoost);
