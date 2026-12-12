/** What a form shows after a server action: a general error and per-field errors. */
export interface ActionState {
  error?: string;
  fields?: Partial<Record<string, string>>;
}

/** A server action usable with `useActionState`. */
export type FormAction = (state: ActionState, form: FormData) => Promise<ActionState>;
