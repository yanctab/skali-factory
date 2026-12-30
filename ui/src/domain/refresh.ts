// How often Gitea is read anew, since it cannot say that something changed.
export const visibleInterval = 15_000;

// Needs you is also read in a hidden tab, more seldom, so that the count in the
// tab's title is true when it is seen from another tab. Nothing else is.
export const inboxInterval = (visible: boolean) => (visible ? visibleInterval : 60_000);
