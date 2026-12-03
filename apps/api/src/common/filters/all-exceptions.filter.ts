import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Request, Response } from 'express';

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request & { requestId?: string }>();
    const requestId = request.requestId ?? 'unknown';

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let message = 'Внутренняя ошибка сервера. Повторите попытку позже.';
    let code = 'INTERNAL_ERROR';

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      const res = exception.getResponse();
      if (typeof res === 'string') {
        message = res;
      } else if (typeof res === 'object' && res !== null) {
        const obj = res as { message?: string | string[]; code?: string };
        if (Array.isArray(obj.message)) {
          message = obj.message.join('; ');
        } else if (obj.message) {
          message = obj.message;
        }
        if (obj.code) code = obj.code;
      }
    } else if (exception instanceof Error) {
      this.logger.error(`[${requestId}] Unhandled error: ${exception.message}`, exception.stack);
      if (exception.message.includes('P2002')) {
        status = HttpStatus.CONFLICT;
        message = 'Операция конфликтует с уже существующей записью.';
        code = 'CONFLICT';
      }
    }

    response.status(status).json({
      error: {
        code,
        message,
        statusCode: status,
        requestId,
        timestamp: new Date().toISOString(),
      },
    });
  }
}
