// Random team names "<adjective> <animals>" in the menu language (web add-on: Qt rolls themed
// names from Names/types.ini). German adjectives carry the plural ending without article.

import type { Lang } from "./i18n.ts"

const words: Readonly<Record<Lang, { adjectives: string[]; animals: string[] }>> = {
  en: {
    adjectives: [
      "Sleepy",
      "Funny",
      "Grumpy",
      "Brave",
      "Sneaky",
      "Mighty",
      "Fluffy",
      "Crazy",
      "Lazy",
      "Wild",
      "Hungry",
      "Clumsy",
      "Jolly",
      "Spiky",
      "Rusty",
      "Daring",
    ],
    animals: [
      "Cows",
      "Rabbits",
      "Badgers",
      "Ducks",
      "Foxes",
      "Penguins",
      "Hamsters",
      "Moles",
      "Owls",
      "Squirrels",
      "Goats",
      "Otters",
      "Frogs",
      "Llamas",
      "Beavers",
      "Ferrets",
    ],
  },
  de: {
    adjectives: [
      "Schläfrige",
      "Lustige",
      "Grimmige",
      "Tapfere",
      "Listige",
      "Mächtige",
      "Flauschige",
      "Verrückte",
      "Faule",
      "Wilde",
      "Hungrige",
      "Tollpatschige",
      "Fröhliche",
      "Stachelige",
      "Rostige",
      "Wagemutige",
    ],
    animals: [
      "Kühe",
      "Hasen",
      "Dachse",
      "Enten",
      "Füchse",
      "Pinguine",
      "Hamster",
      "Maulwürfe",
      "Eulen",
      "Eichhörnchen",
      "Ziegen",
      "Otter",
      "Frösche",
      "Lamas",
      "Biber",
      "Frettchen",
    ],
  },
}

export function randomTeamName(lang: Lang, rand: () => number = Math.random): string {
  const { adjectives, animals } = words[lang]
  const pick = (list: readonly string[]): string => list[Math.floor(rand() * list.length)] ?? ""
  return `${pick(adjectives)} ${pick(animals)}`
}
