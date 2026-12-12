import type { StoryGraph } from "../storyGraph";

/**
 * Hands a decision its snapshot of the domain story, built afresh on every
 * call from the elements the canvas holds, so a command handler asks once per
 * command (ADR ARC-7). Implemented in infrastructure and injected as
 * `domainStoryGraph`.
 */
export interface StoryGraphPort {
    storyGraph(): StoryGraph;
}
