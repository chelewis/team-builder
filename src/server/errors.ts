/** An error whose message is safe to show to the user. */
export class AppError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}
/** The same answer for "doesn't exist" and "isn't yours", so ids reveal nothing. */
export const notFound = () => new AppError(404, 'That wasn’t found. It may have been deleted.');
