/**
 * Shared types for Home Assistant connection settings (#94).
 * The DB table is defined in db/schema.ts (`haConnectionSettings`).
 */
export interface HaConnectionSettingsRow {
  userId: number;
  method: 'webhook' | 'mqtt';
  haBaseUrl: string;
  haToken: string;
  webhookUrl: string;
  webhookSecret: string;
  mqttBroker: string;
  mqttUser: string;
  mqttPassword: string;
  mqttBaseTopic: string;
  enabled: boolean;
  lastSyncAt: string | null;
  updatedAt: string;
}

export function isMqttMethod(method: string | undefined): method is 'mqtt' {
  return method === 'mqtt';
}
