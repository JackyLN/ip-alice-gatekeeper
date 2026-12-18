import 'reflect-metadata'
import { Module, ShutdownSignal } from '@nestjs/common'
import { NestFactory } from '@nestjs/core'
import { SmokeWorker } from './smoke-worker.js'

@Module({ providers: [SmokeWorker] })
class WorkerModule {}

const app = await NestFactory.createApplicationContext(WorkerModule)
app.enableShutdownHooks([ShutdownSignal.SIGTERM, ShutdownSignal.SIGINT])
