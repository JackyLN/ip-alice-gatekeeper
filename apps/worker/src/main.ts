import 'reflect-metadata'
import { Module, ShutdownSignal } from '@nestjs/common'
import { NestFactory } from '@nestjs/core'
import { SmokeWorker } from './smoke-worker.js'
import { ClassificationWorker } from './classification-worker.js'

@Module({ providers: [SmokeWorker, ClassificationWorker] })
class WorkerModule {}

const app = await NestFactory.createApplicationContext(WorkerModule)
app.enableShutdownHooks([ShutdownSignal.SIGTERM, ShutdownSignal.SIGINT])
