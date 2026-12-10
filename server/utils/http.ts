import type { H3Event } from 'h3'
import type { z } from 'zod'

const STATUS_TEXT: Record<number, string> = {
  400: 'Bad Request',
  401: 'Unauthorized',
  403: 'Forbidden',
  404: 'Not Found',
  409: 'Conflict',
  422: 'Unprocessable Entity',
}

/**
 * Stop with an error the page can show. `message` and `errors` are plain sentences for people;
 * statusMessage stays ASCII because h3 strips anything else from it.
 */
export function fail(statusCode: number, message: string, errors: string[] = [message]): never {
  throw createError({ statusCode, statusMessage: STATUS_TEXT[statusCode] ?? 'Error', message, data: { errors } })
}

/** Stop with 422 if there are validation problems. */
export function rejectIf(errors: string[]) {
  if (errors.length) fail(422, errors[0]!, errors)
}

/** Read and validate a JSON body. */
export async function readInput<S extends z.ZodType>(event: H3Event, schema: S): Promise<z.infer<S>> {
  const body = await readBody(event).catch(() => undefined)
  const result = schema.safeParse(body)
  if (!result.success) {
    const errors = result.error.issues.map((i) => (i.path.length ? `${i.path.join('.')}: ${i.message}` : i.message))
    fail(400, errors[0]!, errors)
  }
  return result.data
}

/** A positive integer route param (entry, penalty and claim ids), or 404. */
export function requireIdParam(event: H3Event, name: string): number {
  const id = Number(getRouterParam(event, name))
  if (!Number.isSafeInteger(id) || id <= 0) notFound('Record')
  return id
}
