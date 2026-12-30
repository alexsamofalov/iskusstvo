import type { Response } from 'express';
import { fieldErrors } from './auth.schemas.js';
import { forgetOnClose } from './auth.controller.js';

function response(header?: string | string[]) {
  let value: unknown = header;
  return {
    getHeader: () => value,
    setHeader: (_: string, v: unknown) => (value = v),
    get value() {
      return value;
    },
  };
}

describe('forgetOnClose', () => {
  it('drops the expiry of the session cookie only', () => {
    const res = response([
      '__Host-sid=abc; Path=/; Max-Age=2592000; Expires=Thu, 01 Jan 2027 00:00:00 GMT; HttpOnly',
      'other=1; Max-Age=60',
    ]);
    forgetOnClose(res as unknown as Response);
    expect(res.value).toEqual([
      '__Host-sid=abc; Path=/; HttpOnly',
      'other=1; Max-Age=60',
    ]);
  });

  it('handles one cookie, or none', () => {
    const one = response('sid=abc; Max-Age=5');
    forgetOnClose(one as unknown as Response);
    expect(one.value).toEqual(['sid=abc']);
    const none = response();
    forgetOnClose(none as unknown as Response);
    expect(none.value).toBeUndefined();
  });
});

describe('fieldErrors', () => {
  it('keeps the first message per field, and puts pathless ones on the form', () => {
    const error = fieldErrors([
      { message: 'Enter a valid email address', path: ['email'] },
      { message: 'second', path: [{ key: 'email' }] },
      { message: 'Something is off' },
    ]);
    expect(error.getResponse()).toEqual({
      message: 'Check the form',
      fields: {
        email: 'Enter a valid email address',
        form: 'Something is off',
      },
    });
  });
});
