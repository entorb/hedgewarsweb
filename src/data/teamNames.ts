// Random team names "<adjective> <animals>" in the menu language (web add-on: Qt rolls themed
// names from Names/types.ini); other languages in lang/<code>.ts.

import { type LangStrings, strings } from "./i18n.ts"

const en: LangStrings["names"] = {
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
}

const active = (): LangStrings["names"] =>
  strings.current.names.animals.length > 0 ? strings.current.names : en

export function randomTeamName(rand: () => number = Math.random, names = active()): string {
  const { adjectives, animals } = names
  const pick = (list: readonly string[]): string => list[Math.floor(rand() * list.length)] ?? ""
  return `${pick(adjectives)} ${pick(animals)}`
}
