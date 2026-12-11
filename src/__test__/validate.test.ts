import { nullableOptionalArguments } from '../tools/validate';

describe('nullableOptionalArguments', () => {
  it('lets optional arguments, and only them, accept null', () => {
    const schema = nullableOptionalArguments({
      type: 'object',
      properties: {
        bookUid: { type: 'string' },
        name: { type: 'string' },
        tags: { type: 'array', items: { type: 'string' } },
        orderBy: { type: 'string', enum: ['name', 'createdAt'] },
        description: { type: ['string', 'null'] },
        message: { anyOf: [{ type: 'string' }, { type: 'null' }] },
        limit: { anyOf: [{ type: 'integer' }, { type: 'string' }] }
      },
      required: ['bookUid']
    });

    expect(schema.properties).toEqual({
      bookUid: { type: 'string' },
      name: { type: ['string', 'null'] },
      tags: { type: ['array', 'null'], items: { type: 'string' } },
      orderBy: { type: ['string', 'null'], enum: ['name', 'createdAt', null] },
      description: { type: ['string', 'null'] },
      message: { anyOf: [{ type: 'string' }, { type: 'null' }] },
      limit: {
        anyOf: [{ type: 'integer' }, { type: 'string' }, { type: 'null' }]
      }
    });
    expect(schema.required).toEqual(['bookUid']);
  });
});
