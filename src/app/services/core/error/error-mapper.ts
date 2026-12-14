export function mapToFriendlyError(
  err: unknown,
  defaultMsg = 'Something went wrong. Please try again.'
): string {
  // Keep messages simple for end users; log technical details elsewhere
  if (!err) return defaultMsg;

  // Firebase-style errors may have a code
  const e = err as { code?: string; message?: string };
  const code = e?.code ?? '';

  // Network issues
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return 'You appear to be offline. Check your internet connection.';
  }

  if (
    code.includes('permission-denied') ||
    code.includes('auth/') ||
    code.includes('unauthenticated')
  ) {
    return 'You do not have permission to perform this action.';
  }

  if (code.includes('unavailable')) {
    return 'The service is temporarily unavailable. Please try again later.';
  }

  if (code.includes('deadline-exceeded')) {
    return 'The request timed out. Please try again.';
  }

  if (code.includes('resource-exhausted')) {
    return 'The service is busy right now. Please wait a moment and try again.';
  }

  return defaultMsg;
}
