// Web addition: remembers per team how far the power bar was filled at the last shot.
export class ShotMemory {
  private readonly last = new Map<unknown, number>()
  private charging: { team: unknown; level: number } | null = null

  // level: current bar segment, -1 while not charging; returns the previous shot's level
  update(team: unknown, level: number): number | undefined {
    if (level >= 0) this.charging = { team, level }
    else if (this.charging) {
      this.last.set(this.charging.team, this.charging.level)
      this.charging = null
    }
    return this.last.get(team)
  }
}
