import { expect, it } from "vitest"
import { randomTeamName } from "./teamNames.ts"

it("joins an adjective and an animal in the given language", () => {
  expect(randomTeamName("en", () => 0)).toBe("Sleepy Cows")
  expect(randomTeamName("de", () => 0)).toBe("Schläfrige Kühe")
  expect(randomTeamName("en", () => 0.999)).toBe("Daring Ferrets")
})
