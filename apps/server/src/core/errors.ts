export class AppError extends Error {
  constructor(
    message: string,
    readonly statusCode: number,
    readonly code?: string,
    readonly expose = true
  ) {
    super(message);
    this.name = new.target.name;
  }
}

export class BadRequestError extends AppError {
  constructor(message: string, code?: string) {
    super(message, 400, code);
  }
}

export class AuthError extends AppError {
  constructor(message = '登录已过期，请重新登录', code = 'AUTH_EXPIRED') {
    super(message, 401, code);
  }
}

export class NotFoundError extends AppError {
  constructor(message = '资源不存在', code?: string) {
    super(message, 404, code);
  }
}

export class ConflictError extends AppError {
  constructor(message: string, code?: string) {
    super(message, 409, code);
  }
}
