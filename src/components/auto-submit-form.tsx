'use client';

import * as React from 'react';

/**
 * GET form that submits itself the moment any field changes — used on the
 * reports page so picking a date/month immediately reloads the preview
 * instead of waiting for a separate Preview click (which felt like a
 * no-op when the picked day had no data). The submit button stays in the
 * form as a no-JS fallback.
 */
export function AutoSubmitForm({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <form
      method="get"
      className={className}
      onChange={(event) => event.currentTarget.requestSubmit()}
    >
      {children}
    </form>
  );
}
