<script lang="ts">
 import type {Snippet} from 'svelte';
 import {previewManualPowerBlock, previewManualPowerRoute, replaceManualPowerRoute, type PowerCircuitSelectionChange} from './manual-power';
 import type {PowerSettings, powerPlan} from './power';
 import type {Screen} from './project';
 import {powerColors} from './route-colors';
 import {snakePanelBlock, type Cell, type SignalSettings} from './signal';
 import SignalCanvas from './SignalCanvas.svelte';

 export let drawingHeader: Snippet | undefined = undefined;
 export let screen: Screen;
 export let plan: ReturnType<typeof powerPlan>;
 export let settings: PowerSettings;
 export let focused: number | null;
 export let onchange: (settings: PowerSettings, edit?: PowerCircuitSelectionChange) => void;

 type Corner = SignalSettings['corner'];
 type PanelBlock = {part: number; cells: Cell[]; corner: Corner};
 let block: PanelBlock | null = null;
 let blockDirection = settings.direction;
 let message = '';
 let lastBlock: {route: Cell[]; count: number} | null = null;
 const format = new Intl.NumberFormat('lt-LT');

 $: manual = settings.routeMode === 'manual';
 $: parts = [{number: 1, column: 0, row: 0,
  width: screen.cols * screen.panel.resX, height: screen.rows * screen.panel.resY, screen, plan}];
 $: saved = settings.manualRoutes ?? [];
 $: selected = focused !== null && focused > 0 && focused <= saved.length ? focused : null;
 $: portsByNumber = new Map(plan.ports.map(port => [port.number, port]));
 $: editing = focused === null ? undefined : portsByNumber.get(focused);
 $: index = selected === null ? saved.length : selected - 1;
 $: blockUndo = editing && lastBlock && settings.manualRoutes?.[index] === lastBlock.route ? lastBlock.count : 0;
 $: preview = block ? previewManualPowerBlock(screen, settings, index,
  snakePanelBlock(block.cells, {direction: blockDirection, corner: block.corner})) : null;
 $: assigned = plan.ports.reduce((count, port) => count + port.cells.length, 0);

 export function chooseCircuit(number: number | null) {
  focused = number;
  message = '';
  block = null;
 }

 function selectBlock(next: PanelBlock | null) {
  block = next;
  message = '';
 }

 function saveRoute(cells: Cell[], appended = 0) {
  const before = selected;
  const routes = replaceManualPowerRoute(settings, index, cells);
  focused = cells.length ? index + 1 : null;
  lastBlock = appended > 1 ? {route: routes[index], count: appended} : null;
  selectBlock(null);
  onchange({...settings, manualRoutes: routes}, {before, after: focused});
 }

 function append(cells: Cell[]) {
  if (cells.length) saveRoute([...(editing?.cells ?? []), ...cells], cells.length);
 }

 function addPanel(_part: number, cell: Cell) {
  const result = previewManualPowerRoute(screen, settings, index, [cell]);
  if (result.cells.length) append(result.cells);
  else message = result.issue ?? 'Šios panelės prijungti nepavyko.';
 }

 function clearRoutes() {
  const before = selected;
  chooseCircuit(null);
  lastBlock = null;
  onchange({...settings, manualRoutes: undefined}, {before, after: null});
 }
</script>

{#if manual}
 <div class="manual-tools">
  <label class="field">Redaguojama grandinė
   <select value={selected ?? 0} on:change={event => chooseCircuit(Number(event.currentTarget.value) || null)}>
    <option value={0}>Nauja M{saved.length + 1}</option>
    {#each saved as route, i}
     {@const port = portsByNumber.get(i + 1)}
     <option value={i + 1}>M{i + 1} · {port ? format.format(port.watts) + ' W' : 'perbraižyti'}{port && port.cells.length < route.length ? ' · nebaigta' : ''}</option>
    {/each}
   </select>
  </label>
  <div class="actions" role="group" aria-label="Rankinio maitinimo jungimo įrankiai">
   <button type="button" on:click={() => chooseCircuit(null)}>Nauja grandinė</button>
   <button type="button" disabled={selected === null} on:click={() => saveRoute(saved[index].slice(0, -1))}>
    Atšaukti paskutinę panelę
   </button>
   {#if blockUndo}
    <button type="button" on:click={() => saveRoute(saved[index].slice(0, -blockUndo))}>Atšaukti paskutinį bloką</button>
   {/if}
   <button type="button" disabled={selected === null} on:click={() => saveRoute([])}>Pašalinti grandinę</button>
   <button type="button" disabled={!settings.manualRoutes?.length} on:click={clearRoutes}>Išvalyti visas grandines</button>
  </div>
  <div class="status" aria-live="polite">
   <strong style:color={powerColors[index % powerColors.length]}>M{index + 1} · {format.format(editing?.watts ?? 0)} / {format.format(settings.limitW)} W</strong>
   <span>Prijungta panelių: {assigned} / {plan.cells.length}</span>
  </div>
  <p class="help">Spustelėkite bet kurią laisvą panelę, tada kitą, arba pele apibrėžkite bloką. Paskutinį braižymo veiksmą atšauksite „Ctrl+Z“ (Mac – „⌘Z“).</p>
  {#if block && preview}
   <div class="block-tools">
    <label class="field">Bloko kryptis
     <select bind:value={blockDirection}>
      <option value="rows">Horizontaliai</option>
      <option value="columns">Vertikaliai</option>
     </select>
    </label>
    <label class="field">Bloko pradžia
     <select value={block.corner} on:change={event => block && (block = {...block, corner: event.currentTarget.value as Corner})}>
      <option value="top-left">Viršuje kairėje</option>
      <option value="top-right">Viršuje dešinėje</option>
      <option value="bottom-left">Apačioje kairėje</option>
      <option value="bottom-right">Apačioje dešinėje</option>
     </select>
    </label>
    <button type="button" disabled={!preview.cells.length} on:click={() => append(preview?.cells ?? [])}>Prijungti bloką</button>
    <button type="button" on:click={() => selectBlock(null)}>Nuimti žymėjimą</button>
    <span>Bus prijungta: {preview.cells.length} / {block.cells.length}</span>
   </div>
  {/if}
  {#if message || preview?.issue}<p class="notice" role="alert">{message || preview?.issue}</p>{/if}
 </div>
{/if}

<SignalCanvas {drawingHeader} {screen} {parts} activePart={1} focusedPort={editing?.number ?? null}
 colors={powerColors} circuitPrefix="M" drawingLabel="Maitinimo grandinių maršrutai"
 onpanel={manual ? addPanel : undefined} onpanelblock={manual ? selectBlock : undefined}
 panelBlock={block && preview ? {part: block.part, cells: preview.cells} : null}
 previewTail={editing?.cells.at(-1)} onselect={() => {}} onlayout={() => {}} />

<style>
 .manual-tools{display:grid;grid-template-columns:minmax(10rem,auto) 1fr;align-items:end;gap:8px 12px;padding:12px;background:#19212b;border:1px solid var(--line);border-radius:8px}
 .manual-tools .field{margin:0;font-size:12px}
 .manual-tools button{padding:7px 10px;font-size:12px;color:#d4e1e8;background:#243140;border:1px solid #405266}
 .manual-tools button:disabled{opacity:.45}
 .actions,.status,.block-tools{display:flex;align-items:center;gap:7px 12px;flex-wrap:wrap}
 .status,.help,.block-tools,.notice{grid-column:1/-1}
 .status,.block-tools span,.help{font-size:12px;color:#a3b4c7}
 .help,.notice{margin:0}
 .block-tools{align-items:end;border-top:1px solid var(--line);padding-top:10px}
 .notice{color:#f3d498;font-size:12px}
 @media(max-width:760px){.manual-tools{grid-template-columns:1fr}}
</style>
