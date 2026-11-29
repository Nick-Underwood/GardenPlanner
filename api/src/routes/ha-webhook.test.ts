import { describe, it, expect, vi, beforeEach, beforeAll } from 'vitest';

// Mock the DB module so logic tests run without the better-sqlite3 native addon.
const fakeDb = {
  select: vi.fn(),
  update: vi.fn(),
  insert: vi.fn(),
};
vi.mock('../db/index.js', () => ({ db: fakeDb }));

let parseHaEvent: typeof import('./ha-webhook.js').parseHaEvent;
let processHaEvent: typeof import('./ha-webhook.js').processHaEvent;

beforeAll(async () => {
  ({ parseHaEvent, processHaEvent } = await import('./ha-webhook.js'));
});

function chain(rows: unknown[]) {
  const q = {
    from: () => q,
    where: () => q,
    set: () => q,
    values: () => q,
    returning: () => (rows.length ? rows : [{ id: 99 }]),
    get: () => rows[0],
    then: (res: (v: unknown) => void, rej?: (e: unknown) => void) => Promise.resolve(rows).then(res, rej),
  };
  return q;
}

describe('parseHaEvent', () => {
  it('returns null for non-object bodies', () => {
    expect(parseHaEvent(null)).toBeNull();
    expect(parseHaEvent('nope')).toBeNull();
  });

  it('returns null for non state_changed types', () => {
    expect(parseHaEvent({ type: 'other' })).toBeNull();
  });

  it('parses a valid state_changed event', () => {
    const parsed = parseHaEvent({
      type: 'state_changed',
      event: { entity_id: 'switch.zone_1', state: 'ON', attributes: { gp_zone_id: 1 } },
    });
    expect(parsed).not.toBeNull();
    expect(parsed!.entityId).toBe('switch.zone_1');
    expect(parsed!.state).toBe('ON');
    expect(parsed!.attributes?.gp_zone_id).toBe(1);
  });

  it('falls back to data when event is absent', () => {
    const parsed = parseHaEvent({
      type: 'state_changed',
      data: { entity_id: 'sensor.soil', state: '42', attributes: {} },
    });
    expect(parsed?.entityId).toBe('sensor.soil');
  });

  it('returns null when entity_id is missing', () => {
    expect(parseHaEvent({ type: 'state_changed', event: { state: 'ON' } })).toBeNull();
  });
});

describe('processHaEvent', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('updates zone reported state when entity matches haEntityId', async () => {
    const q = chain([{ id: 7, gardenId: 2, userId: 1 }]);
    fakeDb.select.mockReturnValue(q);
    fakeDb.update.mockReturnValue(chain([]));

    const res = await processHaEvent(
      { type: 'state_changed', entityId: 'switch.front', state: 'ON', attributes: {} },
      1,
    );
    expect(res.kind).toBe('zone_state');
    expect(res.action).toBe('updated');
    expect(res.zoneId).toBe(7);
    expect(res.detail).toBe('ON');
    expect(fakeDb.update).toHaveBeenCalled();
  });

  it('records a sensor reading when domain is sensor and gp_zone_id present', async () => {
    // First select (zone by haEntityId) returns nothing; second (zone by id) returns target.
    const zoneByEntity = chain([]);
    const targetZone = chain([{ id: 4, gardenId: 9, userId: 1 }]);
    fakeDb.select.mockReturnValueOnce(zoneByEntity).mockReturnValueOnce(targetZone);
    fakeDb.insert.mockReturnValue(chain([{ id: 55 }]));

    const res = await processHaEvent(
      {
        type: 'state_changed',
        entityId: 'sensor.zone_4_moisture',
        state: '37.5',
        attributes: { gp_zone_id: 4, gp_metric: 'soil_moisture', unit_of_measurement: '%' },
      },
      1,
    );
    expect(res.kind).toBe('sensor');
    expect(res.action).toBe('updated');
    expect(res.readingId).toBe(55);
    expect(fakeDb.insert).toHaveBeenCalled();
  });

  it('rejects sensor reading for unknown gp_zone_id', async () => {
    const zoneByEntity = chain([]);
    const targetZone = chain([]);
    fakeDb.select.mockReturnValueOnce(zoneByEntity).mockReturnValueOnce(targetZone);

    const res = await processHaEvent(
      {
        type: 'state_changed',
        entityId: 'sensor.orphan',
        state: '1',
        attributes: { gp_zone_id: 999 },
      },
      1,
    );
    expect(res.action).toBe('rejected');
    expect(res.detail).toContain('unknown zone');
  });

  it('rejects non-numeric sensor state', async () => {
    const zoneByEntity = chain([]);
    const targetZone = chain([{ id: 4, gardenId: 9, userId: 1 }]);
    fakeDb.select.mockReturnValueOnce(zoneByEntity).mockReturnValueOnce(targetZone);

    const res = await processHaEvent(
      {
        type: 'state_changed',
        entityId: 'sensor.zone_4_moisture',
        state: 'wet',
        attributes: { gp_zone_id: 4 },
      },
      1,
    );
    expect(res.action).toBe('rejected');
    expect(res.detail).toContain('non-numeric');
  });

  it('ignores events with no mapping', async () => {
    fakeDb.select.mockReturnValue(chain([]));
    const res = await processHaEvent(
      { type: 'state_changed', entityId: 'light.living_room', state: 'ON', attributes: {} },
      1,
    );
    expect(res.kind).toBe('unknown');
    expect(res.action).toBe('ignored');
  });
});
