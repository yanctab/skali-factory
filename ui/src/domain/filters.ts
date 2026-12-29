import type { Story, StoryType } from "./stories";

// a filter that is not set keeps every story
export type Filters = { feature?: number; repo?: string; type?: StoryType };

export function filterStories(stories: Story[], { feature, repo, type }: Filters): Story[] {
  return stories.filter(
    (story) =>
      (feature === undefined || story.feature?.id === feature) &&
      (repo === undefined || story.repo === repo) &&
      (type === undefined || story.type === type),
  );
}
