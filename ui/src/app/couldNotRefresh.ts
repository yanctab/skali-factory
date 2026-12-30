import { day } from "./day";

// What is said above content that could not be read anew: when it was read, in
// local time, with the day when that was not today.
export function couldNotRefresh(readAt: number, error: Error, now = Date.now()) {
  const read = new Date(readAt);
  const time = read.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  const today = read.toDateString() === new Date(now).toDateString();
  const when = today ? `at ${time}` : `on ${day(read.toISOString())} at ${time}`;
  return `Could not refresh, showing what was read ${when}: ${error.message}`;
}
