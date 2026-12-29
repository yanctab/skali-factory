import type { Status } from "../domain/status";

// how far along a stage is, and its colour
const rings: Record<Status, { filled: number; colour: string }> = {
  open: { filled: 0, colour: "text-queued" },
  working: { filled: 40, colour: "text-building" },
  review: { filled: 60, colour: "text-needs-you" },
  "to-test": { filled: 80, colour: "text-testing" },
  done: { filled: 100, colour: "text-shipped" },
};

// The one icon of a stage. It always comes with the stage's name.
export function StatusRing({ status }: { status: Status }) {
  const { filled, colour } = rings[status];
  return (
    <svg aria-hidden="true" viewBox="0 0 16 16" className={`size-4 flex-none ${colour}`}>
      <circle cx="8" cy="8" r="6.5" fill="none" stroke="currentColor" strokeWidth="1.6" />
      {/* a stroke as wide as its circle is across fills it, as a pie */}
      <circle
        cx="8"
        cy="8"
        r="2.25"
        fill="none"
        stroke="currentColor"
        strokeWidth="4.5"
        pathLength="100"
        strokeDasharray={`${filled} 100`}
        transform="rotate(-90 8 8)"
      />
    </svg>
  );
}
