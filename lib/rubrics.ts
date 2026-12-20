// Built-in judging rubrics. Shared by server and client code.

export type RubricCriterion = { name: string; description?: string | null; weight: number; maxScore: number };
export type Rubric = { id: string; name: string; description: string; criteria: RubricCriterion[]; builtIn: boolean };

export const BUILT_IN_RUBRICS: Rubric[] = [
  {
    id: "builtin:classic",
    name: "Classic hackathon",
    description: "Balanced rubric for open-theme events.",
    builtIn: true,
    criteria: [
      { name: "Innovation", description: "How new or surprising is the idea?", weight: 25, maxScore: 10 },
      { name: "Technical execution", description: "Does it work, and how hard was it to build?", weight: 25, maxScore: 10 },
      { name: "Impact", description: "Would real people benefit from it?", weight: 20, maxScore: 10 },
      { name: "Design & UX", description: "Is it clear and pleasant to use?", weight: 15, maxScore: 10 },
      { name: "Presentation", description: "Was the demo and pitch convincing?", weight: 15, maxScore: 10 },
    ],
  },
  {
    id: "builtin:social",
    name: "Social impact",
    description: "Weights the problem and the people it helps.",
    builtIn: true,
    criteria: [
      { name: "Problem relevance", description: "Is it a real, well-understood problem?", weight: 30, maxScore: 10 },
      { name: "Impact & reach", description: "How many people could it help, and how much?", weight: 25, maxScore: 10 },
      { name: "Feasibility", description: "Could it be deployed and sustained?", weight: 20, maxScore: 10 },
      { name: "Technical execution", description: "How well is it built?", weight: 15, maxScore: 10 },
      { name: "Pitch", description: "Clarity of the story and demo.", weight: 10, maxScore: 10 },
    ],
  },
  {
    id: "builtin:technical",
    name: "Technical depth",
    description: "For engineering-heavy events and dev-tool tracks.",
    builtIn: true,
    criteria: [
      { name: "Technical complexity", description: "Difficulty of what was built in the time.", weight: 30, maxScore: 10 },
      { name: "Code quality", description: "Structure, readability, tests.", weight: 20, maxScore: 10 },
      { name: "Completeness", description: "How much of the plan actually works?", weight: 20, maxScore: 10 },
      { name: "Innovation", description: "A fresh approach or idea.", weight: 20, maxScore: 10 },
      { name: "Demo", description: "A live, working demo.", weight: 10, maxScore: 10 },
    ],
  },
  {
    id: "builtin:beginner",
    name: "Beginner friendly",
    description: "Rewards learning and effort for first-time hackers.",
    builtIn: true,
    criteria: [
      { name: "Learning & effort", description: "What did the team learn and push through?", weight: 30, maxScore: 10 },
      { name: "Creativity", description: "Originality of the idea.", weight: 25, maxScore: 10 },
      { name: "Working demo", description: "Does something work end to end?", weight: 25, maxScore: 10 },
      { name: "Presentation", description: "Clear explanation of the project.", weight: 20, maxScore: 10 },
    ],
  },
  {
    id: "builtin:sponsor",
    name: "Sponsor challenge",
    description: "For tracks judged on use of a sponsor's API or product.",
    builtIn: true,
    criteria: [
      { name: "Use of sponsor tech", description: "How central and clever is the integration?", weight: 30, maxScore: 10 },
      { name: "Innovation", description: "A fresh idea or approach.", weight: 25, maxScore: 10 },
      { name: "Execution", description: "Quality and completeness of the build.", weight: 25, maxScore: 10 },
      { name: "Business potential", description: "Could this become a product?", weight: 20, maxScore: 10 },
    ],
  },
];
