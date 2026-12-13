/** What a form shows after a server action: a general error and per-field errors. */
export interface ActionState {
  error?: string;
  fields?: Partial<Record<string, string>>;
  /** Set when the action succeeded and stays on the page (e.g. to close a dialog). */
  ok?: boolean;
}

/** A server action usable with `useActionState`. */
export type FormAction = (state: ActionState, form: FormData) => Promise<ActionState>;
