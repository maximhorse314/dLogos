"use client";
// components/admin/manage/fields/FieldErrorContext.tsx
//
// Per-row validation errors, provided by RowListEditor for the row currently
// being rendered and consumed by field wrappers (LabeledField / UrlField) via a
// `name`. Keeps the destructive styling + inline message DRY: a field just
// declares its key; the wrapper looks up the message and styles itself. The map
// is fieldKey -> human message (one message per field).

import React from "react";

export type FieldErrors = Record<string, string>;

const FieldErrorContext = React.createContext<FieldErrors>({});

export function FieldErrorProvider({
  errors,
  children,
}: {
  errors: FieldErrors;
  children: React.ReactNode;
}) {
  return <FieldErrorContext.Provider value={errors}>{children}</FieldErrorContext.Provider>;
}

/** Error message for a given field key in the current row, or undefined. */
export function useFieldError(name?: string): string | undefined {
  const errors = React.useContext(FieldErrorContext);
  return name ? errors[name] : undefined;
}
