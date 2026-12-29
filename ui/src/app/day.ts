const format = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
});

// a day in words, such as 29 Dec 2026
export const day = (at: string) => format.format(new Date(at));
