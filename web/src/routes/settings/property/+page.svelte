<script lang="ts">
  import { onMount } from 'svelte';
  import { api } from '$lib/api.js';
  import {
    spatialStore,
    selectedHomestead,
    selectedParcel,
    selectedZone,
    currentParcels,
    currentZones,
  } from '$lib/stores/index.js';
  import { toast } from '$lib/stores/index.js';

  let loading = true;
  let editingHomestead: number | null = null;
  let editingParcel: number | null = null;
  let editingZone: number | null = null;

  let homesteadForm = { name: '' };
  let parcelForm = { name: '' };
  let zoneForm = { name: '', zoneType: '' };

  onMount(async () => {
    try {
      loading = true;
      const [homesteads, parcels, zones] = await Promise.all([
        api.homesteads.list(),
        api.parcels.list(),
        api.zones.list(),
      ]);

      spatialStore.setHomesteads(homesteads);
      spatialStore.setParcels(parcels);
      spatialStore.setZones(zones);

      // Auto-select first homestead if any
      if (homesteads.length > 0) {
        spatialStore.selectHomestead(homesteads[0].id);
      }
    } catch (err) {
      toast(`Failed to load property data: ${(err as Error).message}`, 'error');
    } finally {
      loading = false;
    }
  });

  async function createHomestead() {
    try {
      const created = await api.homesteads.create(homesteadForm);
      spatialStore.update(s => ({ ...s, homesteads: [...s.homesteads, created] }));
      spatialStore.selectHomestead(created.id);
      homesteadForm = { name: '' };
      toast('Homestead created', 'success');
    } catch (err) {
      toast(`Failed to create homestead: ${(err as Error).message}`, 'error');
    }
  }

  async function createParcel() {
    if (!$selectedHomestead) return;
    try {
      const created = await api.parcels.create({
        ...parcelForm,
        homesteadId: $selectedHomestead.id,
      });
      spatialStore.update(s => ({ ...s, parcels: [...s.parcels, created] }));
      spatialStore.selectParcel(created.id);
      parcelForm = { name: '' };
      toast('Parcel created', 'success');
    } catch (err) {
      toast(`Failed to create parcel: ${(err as Error).message}`, 'error');
    }
  }

  async function createZone() {
    if (!$selectedParcel) return;
    try {
      const created = await api.zones.create({
        ...zoneForm,
        parcelId: $selectedParcel.id,
      });
      spatialStore.update(s => ({ ...s, zones: [...s.zones, created] }));
      spatialStore.selectZone(created.id);
      zoneForm = { name: '', zoneType: '' };
      toast('Zone created', 'success');
    } catch (err) {
      toast(`Failed to create zone: ${(err as Error).message}`, 'error');
    }
  }

  async function deleteHomestead(id: number) {
    if (!confirm('Delete this homestead? All parcels and zones inside it will also be deleted.')) return;
    try {
      await api.homesteads.delete(id);
      spatialStore.update(s => ({
        ...s,
        homesteads: s.homesteads.filter(h => h.id !== id),
        selectedHomesteadId: s.selectedHomesteadId === id ? null : s.selectedHomesteadId,
      }));
      toast('Homestead deleted', 'success');
    } catch (err) {
      toast(`Failed to delete homestead: ${(err as Error).message}`, 'error');
    }
  }

  async function deleteParcel(id: number) {
    if (!confirm('Delete this parcel? All zones inside it will also be deleted.')) return;
    try {
      await api.parcels.delete(id);
      spatialStore.update(s => ({
        ...s,
        parcels: s.parcels.filter(p => p.id !== id),
        selectedParcelId: s.selectedParcelId === id ? null : s.selectedParcelId,
      }));
      toast('Parcel deleted', 'success');
    } catch (err) {
      toast(`Failed to delete parcel: ${(err as Error).message}`, 'error');
    }
  }

  async function deleteZone(id: number) {
    if (!confirm('Delete this zone?')) return;
    try {
      await api.zones.delete(id);
      spatialStore.update(s => ({
        ...s,
        zones: s.zones.filter(z => z.id !== id),
        selectedZoneId: s.selectedZoneId === id ? null : s.selectedZoneId,
      }));
      toast('Zone deleted', 'success');
    } catch (err) {
      toast(`Failed to delete zone: ${(err as Error).message}`, 'error');
    }
  }
</script>

<div class="container mx-auto p-6 max-w-5xl">
  <h1 class="text-3xl font-bold mb-2">Property Structure</h1>
  <p class="text-gray-600 mb-6">
    Manage your homesteads, parcels, and zones. Gardens will eventually belong to zones for multi-scale planning.
  </p>

  {#if loading}
    <div class="text-center py-12">Loading...</div>
  {:else}
    <div class="grid md:grid-cols-3 gap-6">
      <!-- Homesteads Column -->
      <div class="border rounded-lg p-4">
        <h2 class="text-xl font-semibold mb-3">Homesteads</h2>
        <div class="space-y-2 mb-4">
          {#each $spatialStore.homesteads as homestead}
            <button
              class="w-full text-left p-2 rounded border transition {$spatialStore.selectedHomesteadId === homestead.id ? 'bg-blue-50 border-blue-500' : 'hover:bg-gray-50'}"
              on:click={() => spatialStore.selectHomestead(homestead.id)}
            >
              <div class="font-medium">{homestead.name}</div>
              </button>
          {/each}
        </div>

        <div class="border-t pt-3">
          <h3 class="font-medium mb-2">New Homestead</h3>
          <input
            type="text"
            placeholder="Name"
            class="w-full px-3 py-2 border rounded mb-2"
            bind:value={homesteadForm.name}
          />
          <button
            class="w-full bg-blue-600 text-white px-3 py-2 rounded hover:bg-blue-700 disabled:opacity-50"
            disabled={!homesteadForm.name.trim()}
            on:click={createHomestead}
          >
            Create Homestead
          </button>
        </div>

        {#if $selectedHomestead}
          <div class="mt-3 border-t pt-3">
            <button
              class="w-full bg-red-600 text-white px-3 py-2 rounded text-sm hover:bg-red-700"
              on:click={() => deleteHomestead($selectedHomestead.id)}
            >
              Delete "{$selectedHomestead.name}"
            </button>
          </div>
        {/if}
      </div>

      <!-- Parcels Column -->
      <div class="border rounded-lg p-4">
        <h2 class="text-xl font-semibold mb-3">Parcels</h2>
        {#if !$selectedHomestead}
          <p class="text-gray-500 text-sm">← Select a homestead first</p>
        {:else}
          <div class="space-y-2 mb-4">
            {#each $currentParcels as parcel}
              <button
                class="w-full text-left p-2 rounded border transition {$spatialStore.selectedParcelId === parcel.id ? 'bg-green-50 border-green-500' : 'hover:bg-gray-50'}"
                on:click={() => spatialStore.selectParcel(parcel.id)}
              >
                <div class="font-medium">{parcel.name}</div>
              </button>
            {/each}
          </div>

          <div class="border-t pt-3">
            <h3 class="font-medium mb-2">New Parcel</h3>
            <input
              type="text"
              placeholder="Name"
              class="w-full px-3 py-2 border rounded mb-2"
              bind:value={parcelForm.name}
            />
            <button
              class="w-full bg-green-600 text-white px-3 py-2 rounded hover:bg-green-700 disabled:opacity-50"
              disabled={!parcelForm.name.trim()}
              on:click={createParcel}
            >
              Create Parcel
            </button>
          </div>

          {#if $selectedParcel}
            <div class="mt-3 border-t pt-3">
              <button
                class="w-full bg-red-600 text-white px-3 py-2 rounded text-sm hover:bg-red-700"
                on:click={() => deleteParcel($selectedParcel.id)}
              >
                Delete "{$selectedParcel.name}"
              </button>
            </div>
          {/if}
        {/if}
      </div>

      <!-- Zones Column -->
      <div class="border rounded-lg p-4">
        <h2 class="text-xl font-semibold mb-3">Zones</h2>
        {#if !$selectedParcel}
          <p class="text-gray-500 text-sm">← Select a parcel first</p>
        {:else}
          <div class="space-y-2 mb-4">
            {#each $currentZones as zone}
              <button
                class="w-full text-left p-2 rounded border transition {$spatialStore.selectedZoneId === zone.id ? 'bg-purple-50 border-purple-500' : 'hover:bg-gray-50'}"
                on:click={() => spatialStore.selectZone(zone.id)}
              >
                <div class="font-medium">{zone.name}</div>
                {#if zone.zoneType}
                  <div class="text-xs text-gray-500 uppercase tracking-wide">{zone.zoneType}</div>
                {/if}
              </button>
            {/each}
          </div>

          <div class="border-t pt-3">
            <h3 class="font-medium mb-2">New Zone</h3>
            <input
              type="text"
              placeholder="Name"
              class="w-full px-3 py-2 border rounded mb-2"
              bind:value={zoneForm.name}
            />
            <input
              type="text"
              placeholder="Type (e.g., garden, orchard)"
              class="w-full px-3 py-2 border rounded mb-2"
              bind:value={zoneForm.zoneType}
            />
            <button
              class="w-full bg-purple-600 text-white px-3 py-2 rounded hover:bg-purple-700 disabled:opacity-50"
              disabled={!zoneForm.name.trim()}
              on:click={createZone}
            >
              Create Zone
            </button>
          </div>

          {#if $selectedZone}
            <div class="mt-3 border-t pt-3">
              <button
                class="w-full bg-red-600 text-white px-3 py-2 rounded text-sm hover:bg-red-700"
                on:click={() => deleteZone($selectedZone.id)}
              >
                Delete "{$selectedZone.name}"
              </button>
            </div>
          {/if}
        {/if}
      </div>
    </div>

    <div class="mt-8 p-4 bg-blue-50 border border-blue-200 rounded-lg">
      <h3 class="font-semibold mb-2">Phase H1 Status</h3>
      <p class="text-sm text-gray-700 mb-2">
        ✅ Spatial hierarchy active: homesteads → parcels → zones → (gardens to follow in next phase).
      </p>
      <p class="text-sm text-gray-600">
        <strong>Next:</strong> Gardens will be linked to zones, and a multi-scale map canvas will let you pan/zoom across your entire property.
        For now, use this page to organize your property structure.
      </p>
    </div>
  {/if}
</div>
