import { createHash, timingSafeEqual } from 'node:crypto'
import {
  createParamDecorator,
  ForbiddenException,
  Injectable,
  SetMetadata,
  UnauthorizedException,
} from '@nestjs/common'
import type { CanActivate, ExecutionContext } from '@nestjs/common'
import { Reflector } from '@nestjs/core'

import { roleSchema } from '@gatekeeper/contracts'

const roles = roleSchema.options
type Role = (typeof roles)[number]
type Credential = { actor: string; role: Role; sha256: string }
type AuthRequest = {
  headers: { authorization?: string }
  actor?: string
  role?: Role
}

function readCredentials(): Credential[] {
  const entries: unknown = JSON.parse(
    process.env.GATEKEEPER_API_CREDENTIALS ?? '[]',
  )
  if (!Array.isArray(entries))
    throw new Error('Invalid GATEKEEPER_API_CREDENTIALS')
  const actors = new Set<string>()
  const digests = new Set<string>()
  return entries.map((entry: Credential) => {
    if (
      typeof entry?.actor !== 'string' ||
      !/^[a-zA-Z0-9_.-]{1,64}$/u.test(entry.actor) ||
      !roles.includes(entry.role) ||
      typeof entry.sha256 !== 'string' ||
      !/^[a-f0-9]{64}$/u.test(entry.sha256) ||
      actors.has(entry.actor) ||
      digests.has(entry.sha256)
    )
      throw new Error('Invalid GATEKEEPER_API_CREDENTIALS entry')
    actors.add(entry.actor)
    digests.add(entry.sha256)
    return { actor: entry.actor, role: entry.role, sha256: entry.sha256 }
  })
}

export const Access = (role: Role) => SetMetadata('gatekeeper.role', role)
export const Actor = createParamDecorator(
  (_data: unknown, context: ExecutionContext) =>
    context.switchToHttp().getRequest<AuthRequest>().actor,
)

export const Identity = createParamDecorator(
  (_data: unknown, context: ExecutionContext) => {
    const { actor, role } = context.switchToHttp().getRequest<AuthRequest>()
    return { actor, role }
  },
)

@Injectable()
export class AccessGuard implements CanActivate {
  private readonly credentials = readCredentials()

  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<AuthRequest>()
    const token = /^Bearer ([a-zA-Z0-9_-]{32,256})$/iu.exec(
      request.headers.authorization ?? '',
    )?.[1]
    if (!token) throw new UnauthorizedException()
    const digest = createHash('sha256').update(token).digest()
    let credential: Credential | undefined
    for (const entry of this.credentials) {
      if (timingSafeEqual(digest, Buffer.from(entry.sha256, 'hex')))
        credential = entry
    }
    if (!credential) throw new UnauthorizedException()
    const required =
      this.reflector.getAllAndOverride<Role>('gatekeeper.role', [
        context.getHandler(),
        context.getClass(),
      ]) ?? 'reader'
    if (roles.indexOf(credential.role) < roles.indexOf(required))
      throw new ForbiddenException()
    request.actor = credential.actor
    request.role = credential.role
    return true
  }
}
