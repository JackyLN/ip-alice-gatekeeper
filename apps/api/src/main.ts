import 'reflect-metadata'
import {
  ShutdownSignal,
  Module,
  Catch,
  HttpException,
  Logger,
} from '@nestjs/common'
import type { ArgumentsHost, ExceptionFilter } from '@nestjs/common'
import { NestFactory, BaseExceptionFilter, HttpAdapterHost } from '@nestjs/core'
import { readApiEnvironment } from '@gatekeeper/shared'
import { FoundationController } from './foundation.controller.js'
import { FoundationService } from './foundation.service.js'

import { BackendController } from './backend.controller.js'
import { BackendService } from './backend.service.js'
import { AccessGuard } from './access.js'

@Catch()
class SanitizedErrors implements ExceptionFilter {
  private readonly logger = new Logger('ApiErrors')
  constructor(private readonly base: BaseExceptionFilter) {}

  catch(error: unknown, host: ArgumentsHost) {
    if (error instanceof HttpException) return this.base.catch(error, host)
    this.logger.error('Unhandled API operation')
    this.base.catch(new HttpException('Internal server error', 500), host)
  }
}

@Module({
  controllers: [FoundationController, BackendController],
  providers: [FoundationService, BackendService, AccessGuard],
})
class ApiModule {}

const { API_PORT } = readApiEnvironment()
const app = await NestFactory.create(ApiModule)
app.useGlobalFilters(
  new SanitizedErrors(
    new BaseExceptionFilter(app.get(HttpAdapterHost).httpAdapter),
  ),
)
app.enableShutdownHooks([ShutdownSignal.SIGTERM, ShutdownSignal.SIGINT])
await app.listen(API_PORT, '0.0.0.0')
