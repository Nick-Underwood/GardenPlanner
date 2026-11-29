<script lang="ts">
  import { onMount } from 'svelte';
  import { api } from '$lib/api.js';
  import { toast } from '$lib/stores/index.js';
  import type { HaConnectionSettings, HaIntegrationMethod } from '$lib/types.js';

  let loading = true;
  let error = '';
  let saving = false;
  let testing = false;
  let testResult: string | null = null;

  const blank: HaConnectionSettings = {
    configured: false,
    method: 'webhook',
    enabled: false,
    haBaseUrl: '',
    haToken: '',
    webhookUrl: '',
    webhookSecret: '',
    mqttBroker: '',
    mqttUser: '',
    mqttPassword: '',
    mqttBaseTopic: 'gardenplanner',
    lastSyncAt: null,
    updatedAt: null,
    hasHaToken: false,
    hasWebhookSecret: false,
    hasMqttPassword: false,
    mqttConnected: false,
  };

  let form = { ...blank };
  // local secret fields the user is typing (server returns hasSecret, not the value)
  let haTokenInput = '';
  let webhookSecretInput = '';
  let mqttPasswordInput = '';
  let webhookPublicUrl = '';
  let copied = false;

  function applySettings(s: HaConnectionSettings) {
    form = {
      ...blank,
      ...s,
      // never seed secret fields with returned (empty) values; only send when user types
      haToken: '',
      webhookSecret: '',
      mqttPassword: '',
    };
    haTokenInput = '';
    webhookSecretInput = '';
    mqttPasswordInput = '';
  }

  async function load() {
    loading = true;
    error = '';
    try {
      const s = await api.homeAssistant.getSettings();
      applySettings(s);
      try {
        const u = await api.homeAssistant.webhookUrl();
        webhookPublicUrl = u.url;
      } catch {
        webhookPublicUrl = '';
      }
    } catch (e: unknown) {
      error = (e as Error).message;
    } finally {
      loading = false;
    }
  }

  onMount(load);

  $: isMqtt = form.method === 'mqtt';

  async function save() {
    saving = true;
    testResult = null;
    try {
      const payload: Record<string, unknown> = {
        method: form.method,
        enabled: form.enabled,
        haBaseUrl: form.haBaseUrl,
        webhookUrl: form.webhookUrl,
        mqttBroker: form.mqttBroker,
        mqttUser: form.mqttUser,
        mqttBaseTopic: form.mqttBaseTopic || 'gardenplanner',
      };
      // only send secrets the user actually entered
      if (haTokenInput) payload.haToken = haTokenInput;
      if (webhookSecretInput) payload.webhookSecret = webhookSecretInput;
      if (mqttPasswordInput) payload.mqttPassword = mqttPasswordInput;

      const res = await api.homeAssistant.saveSettings(payload as Partial<HaConnectionSettings>);
      form.mqttConnected = res.mqttConnected;
      form.configured = true;
      toast('Home Assistant connection saved', 'success');
      // clear secret inputs after save
      haTokenInput = '';
      webhookSecretInput = '';
      mqttPasswordInput = '';
    } catch (e: unknown) {
      toast((e as Error).message, 'error');
    } finally {
      saving = false;
    }
  }

  async function test() {
    testing = true;
    testResult = null;
    try {
      const res = await api.homeAssistant.test();
      if (res.method === 'mqtt') {
        testResult = res.connected ? 'MQTT broker connected ✓' : 'MQTT connection failed — check broker URL / credentials';
      } else {
        testResult = res.ok ? `Webhook/HA reachable ✓ (HTTP ${res.status ?? 'ok'})` : `Unreachable: ${res.error ?? 'unknown'}`;
      }
      if (!res.ok && res.method !== 'mqtt') testResult = `Reachable check failed: ${res.error ?? 'unknown'}`;
    } catch (e: unknown) {
      testResult = `Test failed: ${(e as Error).message}`;
    } finally {
      testing = false;
    }
  }

  let syncing = false;
  let syncResult: string | null = null;

  // #99 — Entity sync: push gardens + plants into HA as namespaced sensors.
  async function syncToHa() {
    syncing = true;
    syncResult = null;
    try {
      const res = await api.homeAssistant.syncEntities();
      syncResult = res.failed === 0
        ? `Synced ${res.published} entit${res.published === 1 ? 'y' : 'ies'} to Home Assistant ✓`
        : `Synced ${res.published}/${res.total}; ${res.failed} failed. ${res.failures?.[0] ?? ''}`;
      if (res.failed === 0) toast('GardenPlanner entities published to Home Assistant', 'success');
      else toast(syncResult, 'error');
    } catch (e: unknown) {
      syncResult = `Sync failed: ${(e as Error).message}`;
      toast(syncResult, 'error');
    } finally {
      syncing = false;
    }
  }

  async function copyWebhook() {
    if (!webhookPublicUrl) return;
    try {
      await navigator.clipboard.writeText(webhookPublicUrl);
      copied = true;
      setTimeout(() => (copied = false), 1500);
    } catch {
      copied = false;
    }
  }

  function setMethod(m: HaIntegrationMethod) {
    form.method = m;
  }
</script>

<div class="page-header">
  <div>
    <h1>Home Assistant</h1>
    <p class="subtitle">Connect GardenPlanner to your local-first Home Assistant for irrigation control &amp; sensor ingestion.</p>
  </div>
</div>

{#if loading}
  <div class="card empty-state"><p>Loading connection settings…</p></div>
{:else if error}
  <div class="card empty-state"><p class="error">Failed to load: {error}</p></div>
{:else}
  <div class="card" style="max-width:720px">
    <!-- Method selector -->
    <div class="field">
      <span class="label">Integration method</span>
      <div class="method-toggle">
        <button class="method-btn" class:is-active={form.method === 'webhook'} on:click={() => setMethod('webhook')}>
          <strong>Webhook</strong>
          <small>GP pushes to HA + HA posts signed events back</small>
        </button>
        <button class="method-btn" class:is-active={isMqtt} on:click={() => setMethod('mqtt')}>
          <strong>MQTT</strong>
          <small>Local broker — discovery + state, no HA token needed</small>
        </button>
      </div>
    </div>

    <div class="field">
      <label class="switch-row">
        <input type="checkbox" bind:checked={form.enabled} />
        <span>Enable integration</span>
      </label>
    </div>

    {#if isMqtt}
      <div class="field">
        <span class="label">MQTT broker URL</span>
        <input bind:value={form.mqttBroker} placeholder="mqtt://192.168.1.50:1883" style="width:100%" />
      </div>
      <div class="grid-2">
        <div class="field">
          <span class="label">Username (optional)</span>
          <input bind:value={form.mqttUser} placeholder="username" style="width:100%" />
        </div>
        <div class="field">
          <span class="label">
            Password {form.hasMqttPassword ? '(already set — leave blank to keep)' : '(optional)'}
          </span>
          <input type="password" bind:value={mqttPasswordInput} placeholder={form.hasMqttPassword ? '••••••••' : 'password'} style="width:100%" />
        </div>
      </div>
      <div class="field">
        <span class="label">Base topic</span>
        <input bind:value={form.mqttBaseTopic} placeholder="gardenplanner" style="width:100%" />
      </div>
      {#if form.mqttConnected}
        <p class="status ok">● Connected to broker</p>
      {:else if form.configured}
        <p class="status warn">○ Not connected — save to (re)connect</p>
      {/if}
    {:else}
      <div class="field">
        <span class="label">Home Assistant base URL</span>
        <input bind:value={form.haBaseUrl} placeholder="http://192.168.1.50:8123" style="width:100%" />
      </div>
      <div class="field">
        <span class="label">Long-lived access token {form.hasHaToken ? '(already set — leave blank to keep)' : ''}</span>
        <input type="password" bind:value={haTokenInput} placeholder={form.hasHaToken ? '••••••••' : 'paste token'} style="width:100%" />
      </div>
      <div class="field">
        <span class="label">Webhook secret {form.hasWebhookSecret ? '(already set — leave blank to keep)' : ''}</span>
        <input type="password" bind:value={webhookSecretInput} placeholder={form.hasWebhookSecret ? '••••••••' : 'shared secret for signed events'} style="width:100%" />
      </div>
      <div class="field">
        <span class="label">Inbound webhook endpoint (configure this in HA)</span>
        <div class="webhook-row">
          <input readonly value={webhookPublicUrl || '— saving will generate —'} style="width:100%" />
          <button class="btn btn-ghost btn-sm" on:click={copyWebhook} disabled={!webhookPublicUrl}>{copied ? 'Copied!' : 'Copy'}</button>
        </div>
        <small class="hint">HA posts <code>state_changed</code> events here, signed with the webhook secret (header <code>x-gp-signature</code>).</small>
      </div>
    {/if}

    <div class="actions">
      <button class="btn btn-primary" on:click={save} disabled={saving}>{saving ? 'Saving…' : 'Save connection'}</button>
      <button class="btn btn-ghost" on:click={test} disabled={testing}>{testing ? 'Testing…' : 'Test connection'}</button>
      <button class="btn btn-secondary" on:click={syncToHa} disabled={syncing} data-testid="ha-sync-entities">{syncing ? 'Syncing…' : 'Sync gardens & plants to HA'}</button>
    </div>

    {#if testResult}
      <p class="status" class:ok={/✓/.test(testResult)} class:warn={!/✓/.test(testResult)}>{testResult}</p>
    {/if}
    {#if syncResult}
      <p class="status" class:ok={/✓/.test(syncResult)} class:warn={!/✓/.test(syncResult)}>{syncResult}</p>
    {/if}
  </div>

  <div class="card info" style="max-width:720px">
    <h3>How it works</h3>
    <ul>
      <li><strong>Webhook:</strong> GardenPlanner sends zone changes to HA; HA sends signed entity events back to the inbound webhook.</li>
      <li><strong>MQTT:</strong> GardenPlanner publishes Home Assistant MQTT discovery + zone state to your broker; HA auto-discovers the switches — fully local, no HA token.</li>
      <li>Bind each irrigation zone to an HA entity on the <a href="/irrigation">Irrigation</a> page.</li>
    </ul>
  </div>
{/if}

<style>
  .subtitle { color: var(--text-soft); font-size: 13.5px; margin: 4px 0 0; max-width: 560px; }
  .field { margin-bottom: 14px; }
  .field .label { display: block; margin-bottom: 5px; font-size: 12px; font-weight: 600; color: var(--text-soft); text-transform: uppercase; letter-spacing: 0.03em; }
  .grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
  .method-toggle { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
  .method-btn { text-align: left; padding: 12px 14px; border-radius: var(--r2); border: 1px solid var(--border-strong); background: var(--bg); cursor: pointer; transition: all var(--transition); }
  .method-btn strong { display: block; font-size: 14px; }
  .method-btn small { display: block; font-size: 11px; color: var(--text-soft); margin-top: 3px; }
  .method-btn.is-active { border-color: var(--accent); background: rgba(79,138,105,0.08); box-shadow: var(--shadow-xs); }
  .switch-row { display: flex; align-items: center; gap: 8px; font-size: 13.5px; cursor: pointer; }
  .switch-row input { width: 16px; height: 16px; }
  .actions { display: flex; gap: 10px; margin-top: 6px; }
  .webhook-row { display: flex; gap: 8px; align-items: center; }
  .webhook-row input { font-family: var(--mono, monospace); font-size: 12px; }
  .hint { font-size: 11.5px; color: var(--text-soft); margin-top: 4px; display: block; }
  .hint code { background: var(--bg-raised); padding: 1px 5px; border-radius: 4px; }
  .status { font-size: 13px; margin-top: 10px; font-weight: 600; }
  .status.ok { color: var(--leaf); }
  .status.warn { color: var(--amber, #c08a2d); }
  .error { color: var(--danger, #c0392b); }
  .info ul { margin: 8px 0 0; padding-left: 18px; font-size: 13px; color: var(--text-soft); line-height: 1.7; }
  .info h3 { font-size: 15px; margin-bottom: 4px; }
  .info a { color: var(--accent); }
</style>
