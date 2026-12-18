/**
 * An error with an HTTP status that is safe to show to the user.
 * Services throw it; route handlers turn it into a JSON response.
 */
export class AppError extends Error {
  constructor(
    public status: number,
    message: string,
    public details?: unknown,
  ) {
    super(message);
    this.name = "AppError";
  }
}

export const badRequest = (msg: string, details?: unknown) => new AppError(400, msg, details);
export const unauthorized = (msg = "You need to sign in first.") => new AppError(401, msg);
export const forbidden = (msg = "You don't have permission to do that.") => new AppError(403, msg);
export const notFound = (msg = "Not found.") => new AppError(404, msg);
export const conflict = (msg: string) => new AppError(409, msg);
