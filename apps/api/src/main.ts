import 'reflect-metadata'
import { ShutdownSignal, Module } from '@nestjs/common'
import { NestFactory } from '@nestjs/core'
import { readApiEnvironment } from '@gatekeeper/shared'
import { FoundationController } from './foundation.controller.js'
import { FoundationService } from './foundation.service.js'

@Module({ controllers: [FoundationController], providers: [FoundationService] })
class ApiModule {}

const { API_PORT } = readApiEnvironment()
const app = await NestFactory.create(ApiModule)
app.enableShutdownHooks([ShutdownSignal.SIGTERM, ShutdownSignal.SIGINT])
await app.listen(API_PORT, '0.0.0.0')
