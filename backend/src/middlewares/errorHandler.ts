import { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';

/**
 * Custom application error carrying an HTTP status code.
 */
export class AppError extends Error {
  public readonly statusCode: number;
  public readonly errors: unknown;

  constructor(message: string, statusCode = 400, errors: unknown = null) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.errors = errors;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

/**
 * Global Express error handler mapping ZodError (400), AppError, and unexpected errors (500).
 */
export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction,
): void {
  if (err instanceof ZodError) {
    res.status(400).json({
      success: false,
      message: 'Validation error',
      errors: err.issues.map((issue) => ({
        path: issue.path.join('.'),
        message: issue.message,
      })),
    });
    return;
  }

  if (err instanceof AppError) {
    res.status(err.statusCode).json({
      success: false,
      message: err.message,
      errors: err.errors,
    });
    return;
  }

  console.error('Unhandled error:', err);
  res.status(500).json({
    success: false,
    message: 'Internal server error',
    errors: null,
  });
}
