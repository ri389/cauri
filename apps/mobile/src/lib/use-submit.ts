import { useCallback, useState } from 'react';
import { formErrors, NO_ERRORS, type FormErrors } from './forms';

/** A form's sending state: one attempt at a time, errors in French. */
export function useSubmit() {
  const [errors, setErrors] = useState<FormErrors>(NO_ERRORS);
  const [busy, setBusy] = useState(false);

  /** Runs the attempt; an error thrown by the API becomes the form's errors. */
  const submit = useCallback(async (attempt: () => Promise<void>) => {
    setBusy(true);
    setErrors(NO_ERRORS);
    try {
      await attempt();
    } catch (error) {
      setErrors(formErrors(error));
    } finally {
      setBusy(false);
    }
  }, []);

  return { errors, setErrors, busy, submit };
}
