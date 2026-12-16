import { expect, it } from "vitest"
import { names } from "../lang/de.ts"
import { randomTeamName } from "../teamNames.ts"

it("joins an adjective and an animal in the given language", () => {
  expect(randomTeamName(() => 0)).toBe("Sleepy Cows")
  expect(randomTeamName(() => 0, names)).toBe("Schläfrige Kühe")
  expect(randomTeamName(() => 0.999)).toBe("Daring Ferrets")
})
