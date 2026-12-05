export interface Chapter {
  id: string;
  num: string; // '01', '02', etc.
  name: string;
  bigLine: string;
  smallLine: string;
  accent?: string;
  navAlias?: string;
}

export const CHAPTERS: Chapter[] = [
  {
    id: 'ch-problem',
    num: '01',
    name: 'Problem',
    bigLine: "One small edit. Ten files you didn't expect.",
    smallLine: 'Files depend on files that depend on files. Nobody can hold that map in their head.',
    accent: 'small edit',
  },
  {
    id: 'ch-upload',
    num: '02',
    name: 'Upload',
    bigLine: 'Drop a ZIP. Or paste a GitHub link.',
    smallLine: 'Public repos only. Your code is read, never run.',
    accent: 'ZIP',
    navAlias: 'how-it-works',
  },
  {
    id: 'ch-graph',
    num: '03',
    name: 'Graph',
    bigLine: 'Every file becomes a node. Every import, a line.',
    smallLine: 'Four levels of detail, from the whole project down to the exact import.',
    accent: 'node',
  },
  {
    id: 'ch-ripple',
    num: '04',
    name: 'Ripple',
    bigLine: 'Pick a file. Watch the impact spread.',
    smallLine: 'Round 1, round 2, round 3. Each one backed by a real import path.',
    accent: 'impact',
  },
  {
    id: 'ch-checks',
    num: '05',
    name: 'Checks',
    bigLine: 'Six checks. Every finding shows its proof.',
    smallLine: 'Broken imports, missing env variables, unmatched API calls, circular imports and more.',
    accent: 'proof',
    navAlias: 'features',
  },
  {
    id: 'ch-fixes',
    num: '06',
    name: 'Fixes',
    bigLine: 'Fixes arrive as diffs. You decide.',
    smallLine: 'Nothing is ever applied automatically.',
    accent: 'You decide',
  },
  {
    id: 'ch-chat',
    num: '07',
    name: 'Chat',
    bigLine: 'Ask in plain words. Get answers with proof.',
    smallLine: 'The assistant explains what the graph already knows. It never invents files or links.',
    accent: 'proof',
  },
  {
    id: 'ch-safety',
    num: '08',
    name: 'Safety',
    bigLine: 'Your code is never executed.',
    smallLine: 'Snippets containing secret-like lines are dropped completely.',
    accent: 'never executed',
    navAlias: 'safety',
  },
];
