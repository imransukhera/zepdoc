const specialCharacters = '^$*.[]{}()?"!@#%&/\\,><\':;|_~`=+-';

export function passwordRequirements(password: string) {
  const length = Array.from(password).length;
  return [
    { label: 'At least 15 characters', error: 'Use at least 15 characters.', met: length >= 15 },
    { label: 'Uppercase letter', error: 'Add an uppercase letter.', met: /[A-Z]/.test(password) },
    { label: 'Lowercase letter', error: 'Add a lowercase letter.', met: /[a-z]/.test(password) },
    { label: 'Number', error: 'Add a number.', met: /[0-9]/.test(password) },
    { label: 'Supported special character', error: 'Add a supported special character.',
      met: Array.from(password).some(character => specialCharacters.includes(character)) || /[^ ] +[^ ]/.test(password) },
  ];
}

export function passwordErrors(password: string): string[] {
  const errors = passwordRequirements(password).filter(requirement => !requirement.met).map(requirement => requirement.error);
  if (Array.from(password).length > 256) errors.push('Use no more than 256 characters.');
  if (/^\s|\s$|[\r\n]/u.test(password)) errors.push('Remove leading or trailing whitespace and line breaks.');
  return errors;
}
