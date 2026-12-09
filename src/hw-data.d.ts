// Build-time index of original/ data dirs, see vite.config.ts `dataIndex`.
declare module "virtual:hw-data" {
  const index: {
    hats: string[]
    graves: string[]
    forts: string[]
    flags: string[]
    voices: string[]
    themes: string[]
    maps: { name: string; theme: string; hogs: number }[] // static maps, hogs = map.cfg limit
    nameCfgs: string[]
    nameDicts: string[]
  }
  export default index
}
