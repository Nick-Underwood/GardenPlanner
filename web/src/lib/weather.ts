export interface DailyForecast {
  date: string;
  minTempC: number;
  maxTempC: number;
  precipitationMm: number;
  frostRisk: 'none' | 'watch' | 'high';
}

export interface WeatherSummary {
  source: 'open-meteo' | 'fallback';
  daily: DailyForecast[];
}

export async function fetchWeatherSummary(lat: number, lng: number): Promise<WeatherSummary> {
  const url = new URL('https://api.open-meteo.com/v1/forecast');
  url.searchParams.set('latitude', String(lat));
  url.searchParams.set('longitude', String(lng));
  url.searchParams.set('daily', 'temperature_2m_max,temperature_2m_min,precipitation_sum');
  url.searchParams.set('forecast_days', '7');
  url.searchParams.set('timezone', 'auto');

  try {
    const res = await fetch(url.toString());
    if (!res.ok) throw new Error(`Weather fetch failed (${res.status})`);
    const payload = await res.json() as {
      daily?: {
        time?: string[];
        temperature_2m_min?: number[];
        temperature_2m_max?: number[];
        precipitation_sum?: number[];
      };
    };

    const dates = payload.daily?.time ?? [];
    const mins = payload.daily?.temperature_2m_min ?? [];
    const maxes = payload.daily?.temperature_2m_max ?? [];
    const rain = payload.daily?.precipitation_sum ?? [];

    const daily: DailyForecast[] = dates.map((date, i) => {
      const min = Number(mins[i] ?? 0);
      const max = Number(maxes[i] ?? 0);
      const precipitation = Number(rain[i] ?? 0);
      const frostRisk: DailyForecast['frostRisk'] = min <= 0 ? 'high' : min <= 2 ? 'watch' : 'none';
      return { date, minTempC: min, maxTempC: max, precipitationMm: precipitation, frostRisk };
    });

    return { source: 'open-meteo', daily };
  } catch {
    return { source: 'fallback', daily: [] };
  }
}
