/**
 * Typed API client — thin fetch wrapper around /api/v1/.
 * In production, nginx proxies /api to the Fastify container (same origin).
 * In dev, Vite proxies /api to localhost:3000.
 */

import { settingsStore } from './stores/index.js';

let _apiKey = '';
settingsStore.subscribe(s => { _apiKey = s.apiKey; });

async function request<T>(
  method: string,
  path: string,
  body?: unknown,
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (_apiKey) {
    headers['Authorization'] = `Bearer ${_apiKey}`;
  }

  const res = await fetch(`/api/v1${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  if (res.status === 204) return undefined as T;

    let data: unknown;
    try {
      data = await res.json();
    } catch {
      throw new Error(`API error ${res.status}: server returned a non-JSON response`);
    }
    if (!res.ok) {
      throw new Error((data as { error?: string })?.error ?? `API error ${res.status}`);
  }
  return data as T;
}

const get_ = <T>(path: string, params?: Record<string, string | number | boolean | undefined>) => {
  const url = params
    ? `${path}?${new URLSearchParams(
        Object.fromEntries(
          Object.entries(params)
            .filter(([, v]) => v !== undefined)
            .map(([k, v]) => [k, String(v)])
        )
      )}`
    : path;
  return request<T>('GET', url);
};

type Paginated<T> = {
  data: T[];
  total: number;
  limit: number;
  offset: number;
};

const getCollection = async <T>(
  path: string,
  params?: Record<string, string | number | boolean | undefined>,
): Promise<T[]> => {
  const response = await get_<T[] | Paginated<T>>(path, params);
  return Array.isArray(response) ? response : response.data;
};

const post = <T>(path: string, body: unknown) => request<T>('POST', path, body);
const put = <T>(path: string, body: unknown) => request<T>('PUT', path, body);
const patch = <T>(path: string, body: unknown) => request<T>('PATCH', path, body);
const del = <T>(path: string) => request<T>('DELETE', path);

import type {
  Garden, GardenCell, PlantTemplate, Planting,
  Task, HarvestEntry, IrrigationZone, Observation,
  LawnZone,
  Guide,
  SuccessionSchedule, SeedingEvent, CareSchedule,
  SeedVendor, SeedListing, Variety,
  AnimalGroup, Animal, AnimalHealthRecord, ProductionLog, BreedingRecord,
  Hive, HiveInspection, HoneyHarvest, HiveTreatment, QueenEvent,
  PreservationBatch, PreservationInventoryItem,
  Equipment, MaintenanceRecord, MaintenanceSchedule,
  DailyForecast, Recommendation, TrendInsight,
  DesignDoc, DesignLayer, DesignEntity, DesignSnapshot, DesignTemplate,
  DesignSnapshotSummary, DesignSnapshotRestoreResult, DesignSnapshotCompareResult,
  DesignValidationResult, DesignEstimateResult,
  Homestead, Parcel, Zone,
  HaConnectionSettings,
} from './types.js';

// ── Gardens ───────────────────────────────────────────────────────────────────
export const api = {
  gardens: {
    list: () => getCollection<Garden>('/gardens'),
    get: (id: number) => get_<Garden>(`/gardens/${id}`),
    create: (data: Partial<Garden>) => post<Garden>('/gardens', data),
    update: (id: number, data: Partial<Garden>) => patch<Garden>(`/gardens/${id}`, data),
    delete: (id: number) => del<void>(`/gardens/${id}`),
    resize: (id: number, rows: number, cols: number) => post<{ ok: boolean }>(`/gardens/${id}/resize`, { rows, cols }),
    archiveSeason: (id: number, seasonYear: string) => post<{ ok: boolean; archived: number }>(`/gardens/${id}/archive-season`, { seasonYear }),

    cells: {
      list: (gardenId: number) => get_<GardenCell[]>(`/gardens/${gardenId}/cells`),
      bulkUpdate: (gardenId: number, cells: Array<{ row: number; col: number } & Partial<GardenCell>>) =>
        patch<{ ok: boolean }>(`/gardens/${gardenId}/cells`, cells),
      update: (gardenId: number, row: number, col: number, data: Partial<GardenCell>) =>
        patch<GardenCell>(`/gardens/${gardenId}/cells/${row}/${col}`, data),
    },

    irrigation: {
      list: (gardenId: number) => get_<IrrigationZone[]>(`/gardens/${gardenId}/irrigation`),
      create: (gardenId: number, data: Partial<IrrigationZone>) => post<IrrigationZone>(`/gardens/${gardenId}/irrigation`, data),
    },

    lawnZones: {
      list: (gardenId: number) => get_<LawnZone[]>(`/gardens/${gardenId}/lawn-zones`),
      create: (gardenId: number, data: Partial<LawnZone>) => post<LawnZone>(`/gardens/${gardenId}/lawn-zones`, data),
      update: (gardenId: number, zoneId: number, data: Partial<LawnZone>) => patch<LawnZone>(`/gardens/${gardenId}/lawn-zones/${zoneId}`, data),
      delete: (gardenId: number, zoneId: number) => del<void>(`/gardens/${gardenId}/lawn-zones/${zoneId}`),
    },

    design: {
      get: (gardenId: number) => get_<any>(`/gardens/${gardenId}/design`),
      update: (gardenId: number, data: { title?: string; description?: string; metadata?: Record<string, unknown>; revision: number }) =>
        put<any>(`/gardens/${gardenId}/design`, data),
      layers: {
        create: (gardenId: number, data: any) => post<any>(`/gardens/${gardenId}/design/layers`, data),
        update: (gardenId: number, layerId: number, data: any) => put<any>(`/gardens/${gardenId}/design/layers/${layerId}`, data),
        background: (gardenId: number, layerId: number, data: {
          backgroundImageUrl?: string | null;
          backgroundOpacity?: number;
          backgroundOffsetX?: number;
          backgroundOffsetY?: number;
          backgroundScaleX?: number;
          backgroundScaleY?: number;
          backgroundRotationDeg?: number;
        }) => post<any>(`/gardens/${gardenId}/design/layers/${layerId}/background`, data),
        delete: (gardenId: number, layerId: number) => del<{ success: boolean; id: number }>(`/gardens/${gardenId}/design/layers/${layerId}`),
      },
      entities: {
        create: (gardenId: number, data: any) => post<any>(`/gardens/${gardenId}/design/entities`, data),
        update: (gardenId: number, entityId: number, data: any) => put<any>(`/gardens/${gardenId}/design/entities/${entityId}`, data),
        delete: (gardenId: number, entityId: number) => del<{ success: boolean; id: number }>(`/gardens/${gardenId}/design/entities/${entityId}`),
      },
      templates: {
        list: (gardenId: number) => get_<{ templates: DesignTemplate[] }>(`/gardens/${gardenId}/design/templates`),
        apply: (gardenId: number, templateKey: string, data?: { replaceExisting?: boolean }) =>
          post<{ appliedTemplateKey: string; layers: DesignLayer[]; entities: DesignEntity[] }>(
            `/gardens/${gardenId}/design/templates/${templateKey}/apply`,
            data ?? {}
          ),
      },
      validate: (gardenId: number) => get_<DesignValidationResult>(`/gardens/${gardenId}/design/validate`),
      estimate: (gardenId: number, params?: { costPerCell?: number }) =>
        get_<DesignEstimateResult>(`/gardens/${gardenId}/design/estimate`, params),
      snapshots: {
        create: (gardenId: number, data: { name: string; description?: string; designState: Record<string, unknown> }) =>
          post<DesignSnapshot>(`/gardens/${gardenId}/design/snapshots`, data),
        list: (gardenId: number) =>
          get_<{ snapshots: DesignSnapshotSummary[] }>(`/gardens/${gardenId}/design/snapshots`),
        get: (gardenId: number, snapshotId: number) =>
          get_<DesignSnapshot>(`/gardens/${gardenId}/design/snapshots/${snapshotId}`),
        restore: (gardenId: number, snapshotId: number) =>
          post<DesignSnapshotRestoreResult>(`/gardens/${gardenId}/design/snapshots/${snapshotId}/restore`, {}),
        compare: (gardenId: number, aId: number, bId: number) =>
          get_<DesignSnapshotCompareResult>(`/gardens/${gardenId}/design/snapshots/${aId}/compare/${bId}`),
      },
      spatial: {
        get: (gardenId: number) => get_<{ homestead: Homestead; parcels: Parcel[]; zones: Zone[] }>(`/gardens/${gardenId}/design/spatial`),
        updateHomestead: (gardenId: number, data: {
          name?: string;
          boundaryGeoJson?: string;
          geoOriginLat?: number | null;
          geoOriginLng?: number | null;
          geoRotationDeg?: number;
          metadata?: Record<string, unknown>;
        }) => put<Homestead>(`/gardens/${gardenId}/design/spatial/homestead`, data),
        createParcel: (gardenId: number, data: {
          name?: string;
          parcelType?: string;
          boundaryGeoJson?: string;
          centroidLat?: number | null;
          centroidLng?: number | null;
          metadata?: Record<string, unknown>;
        }) => post<Parcel>(`/gardens/${gardenId}/design/spatial/parcels`, data),
        updateParcel: (gardenId: number, parcelId: number, data: {
          name?: string;
          parcelType?: string;
          boundaryGeoJson?: string;
          centroidLat?: number | null;
          centroidLng?: number | null;
          metadata?: Record<string, unknown>;
        }) => put<Parcel>(`/gardens/${gardenId}/design/spatial/parcels/${parcelId}`, data),
        deleteParcel: (gardenId: number, parcelId: number) => del<{ success: boolean; id: number }>(`/gardens/${gardenId}/design/spatial/parcels/${parcelId}`),
        createZone: (gardenId: number, data: {
          parcelId: number;
          gardenId?: number | null;
          name?: string;
          zoneType?: string;
          boundaryGeoJson?: string;
          metadata?: Record<string, unknown>;
        }) => post<Zone>(`/gardens/${gardenId}/design/spatial/zones`, data),
        updateZone: (gardenId: number, zoneId: number, data: {
          parcelId?: number;
          gardenId?: number | null;
          name?: string;
          zoneType?: string;
          boundaryGeoJson?: string;
          metadata?: Record<string, unknown>;
        }) => put<Zone>(`/gardens/${gardenId}/design/spatial/zones/${zoneId}`, data),
        deleteZone: (gardenId: number, zoneId: number) => del<{ success: boolean; id: number }>(`/gardens/${gardenId}/design/spatial/zones/${zoneId}`),
      },
    },

    plantings: {
      list: (gardenId: number, params?: { status?: string; year?: number }) =>
        get_<Planting[]>(`/gardens/${gardenId}/plantings`, params),
      create: (gardenId: number, data: Partial<Planting>) => post<Planting>(`/gardens/${gardenId}/plantings`, data),
    },

    succession: {
      list: (gardenId: number) => get_<SuccessionSchedule[]>(`/gardens/${gardenId}/succession`),
      create: (gardenId: number, data: unknown) => post<SuccessionSchedule>(`/gardens/${gardenId}/succession`, data),
      seedingEvents: (gardenId: number, params?: { done?: boolean }) =>
        get_<SeedingEvent[]>(`/gardens/${gardenId}/seeding-events`, params),
    },
  },

  plants: {
    list: (params?: { category?: string; cropFamily?: string; zone?: number; q?: string; isPerennial?: boolean; plantType?: string; genus?: string }) =>
      getCollection<PlantTemplate>('/plants', params),
    get: (id: number) => get_<PlantTemplate>(`/plants/${id}`),
    getBySlug: (slug: string) => get_<PlantTemplate>(`/plants/slug/${slug}`),
    taxonomy: () => get_<{
      total: number;
      withTaxonomy: number;
      genera: Array<{ genus: string; speciesCount: number; plants: Array<{ id: number; slug: string; name: string; emoji: string; binomial: string; plantType: string }> }>;
      families: Array<{ family: string; count: number }>;
    }>('/plants/taxonomy'),
    create: (data: Partial<PlantTemplate>) => post<PlantTemplate>('/plants', data),
    update: (id: number, data: Partial<PlantTemplate>) => patch<PlantTemplate>(`/plants/${id}`, data),
    delete: (id: number) => del<void>(`/plants/${id}`),
    careSchedules: (id: number) => get_<CareSchedule[]>(`/plants/${id}/care-schedules`),
  },

  plantings: {
    update: (id: number, data: Partial<Planting>) => patch<Planting>(`/plantings/${id}`, data),
    delete: (id: number) => del<void>(`/plantings/${id}`),
  },

  tasks: {
    list: (params?: { gardenId?: number; varietyId?: number; done?: boolean; category?: string; filter?: string; parcelId?: number; zoneId?: number }) =>
      getCollection<Task>('/tasks', params),
    create: (data: Partial<Task>) => post<Task>('/tasks', data),
    update: (id: number, data: Partial<Task>) => patch<Task>(`/tasks/${id}`, data),
    delete: (id: number) => del<void>(`/tasks/${id}`),
    bulkCreate: (tasks: Partial<Task>[]) => post<Task[]>('/tasks/bulk', tasks),
  },

  harvest: {
    list: (params?: { gardenId?: number; plantTemplateId?: number; varietyId?: number; from?: string; to?: string }) =>
      getCollection<HarvestEntry>('/harvest', params),
    create: (data: Partial<HarvestEntry>) => post<HarvestEntry>('/harvest', data),
    update: (id: number, data: Partial<HarvestEntry>) => patch<HarvestEntry>(`/harvest/${id}`, data),
    delete: (id: number) => del<void>(`/harvest/${id}`),
    stats: () => get_<{
      totalEntries: number;
      byPlant: Array<{ plantTemplateId: number; name: string; emoji: string; totalLb: number; count: number; avgQuality: number }>;
    }>('/harvest/stats'),
  },

  observations: {
    list: (params?: { gardenId?: number; tag?: string; plantingId?: number; varietyId?: number; parcelId?: number; zoneId?: number }) =>
      getCollection<Observation>('/observations', params),
    create: (data: Partial<Observation>) => post<Observation>('/observations', data),
    update: (id: number, data: Partial<Observation>) => patch<Observation>(`/observations/${id}`, data),
    delete: (id: number) => del<void>(`/observations/${id}`),
  },

  irrigation: {
    update: (id: number, data: Partial<IrrigationZone>) => patch<IrrigationZone>(`/irrigation/${id}`, data),
    delete: (id: number) => del<void>(`/irrigation/${id}`),
    syncToHa: (id: number, data: { ha_entity_id: string | null; ha_controller_id?: string | null; ha_zone_id?: string | null }) =>
      post<IrrigationZone>(`/irrigation/${id}/sync-to-ha`, data),
    wateringStart: (id: number) => post<{ ok: boolean; wateringStatus: string }>(`/irrigation/${id}/watering/start`, {}),
    wateringStop: (id: number) => post<{ ok: boolean; wateringStatus: string }>(`/irrigation/${id}/watering/stop`, {}),
    syncStatus: (gardenId: number) =>
      get_<{
        wateringDriver: string;
        controllers: Record<string, { status: string | null; currentZone: unknown; nextZone: unknown; zoneCount: number | null; sequences: Array<{ name: string; enabled: boolean; status: string; suspended: string | null; start: string | null }> } | null>;
        rain: {
          dailyRainIn: number | null;
          rain24hIn: number | null;
          rainfallIntensity: string | null;
          ws90CreditedRainIn: number | null;
          skipThresholdIn: number | null;
          lastUpdated: string | null;
        } | null;
        zones: Array<{ id: number; name: string; haEntityId: string | null; haControllerId: string | null; haZoneId: string | null; iuEntityId: string | null; controllable: boolean; siBucketEntityId: string | null; lastWateredAt: string | null; nextScheduledAt: string | null; wateringStatus: string | null; lastDurationSeconds: number | null; isLinked: boolean; wateringDecision: 'approved' | 'skip_rain' | 'watch_bucket' | 'manual' }>;
      }>(`/gardens/${gardenId}/irrigation/sync-status`),
  },

  succession: {
    delete: (id: number) => del<void>(`/succession/${id}`),
    updateSeedingEvent: (id: number, data: Partial<SeedingEvent>) => patch<SeedingEvent>(`/seeding-events/${id}`, data),
  },

  care: {
    list: (params?: { month?: number; careType?: string; thisMonth?: boolean }) =>
      getCollection<CareSchedule>('/care-schedules', params),
    create: (data: Partial<CareSchedule>) => post<CareSchedule>('/care-schedules', data),
    update: (id: number, data: Partial<CareSchedule>) => patch<CareSchedule>(`/care-schedules/${id}`, data),
    delete: (id: number) => del<void>(`/care-schedules/${id}`),
  },

  guides: {
    list: (params?: { category?: string; q?: string; featured?: boolean }) =>
      getCollection<Guide>('/guides', params),
    get: (slug: string) => get_<Guide>(`/guides/${slug}`),
    create: (data: Partial<Guide>) => post<Guide>('/guides', data),
    update: (id: number, data: Partial<Guide>) => patch<Guide>(`/guides/${id}`, data),
    delete: (id: number) => del<void>(`/guides/${id}`),
  },

  weather: {
    forecast: (gardenId: number) => get_<{ source: string; daily: DailyForecast[] }>('/weather/forecast', { gardenId }),
  },

  recommendations: {
    today: (
      gardenId: number,
      scope?: { parcelId?: number | null; zoneId?: number | null },
    ) =>
      get_<Recommendation[]>('/recommendations/today', {
        gardenId,
        ...(scope?.parcelId != null ? { parcelId: scope.parcelId } : {}),
        ...(scope?.zoneId != null ? { zoneId: scope.zoneId } : {}),
      }),
  },

  insights: {
    trends: (gardenId: number) => get_<TrendInsight[]>('/insights/trends', { gardenId }),
  },

  featureFlags: {
    list: () => get_<Record<string, boolean>>('/feature-flags'),
  },

  // ── Home Assistant integration (#92/#94/#95/#96) ───────────────────────────
  homeAssistant: {
    getSettings: () => get_<HaConnectionSettings>('/ha/connection'),
    saveSettings: (data: Partial<HaConnectionSettings>) => put<{ ok: boolean; mqttConnected: boolean }>('/ha/connection', data),
    test: () => post<{ ok: boolean; reachable?: boolean; connected?: boolean; method?: string; status?: number; error?: string }>('/ha/connection/test', {}),
    webhookUrl: () => get_<{ url: string }>('/webhooks/ha/url'),
    syncEntities: () => post<{ ok: boolean; total: number; published: number; failed: number; failures?: string[] }>('/integrations/home-assistant/sync-entities', {}),
  },

  seedVendors: {
    list: () => getCollection<SeedVendor>('/seed-vendors'),
    get: (id: number) => get_<SeedVendor>(`/seed-vendors/${id}`),
    create: (data: Partial<SeedVendor>) => post<SeedVendor>('/seed-vendors', data),
    update: (id: number, data: Partial<SeedVendor>) => patch<SeedVendor>(`/seed-vendors/${id}`, data),
    delete: (id: number) => del<void>(`/seed-vendors/${id}`),
  },

  seedListings: {
    list: (params?: { plantTemplateId?: number; seedVendorId?: number; varietyId?: number; isOrganic?: boolean; isHeirloom?: boolean }) =>
      getCollection<SeedListing>('/seed-listings', params),
    create: (data: Partial<SeedListing>) => post<SeedListing>('/seed-listings', data),
    update: (id: number, data: Partial<SeedListing>) => patch<SeedListing>(`/seed-listings/${id}`, data),
    delete: (id: number) => del<void>(`/seed-listings/${id}`),
    forPlant: (plantId: number) => getCollection<SeedListing>(`/plants/${plantId}/seed-listings`),
  },

  varieties: {
    list: (params?: { plantTemplateId?: number; q?: string }) =>
      getCollection<Variety>('/varieties', params),
    get: (id: number) => get_<Variety>(`/varieties/${id}`),
    getContext: (id: number) => get_<{
      variety: Variety;
      seedListings: SeedListing[];
      plantings: Planting[];
      tasks: Task[];
      harvestEntries: HarvestEntry[];
      observations: Observation[];
    }>(`/varieties/${id}/context`),
    create: (data: Partial<Variety>) => post<Variety>('/varieties', data),
    import: (data: { rows: Array<Record<string, unknown>>; mergeExisting?: boolean }) =>
      post<{ created: number; updated: number; skipped: number; processed: number; errors: Array<{ index: number; error: string }> }>(
        '/varieties/import',
        data,
      ),
    update: (id: number, data: Partial<Variety>) => patch<Variety>(`/varieties/${id}`, data),
    delete: (id: number) => del<void>(`/varieties/${id}`),
  },

  // ── Livestock ─────────────────────────────────────────────────────────────

  livestock: {
    groups: {
      list: () => get_<AnimalGroup[]>('/livestock/groups'),
      get: (id: number) => get_<AnimalGroup>(`/livestock/groups/${id}`),
      create: (data: Partial<AnimalGroup>) => post<AnimalGroup>('/livestock/groups', data),
      update: (id: number, data: Partial<AnimalGroup>) => patch<AnimalGroup>(`/livestock/groups/${id}`, data),
      delete: (id: number) => del<void>(`/livestock/groups/${id}`),
    },
    animals: {
      list: (params?: { groupId?: number; status?: string; species?: string }) =>
        get_<Animal[]>('/livestock/animals', params),
      get: (id: number) => get_<Animal>(`/livestock/animals/${id}`),
      create: (data: Partial<Animal>) => post<Animal>('/livestock/animals', data),
      update: (id: number, data: Partial<Animal>) => patch<Animal>(`/livestock/animals/${id}`, data),
      delete: (id: number) => del<void>(`/livestock/animals/${id}`),
    },
    health: {
      list: (params?: { animalId?: number; groupId?: number; recordType?: string }) =>
        get_<AnimalHealthRecord[]>('/livestock/health', params),
      create: (data: Partial<AnimalHealthRecord>) => post<AnimalHealthRecord>('/livestock/health', data),
      update: (id: number, data: Partial<AnimalHealthRecord>) => patch<AnimalHealthRecord>(`/livestock/health/${id}`, data),
      delete: (id: number) => del<void>(`/livestock/health/${id}`),
    },
    production: {
      list: (params?: { groupId?: number; from?: string; to?: string }) =>
        get_<ProductionLog[]>('/livestock/production', params),
      stats: (params?: { groupId?: number; from?: string; to?: string }) =>
        get_<{ totalEntries: number; byType: unknown[] }>('/livestock/production/stats', params),
      create: (data: Partial<ProductionLog>) => post<ProductionLog>('/livestock/production', data),
      update: (id: number, data: Partial<ProductionLog>) => patch<ProductionLog>(`/livestock/production/${id}`, data),
      delete: (id: number) => del<void>(`/livestock/production/${id}`),
    },
    breeding: {
      list: (params?: { groupId?: number }) => get_<BreedingRecord[]>('/livestock/breeding', params),
      create: (data: Partial<BreedingRecord>) => post<BreedingRecord>('/livestock/breeding', data),
      update: (id: number, data: Partial<BreedingRecord>) => patch<BreedingRecord>(`/livestock/breeding/${id}`, data),
      delete: (id: number) => del<void>(`/livestock/breeding/${id}`),
    },
  },

  // ── Beekeeping ────────────────────────────────────────────────────────────

  beekeeping: {
    hives: {
      list: () => get_<Hive[]>('/beekeeping/hives'),
      get: (id: number) => get_<Hive>(`/beekeeping/hives/${id}`),
      create: (data: Partial<Hive>) => post<Hive>('/beekeeping/hives', data),
      update: (id: number, data: Partial<Hive>) => patch<Hive>(`/beekeeping/hives/${id}`, data),
      delete: (id: number) => del<void>(`/beekeeping/hives/${id}`),
    },
    inspections: {
      list: (params?: { hiveId?: number; from?: string; to?: string }) =>
        get_<HiveInspection[]>('/beekeeping/inspections', params),
      create: (data: Partial<HiveInspection>) => post<HiveInspection>('/beekeeping/inspections', data),
      update: (id: number, data: Partial<HiveInspection>) => patch<HiveInspection>(`/beekeeping/inspections/${id}`, data),
      delete: (id: number) => del<void>(`/beekeeping/inspections/${id}`),
    },
    honey: {
      list: (params?: { hiveId?: number }) => get_<HoneyHarvest[]>('/beekeeping/honey', params),
      stats: () => get_<{ totalHarvests: number; totalNetLb: number; totalWaxLb: number; totalJars: number; totalFrames: number }>('/beekeeping/honey/stats'),
      create: (data: Partial<HoneyHarvest>) => post<HoneyHarvest>('/beekeeping/honey', data),
      update: (id: number, data: Partial<HoneyHarvest>) => patch<HoneyHarvest>(`/beekeeping/honey/${id}`, data),
      delete: (id: number) => del<void>(`/beekeeping/honey/${id}`),
    },
    treatments: {
      list: (params?: { hiveId?: number }) => get_<HiveTreatment[]>('/beekeeping/treatments', params),
      create: (data: Partial<HiveTreatment>) => post<HiveTreatment>('/beekeeping/treatments', data),
      update: (id: number, data: Partial<HiveTreatment>) => patch<HiveTreatment>(`/beekeeping/treatments/${id}`, data),
      delete: (id: number) => del<void>(`/beekeeping/treatments/${id}`),
    },
    queens: {
      list: (params?: { hiveId?: number }) => get_<QueenEvent[]>('/beekeeping/queens', params),
      create: (data: Partial<QueenEvent>) => post<QueenEvent>('/beekeeping/queens', data),
      update: (id: number, data: Partial<QueenEvent>) => patch<QueenEvent>(`/beekeeping/queens/${id}`, data),
      delete: (id: number) => del<void>(`/beekeeping/queens/${id}`),
    },
  },

  // ── Food Preservation ─────────────────────────────────────────────────────

  preservation: {
    batches: {
      list: (params?: { method?: string; gardenId?: number; from?: string; to?: string }) =>
        get_<PreservationBatch[]>('/preservation/batches', params),
      get: (id: number) => get_<PreservationBatch>(`/preservation/batches/${id}`),
      stats: () => get_<{ totalBatches: number; totalContainers: number; totalProduceLbs: number; byMethod: unknown[] }>('/preservation/batches/stats'),
      create: (data: Partial<PreservationBatch>) => post<PreservationBatch>('/preservation/batches', data),
      update: (id: number, data: Partial<PreservationBatch>) => patch<PreservationBatch>(`/preservation/batches/${id}`, data),
      delete: (id: number) => del<void>(`/preservation/batches/${id}`),
    },
    inventory: {
      list: (params?: { storageLocation?: string; condition?: string; includeEmpty?: boolean }) =>
        get_<PreservationInventoryItem[]>('/preservation/inventory', params),
      create: (data: Partial<PreservationInventoryItem>) => post<PreservationInventoryItem>('/preservation/inventory', data),
      update: (id: number, data: Partial<PreservationInventoryItem>) => patch<PreservationInventoryItem>(`/preservation/inventory/${id}`, data),
      delete: (id: number) => del<void>(`/preservation/inventory/${id}`),
    },
  },

  // ── Equipment & Maintenance ───────────────────────────────────────────────

  equipment: {
    list: (params?: { category?: string; condition?: string }) => get_<Equipment[]>('/equipment', params),
    get: (id: number) => get_<Equipment>(`/equipment/${id}`),
    create: (data: Partial<Equipment>) => post<Equipment>('/equipment', data),
    update: (id: number, data: Partial<Equipment>) => patch<Equipment>(`/equipment/${id}`, data),
    delete: (id: number) => del<void>(`/equipment/${id}`),
    maintenance: (id: number) => get_<MaintenanceRecord[]>(`/equipment/${id}/maintenance`),
    schedules: (id: number) => get_<MaintenanceSchedule[]>(`/equipment/${id}/schedules`),
    homebox: {
      test: (data?: { baseUrl?: string; token?: string }) =>
        post<{ ok: boolean; baseUrl: string; reachable: boolean; sampleTotalItems: number | null }>('/integrations/homebox/test', data ?? {}),
      sync: (data?: { baseUrl?: string; token?: string; q?: string; dryRun?: boolean }) =>
        post<{ ok: boolean; dryRun: boolean; sourceCount: number; created: number; updated: number; skipped: number; query: string | null }>('/integrations/homebox/sync', data ?? {}),
    },
  },

  maintenance: {
    records: {
      list: (params?: { equipmentId?: number; serviceType?: string }) =>
        get_<MaintenanceRecord[]>('/maintenance/records', params),
      create: (data: Partial<MaintenanceRecord>) => post<MaintenanceRecord>('/maintenance/records', data),
      update: (id: number, data: Partial<MaintenanceRecord>) => patch<MaintenanceRecord>(`/maintenance/records/${id}`, data),
      delete: (id: number) => del<void>(`/maintenance/records/${id}`),
    },
    schedules: {
      list: (params?: { equipmentId?: number; overdue?: boolean }) =>
        get_<MaintenanceSchedule[]>('/maintenance/schedules', params),
      create: (data: Partial<MaintenanceSchedule>) => post<MaintenanceSchedule>('/maintenance/schedules', data),
      update: (id: number, data: Partial<MaintenanceSchedule>) => patch<MaintenanceSchedule>(`/maintenance/schedules/${id}`, data),
      delete: (id: number) => del<void>(`/maintenance/schedules/${id}`),
    },
  },

  // ── Spatial Hierarchy (Phase H1) ─────────────────────────────────────────────
  homesteads: {
    list: () => getCollection<Homestead>('/homesteads'),
    get: (id: number) => get_<Homestead>(`/homesteads/${id}`),
    create: (data: Partial<Homestead>) => post<Homestead>('/homesteads', data),
    update: (id: number, data: Partial<Homestead>) => patch<Homestead>(`/homesteads/${id}`, data),
    delete: (id: number) => del<void>(`/homesteads/${id}`),
    gardens: (id: number) => get_<Garden[]>(`/homesteads/${id}/gardens`),
  },

  parcels: {
    list: () => getCollection<Parcel>('/parcels'),
    get: (id: number) => get_<Parcel>(`/parcels/${id}`),
    create: (data: Partial<Parcel>) => post<Parcel>('/parcels', data),
    update: (id: number, data: Partial<Parcel>) => patch<Parcel>(`/parcels/${id}`, data),
    delete: (id: number) => del<void>(`/parcels/${id}`),
  },

  zones: {
    list: () => getCollection<Zone>('/zones'),
    get: (id: number) => get_<Zone>(`/zones/${id}`),
    create: (data: Partial<Zone>) => post<Zone>('/zones', data),
    update: (id: number, data: Partial<Zone>) => patch<Zone>(`/zones/${id}`, data),
    delete: (id: number) => del<void>(`/zones/${id}`),
  },
};
