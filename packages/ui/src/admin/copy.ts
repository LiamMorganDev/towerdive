/** Empty and error copy ("Cheeky everywhere", decision 19). Errors still say what failed. */
export const COPY = {
  overview: {
    empty: 'No new faces this month. Time to share the link?',
    error: 'Overview tripped on a ward. Try again.',
  },
  system: { error: "Worker isn't answering pings. Health may be stale; checking again every 5 s." },
  crawler: {
    error: "Couldn't read the crawler stats. The api answered, the worker's numbers didn't.",
  },
  users: {
    empty: "No one's signed up yet. Quiet lane.",
    none: 'No one matches that. Check the spelling, or try a Riot ID.',
    error: 'The user list went missing in the fog. Try again.',
  },
  user: {
    gone: "That user isn't here. Maybe they left the rift.",
    error: 'That user slipped into the fog. Try again.',
  },
  squads: {
    empty: 'No squads yet. Everyone is still queueing solo.',
    none: 'No squad matches that. Check the spelling, or try an owner or Riot ID.',
    error: 'The squad list got lost in the jungle. Try again.',
  },
  squad: {
    gone: "That squad isn't here. Maybe they disbanded.",
    error: 'That squad slipped into the fog. Try again.',
  },
  settings: { error: 'Settings wandered off. Try again.' },
  releases: {
    empty: 'Nothing shipped yet. First patch notes land here.',
    error: 'GitHub ghosted us. Try again in a minute.',
  },
  audit: { empty: "Nobody's touched anything. Suspiciously calm.", error: 'The log fell off the map. Try again.' },
  visitors: { empty: "Umami isn't set up. Set UMAMI_SHARE_URL in .env to show it here." },
} as const
