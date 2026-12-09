<script lang="ts">
 import type {Snippet} from 'svelte';
 import {powerColors as colors} from './route-colors';
 import {physicalPanelNumber} from './signal-output';
 import type {PowerCircuitSelectionChange} from './manual-power';
 import Stageboxes from './Stageboxes.svelte';
 import {outletLimitW, outletsPerPhase, phaseLimitW, stageboxPowerSettings, type OutletAssignment, type StageboxPlan} from './stagebox';
 import type {Screen} from './project';
 import PowerDrawing from './PowerDrawing.svelte';
 import {powerPlan, powerPlanIssue, validPowerLimit, type PowerSettings} from './power';

 export let drawingHeader: Snippet | undefined = undefined;
 export let screen: Screen;
 export let distribution: StageboxPlan;
 export let onchange: (settings: PowerSettings, edit?: PowerCircuitSelectionChange) => void;

 let focused: number | null = null;
 let error = '';
 let drawing: PowerDrawing;
 const format = new Intl.NumberFormat('lt-LT', {maximumFractionDigits: 2});
 $: settings = stageboxPowerSettings(screen);
 $: plan = distribution.screenPlans.find(item => item.screen.id === screen.id)?.plan ?? powerPlan(screen, settings);
 $: manual = settings.routeMode === 'manual';
 $: vertical = settings.direction === 'columns';
 $: feeds = distribution.feeds.filter(feed => feed.screenId === screen.id);
 $: circuitsByPhase = groupCircuits(plan.ports, distribution.assignments.get(screen.id));
 $: issue = powerPlanIssue(plan);
 $: focusedCircuit = plan.ports.some(port => port.number === focused) ? focused : null;

 const phaseTints = {L1: '#facc6b', L2: '#5eead4', L3: '#c4b5fd'};
 const kw = (watts: number) => format.format(watts / 1000) + ' kW';

 function groupCircuits(ports: ReturnType<typeof powerPlan>['ports'], assignments?: Map<number, OutletAssignment>) {
  const groups = new Map<string, {circuit: typeof ports[number]; outlet: OutletAssignment}[]>();
  for (const circuit of ports) {
   const outlet = assignments?.get(circuit.number);
   if (!outlet) continue;
   const key = `${outlet.feed}:${outlet.phase}`;
   const group = groups.get(key) ?? [];
   group.push({circuit, outlet});
   groups.set(key, group);
  }
  for (const group of groups.values()) {
   group.sort((a, b) => a.outlet.box - b.outlet.box || a.outlet.outlet - b.outlet.outlet);
  }
  return groups;
 }

 function update(patch: Partial<PowerSettings>) {
  error = '';
  if (!manual || patch.limitW === undefined) focused = null;
  onchange({...settings, ...patch});
 }

 function changeLimit(input: HTMLInputElement) {
  if (!validPowerLimit(input.valueAsNumber) || input.valueAsNumber > outletLimitW) {
   error = 'Įveskite sveiką skaičių nuo 1 iki 3 600 W.';
   input.value = String(settings.limitW);
   return;
  }
  update({limitW: input.valueAsNumber});
 }

 function chooseDirection(direction: PowerSettings['direction']) {
  if (direction === settings.direction) return;
  update({direction, edge: 'left'});
 }

 export function focusCircuit(number: number | null) {
  focused = number;
  error = '';
  drawing?.chooseCircuit(number);
 }
</script>

<section class="power-panel" aria-label="Maitinimo komutacija">
 <div class="power-heading">
  <h2>{screen.name}</h2>
  <span>{screen.panel.name}{#if screen.mixed} + {screen.mixed.large.name}{:else} · {plan.panelWatts === null ? 'Galia nenurodyta' : `${format.format(plan.panelWatts)} W / panelė`}{/if}</span>
 </div>

 <div class="segmented routing-mode" role="group" aria-label="Maitinimo maršruto braižymas">
  <button type="button" class:chosen={!manual} aria-pressed={!manual} on:click={() => manual && update({routeMode: undefined})}>Automatiškai</button>
  <button type="button" class:chosen={manual} aria-pressed={manual} on:click={() => !manual && update({routeMode: 'manual'})}>Ranka</button>
 </div>
 <div class="power-controls">
  <label class="field">
   Vienos grandinės riba, W
   <input type="number" min="1" max={outletLimitW} step="1" value={settings.limitW}
    aria-invalid={error ? 'true' : undefined} on:change={event => changeLimit(event.currentTarget)} />
  </label>
  {#if !manual}
   <label class="field">
    Grandinių kryptis
    <select value={settings.direction} on:change={event => chooseDirection(event.currentTarget.value === 'columns' ? 'columns' : 'rows')}>
     <option value="rows">Horizontaliai</option>
     <option value="columns">Vertikaliai</option>
    </select>
   </label>
   <label class="field">
    Jungimo pradžios pusė
    <select value={settings.edge} on:change={event => update({edge: event.currentTarget.value as PowerSettings['edge']})}>
     <option value="left">{vertical ? 'Viršuje · numeruoti iš kairės' : 'Kairėje'}</option>
     <option value="right">{vertical ? 'Viršuje · numeruoti iš dešinės' : 'Dešinėje'}</option>
     {#if vertical}
      <option value="top">Viršuje</option>
      <option value="bottom">Apačioje</option>
     {/if}
    </select>
   </label>
  {/if}
 </div>
 {#if !manual}
  <p class="power-note">{plan.splitLines
  ? (vertical ? 'Per ilgi stulpeliai padalyti į dvi dalis. Jos jungiamos nuo viršaus ir apačios link vidurio.' : 'Per ilgos eilės padalytos į dvi dalis. Jos jungiamos nuo kairiojo ir dešiniojo kraštų link vidurio.')
  : settings.direction === 'rows'
  ? `Kiekvienos grandinės įvadas turi būti atskiros eilės ${settings.edge === 'right' ? 'dešiniajame' : 'kairiajame'} krašte.`
  : `Kiekvienos grandinės įvadas turi būti atskiro stulpelio ${settings.edge === 'bottom' ? 'apačioje' : 'viršuje'}.`}</p>
 {/if}
 {#if error}<p class="power-issue" role="alert">{error}</p>{/if}

 <dl class="power-metrics" aria-live="polite">
  <div><dt>Grandinės</dt><dd>{issue && !manual ? '—' : plan.ports.length}</dd></div>
  <div><dt>Bendra galia</dt><dd>{plan.totalWatts === null ? '—' : format.format(plan.totalWatts)} <small>W</small></dd></div>
  {#if screen.mixed}<div><dt>Fizinės panelės</dt><dd>{plan.cells.length}</dd></div>{:else}<div><dt>Panelių limitas grandinei</dt><dd>{plan.panelWatts === null ? '—' : format.format(plan.panelsPerCircuit)}</dd></div>{/if}
 </dl>
 {#if issue}<p class="power-issue" role="status">{issue}</p>{/if}
 {#if !manual}<Stageboxes {distribution} screenId={screen.id} />{/if}
 {#key `${manual}/${settings.direction}/${settings.edge}`}
  <PowerDrawing bind:this={drawing} {drawingHeader} {screen} {plan} {settings} bind:focused {onchange} />
 {/key}
 {#if manual}<Stageboxes {distribution} screenId={screen.id} />{/if}

 {#if feeds.length}
  <section class="circuit-list" aria-label="Maitinimo grandinės pagal įvadą ir fazę">
   <h3>Grandinės pagal fazes</h3>
   {#each feeds as feed (feed.number)}
    <article class="feed-group">
     <header class="feed-heading">
      <h4>32 A įvadas {feed.number}</h4>
      <span>{feed.boxCount} × stagebox · {feed.phases.reduce((sum, phase) => sum + phase.outlets, 0)} grand. · {kw(feed.phases.reduce((sum, phase) => sum + phase.watts, 0))}</span>
     </header>
     <div class="phase-grid">
      {#each feed.phases as phase (phase.name)}
       <div class="phase" style:--phase-color={phaseTints[phase.name]}>
        <div class="phase-heading">
         <h5>{phase.name}</h5>
         <strong>{phase.outlets} iš {feed.boxCount * outletsPerPhase} išvadų</strong>
        </div>
        <progress max={phaseLimitW} value={phase.watts} aria-label={`Įvado ${feed.number} fazės ${phase.name} apkrova`}></progress>
        <div class="phase-load"><span>{kw(phase.watts)}</span><span>Rezervas {kw(phaseLimitW - phase.watts)}</span></div>
        {#each circuitsByPhase.get(`${feed.number}:${phase.name}`) ?? [] as {circuit, outlet} (circuit.number)}
         <button class="circuit-row" type="button" aria-pressed={focusedCircuit === circuit.number}
          style:--circuit-color={colors[(circuit.number - 1) % colors.length]}
          on:click={() => focused = focusedCircuit === circuit.number ? null : circuit.number}>
          <strong>M{circuit.number}</strong>
          <span>SB{outlet.box} · {phase.name}.{outlet.outlet}</span>
          <span class="circuit-detail">Panelė {physicalPanelNumber(screen,{row:0,column:0},circuit.cells[0])} · {circuit.cells.length} vnt. · {format.format(circuit.watts)} W</span>
         </button>
        {:else}
         <p class="phase-empty">Fazė laisva</p>
        {/each}
       </div>
      {/each}
     </div>
    </article>
   {/each}
  </section>
 {/if}
</section>

<style>
 .power-panel,.circuit-list{display:grid;gap:12px}
 .power-heading{display:flex;align-items:baseline;justify-content:space-between;gap:8px;flex-wrap:wrap}
 .power-heading h2{margin:0;font-size:17px;overflow-wrap:anywhere}
 .power-heading span,.power-note{color:#a3b4c7;font-size:12px}
 .power-note{margin:0}
 .routing-mode{justify-self:start}
 .power-controls,.power-metrics{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}
 .power-controls .field{font-size:12px;margin:0}
 .power-metrics{margin:0;padding:13px;border:1px solid var(--line);border-radius:8px;background:#1b2530}
 .power-metrics dt{color:#a3b4c7;font-size:11px}
 .power-metrics dd{margin:5px 0 0;font-size:clamp(14px,2vw,23px);font-weight:700;overflow-wrap:anywhere}
 .power-metrics small{font-size:11px;color:#a3b4c7}
 .power-issue{margin:0;padding:10px 12px;color:#f3d498;background:#332b1e;border:1px solid #5b4831;border-radius:7px;font-size:12px}
 .circuit-list h3,.feed-heading h4,.phase-heading h5{margin:0}
 .circuit-list h3{font-size:15px}
 .feed-group{border:1px solid var(--line);border-radius:9px;background:#161f28;padding:12px}
 .feed-heading,.phase-heading,.phase-load{display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap}
 .feed-heading{margin-bottom:10px}
 .feed-heading h4{font-size:13px}
 .feed-heading span,.phase-load{font-size:11px;color:#a3b4c7}
 .phase-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}
 .phase{min-width:0;border:1px solid #344252;border-top:2px solid var(--phase-color);border-radius:6px;background:#19232d;padding:9px}
 .phase-heading h5{font-size:13px;color:var(--phase-color)}
 .phase-heading strong{font-size:11px}
 .phase progress{display:block;width:100%;height:6px;margin:7px 0 5px;accent-color:var(--phase-color)}
 .phase-load{margin-bottom:8px}
 .phase-empty{font-size:11px;color:#a3b4c7;margin:9px 0 0}

 .circuit-row{display:grid;width:100%;justify-content:normal;grid-template-columns:auto minmax(0,1fr);gap:4px 8px;margin-top:5px;text-align:left;padding:7px 8px;background:#1b2530;border-color:#344252}
 .circuit-row:hover,.circuit-row[aria-pressed=true]{border-color:var(--circuit-color);background:#243141}
 .circuit-row strong{color:var(--circuit-color)}
 .circuit-row span{overflow-wrap:anywhere;text-align:right}
 .circuit-row .circuit-detail{grid-column:1/-1;text-align:left;font-size:10px;color:#a3b4c7}
 @media(max-width:600px){.phase-grid{grid-template-columns:1fr}}
 @media(max-width:620px){.power-controls{grid-template-columns:repeat(2,minmax(0,1fr))}}
</style>
