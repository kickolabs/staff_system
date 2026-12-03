"use client";

import { startTransition, type FormEvent } from "react";

/**
 * Submit a form to a useActionState action WITHOUT React 19's automatic form
 * reset. With <form action={fn}> React clears every uncontrolled field after
 * the action finishes – including when the server returns a validation
 * error, which wiped what staff had typed (found by the Phase 11 browser tests).
 * The clicked button's name/value (e.g. intent=draft) is preserved.
 */
export function submitWithoutReset(dispatch: (formData: FormData) => void) {
  return (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const submitter = (event.nativeEvent as SubmitEvent).submitter as HTMLElement | null;
    const formData = new FormData(event.currentTarget, submitter);
    startTransition(() => dispatch(formData));
  };
}
