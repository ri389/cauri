import { problemSchema } from '@cauri/contracts';

/** Documents the error responses of a route (all share the Problem format). */
export function errorResponses<const S extends readonly number[]>(...statuses: S) {
  return Object.fromEntries(statuses.map((status) => [status, problemSchema])) as Record<
    S[number],
    typeof problemSchema
  >;
}
