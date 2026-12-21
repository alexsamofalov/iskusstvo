import { toPaintingModel } from './painting.mapper.js';
import type { LocalizedPainting } from './paintings.repository.js';

const ID = '0193f000-0000-7000-8000-000000000001';
const date = new Date('2026-12-18T10:00:00Z');

const painting = (
  overrides: Partial<LocalizedPainting> = {},
): LocalizedPainting => ({
  id: ID,
  slug: 'pearl',
  name: 'Girl with a Pearl Earring',
  description: null,
  yearFrom: 1665,
  yearTo: 1665,
  yearCirca: true,
  imageId: null,
  medium: null,
  widthCm: null,
  heightCm: null,
  museumId: null,
  inventoryNumber: null,
  wikidataId: null,
  enrichedAt: null,
  enrichClaimedUntil: null,
  enrichSkippedReason: null,
  createdAt: date,
  updatedAt: date,
  ...overrides,
});

describe('painting mapper', () => {
  it('maps painting years to a range, or null when undated', () => {
    expect(toPaintingModel(painting(), 'en').year).toEqual({
      from: 1665,
      to: 1665,
      circa: true,
    });
    expect(
      toPaintingModel(painting({ yearFrom: null, yearTo: null }), 'en').year,
    ).toBeNull();
  });
});
