export interface NameEmailFields {
  firstName: string;
  lastName: string;
  email: string;
}

export interface NameEmailErrors {
  firstName?: string;
  lastName?: string;
  email?: string;
}

const EMAIL_REGEX =
  /^(([^<>()\[\]\\.,;:\s@"]+(\.[^<>()\[\]\\.,;:\s@"]+)*)|(".+"))@((\[[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}])|(([a-zA-Z\-0-9]+\.)+[a-zA-Z]{2,}))$/;

/** Returns an empty object when valid; otherwise per-field error messages. */
export function validateNameEmail(fields: NameEmailFields): NameEmailErrors {
  const errors: NameEmailErrors = {};

  if (!fields.firstName.trim()) {
    errors.firstName = 'Please enter your first name.';
  }

  if (!fields.lastName.trim()) {
    errors.lastName = 'Please enter your last name.';
  }

  const trimmedEmail = fields.email.trim();
  if (!trimmedEmail) {
    errors.email = 'Please enter your email address.';
  } else if (!EMAIL_REGEX.test(trimmedEmail)) {
    errors.email = 'Please enter a valid email address.';
  } else if (trimmedEmail.length > 254) {
    errors.email = 'Email address is too long.';
  }

  return errors;
}

export function isValid(errors: NameEmailErrors): boolean {
  return !errors.firstName && !errors.lastName && !errors.email;
}
