import { expect, test } from '@playwright/test';

test.use({ serviceWorkers: 'block', viewport: { width: 1280, height: 720 } });

const gardensFixture = Array.from({ length: 18 }, (_, index) => ({
  id: index + 1,
  name: `Garden ${index + 1}`,
  locationName: 'Home',
  lat: 45.2642,
  lng: -93.1767,
  boundaryGeoJson: '',
  geoOriginLat: null,
  geoOriginLng: null,
  geoMetersPerCell: null,
  geoRotationDeg: 0,
  usdaZone: 4,
  lastFrostDate: '2026-05-10',
  firstFrostDate: '2026-10-02',
  gridRows: 12,
  gridCols: 16,
  timezone: 'America/Chicago',
  notes: '',
}));

const geocodeFixture = [
  {
    lat: '45.264187',
    lon: '-93.176712',
    display_name: '123 Maple St, Anoka, Minnesota, 55303, United States',
    importance: 0.92,
    type: 'residential',
    class: 'building',
    address: {
      house_number: '123',
      road: 'Maple St',
      city: 'Anoka',
      state: 'Minnesota',
      postcode: '55303',
    },
  },
  {
    lat: '45.245001',
    lon: '-93.150010',
    display_name: 'Maple Street, Ramsey, Minnesota, United States',
    importance: 0.48,
    type: 'road',
    class: 'highway',
    address: {
      road: 'Maple Street',
      city: 'Ramsey',
      state: 'Minnesota',
    },
  },
];

test.describe('Settings interactions', () => {
  test.beforeEach(async ({ page }) => {
    await page.route(/\/api\/v1\/gardens(?:\?.*)?$/, async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(gardensFixture),
      });
    });

    await page.route(/https:\/\/nominatim\.openstreetmap\.org\/search.*$/, async (route) => {
      if (route.request().method() === 'OPTIONS') {
        await route.fulfill({
          status: 204,
          headers: {
            'access-control-allow-origin': '*',
            'access-control-allow-methods': 'GET, OPTIONS',
            'access-control-allow-headers': '*',
          },
        });
        return;
      }

      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        headers: {
          'access-control-allow-origin': '*',
        },
        body: JSON.stringify(geocodeFixture),
      });
    });
  });

  test('can start new garden and populate coordinates from address lookup', async ({ page }) => {
    await page.goto('/settings');

    await page.getByRole('button', { name: '+ New garden' }).click();

    const addressInput = page.getByPlaceholder('123 Maple St, Springfield, IL');
    await addressInput.click();
    await addressInput.fill('123 maple');

    await page.getByRole('button', { name: '📍 Find' }).click();

    await expect(page.getByText('coordinates saved')).toBeVisible();

    await page.screenshot({ path: 'test-results/settings-scroll-after-dropdown.png', fullPage: true });
  });
});
