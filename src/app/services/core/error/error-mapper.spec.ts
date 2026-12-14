import { mapToFriendlyError } from './error-mapper';

describe('mapToFriendlyError', () => {
  it('returns the provided fallback for raw internal Firebase errors', () => {
    const result = mapToFriendlyError(
      { code: 'functions/internal', message: 'internal' },
      'Failed to generate image. Please try again.'
    );
    expect(result).toBe('Failed to generate image. Please try again.');
  });

  it('maps unavailable errors to a friendly message', () => {
    expect(mapToFriendlyError({ code: 'functions/unavailable' })).toBe(
      'The service is temporarily unavailable. Please try again later.'
    );
  });

  it('maps deadline-exceeded errors to a timeout message', () => {
    expect(mapToFriendlyError({ code: 'functions/deadline-exceeded' })).toBe(
      'The request timed out. Please try again.'
    );
  });

  it('maps resource-exhausted errors to a busy message', () => {
    expect(mapToFriendlyError({ code: 'functions/resource-exhausted' })).toBe(
      'The service is busy right now. Please wait a moment and try again.'
    );
  });

  it('maps unauthenticated and permission errors to a permissions message', () => {
    expect(mapToFriendlyError({ code: 'functions/unauthenticated' })).toBe(
      'You do not have permission to perform this action.'
    );
    expect(mapToFriendlyError({ code: 'permission-denied' })).toBe(
      'You do not have permission to perform this action.'
    );
  });
});
