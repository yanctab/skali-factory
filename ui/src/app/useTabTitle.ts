import { useEffect } from "react";

const name = "skali-factory";

// the number of things that wait, in the tab's title, so that it is seen from
// another tab
export function useTabTitle(waiting: number) {
  useEffect(() => {
    document.title = waiting > 0 ? `(${waiting}) ${name}` : name;
    return () => {
      document.title = name;
    };
  }, [waiting]);
}
