// Records that come out of a rack one at a time share the same air: the one going home and the next one coming
// out would meet in it. So the next one waits in its place until those in its way are most of the way back. It is
// a tenth of a second, and reads as one record making room for the other.
//   clash(a, b)  would these two meet on the way?
//   clear        how far (of its lift) the one going home may still be out
export function mustWait(sleeves, s, clash, clear = 0.3) {
  return sleeves.some((o) => o !== s && o.lift > clear && clash(s, o));
}
