import { describe, expect, it } from 'vitest';
import { badRequest, forbidden, notFound } from './errors.js';

describe('API error envelope helpers', () => {
  function createReplyMock() {
    let statusCode = 200;
    let sent: unknown;
    const reply = {
      status(code: number) {
        statusCode = code;
        return this;
      },
      send(payload: unknown) {
        sent = payload;
        return payload;
      },
    } as any;

    return {
      reply,
      getResult: () => ({ statusCode, sent }),
    };
  }

  it('returns normalized bad request shape', () => {
    const mock = createReplyMock();
    badRequest(mock.reply, 'invalid payload');
    expect(mock.getResult()).toEqual({
      statusCode: 400,
      sent: { error: 'invalid payload', code: 'BAD_REQUEST', statusCode: 400 },
    });
  });

  it('returns normalized not-found and forbidden shapes', () => {
    const nf = createReplyMock();
    notFound(nf.reply, 'missing');
    expect(nf.getResult().sent).toEqual({ error: 'missing', code: 'NOT_FOUND', statusCode: 404 });

    const fb = createReplyMock();
    forbidden(fb.reply, 'blocked');
    expect(fb.getResult().sent).toEqual({ error: 'blocked', code: 'FORBIDDEN', statusCode: 403 });
  });
});
