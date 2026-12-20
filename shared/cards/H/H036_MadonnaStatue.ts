import { defineMinorCard } from '../card-source'

export const H036_MadonnaStatue = defineMinorCard({
  meta: {
    id: "H036_MadonnaStatue",
    name: "Madonna Statue",
    deck: "H",
    number: 36,
    category: "POINTS_PROVIDER",
    desc: ["Immediately remove 2 Improvements that are face up in front of you (return Major Improvements to the Major Improvement board). You no longer get any Goods promised to you by these cards."],
    cost: {},
    vp: 2,
    prerequisite: "2 Improvements",
    improvementPrerequisites: { min: 2 },
    implemented: false,
  },
})
