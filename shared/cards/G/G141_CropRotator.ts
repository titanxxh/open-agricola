import { defineOccupationCard } from '../card-source'

export const G141_CropRotator = defineOccupationCard({
  meta: {
    id: "G141_CropRotator",
    name: "Crop Rotator",
    deck: "G",
    number: 141,
    category: "CROP_PROVIDER",
    desc: ["You can immediately harvest all of your <FIELD>. Each time you remove the last Crop from a <FIELD> (including right now), you can immediately sow a different type of Crop."],
    cost: {},
    players: "3+",
    implemented: false,
  },
})
