/**
 * One step of the calculation trail ("como calculamos", RNF-06). The engine
 * returns data, not prose: the frontend turns `key` into localized text and
 * renders `values` and `result` with its own formatting.
 */
export interface TrailStep {
  key: string;
  values: Record<string, string | number | boolean | null>;
  result: string | number | boolean | null;
}
