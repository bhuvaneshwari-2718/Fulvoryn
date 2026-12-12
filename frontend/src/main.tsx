import { useState, type FormEvent } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClient, QueryClientProvider, useMutation, useQuery } from '@tanstack/react-query';
import { ArrowRight, Boxes, FlaskConical, MapPin, Network, RotateCcw, SlidersHorizontal } from 'lucide-react';
import { Commerce } from './commerce';
import './style.css';

const products = ['Field backpack', 'Travel organizer', 'Insulated flask'];
const strategyNames: Record<string, string> = {
  BASELINE: 'Baseline', FASTEST: 'Fastest delivery', LOWEST_COST: 'Lowest cost',
  HIGHEST_STOCK: 'Highest stock', BALANCED: 'Balanced', MIN_SPLITS: 'Minimum splits',
};
const currency = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' });

type Hub = { name: string; open: boolean; capacity: number; baseCost: number; stock: Record<string, number> };
type Input = {
  destination: string; demand: Record<string, number>; nodes: Hub[];
  costWeight: number; speedWeight: number; splitWeight: number; maximumDays?: number | null;
};
type Scenario = { name: string; description: string; simulation: Input };
type Shipment = { warehouse: string; items: Record<string, number>; shipping: number; days: number };
type ScoreBreakdown = { cost: number; duration: number; splits: number };
type Decision = {
  strategy: string; shipments: Shipment[]; shipping: number; days: number;
  unfulfilled: Record<string, number>; score: number; explanation: string; scoreBreakdown: ScoreBreakdown;
};
type Comparison = {
  candidates: {warehouse: string; status: string; shipping: number; days: number; stock: number; capacity: number; allocatableUnits: number | null; scoreBreakdown: ScoreBreakdown | null}[];
  decisions: Decision[];
};

async function api<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await fetch('/api/lab/' + path, options);
  if (!response.ok) throw new Error(`The simulation service returned HTTP ${response.status}.`);
  return response.json();
}

const mapPositions: Record<string, [number, number]> = {
  Delhi: [176, 36], Mumbai: [77, 111], Hyderabad: [214, 120],
  Bengaluru: [153, 175], Chennai: [253, 176],
};

function RouteMap({ decision, destination }: { decision: Decision; destination: string }) {
  const [targetX, targetY] = mapPositions[destination];
  const selected = new Set(decision.shipments.map(shipment => shipment.warehouse));
  return <figure className="network-map">
    <svg viewBox="0 0 320 212" role="img" aria-label={`Schematic routes to ${destination} from ${[...selected].join(', ') || 'no allocated hubs'}`}>
      {decision.shipments.map(({ warehouse }) => {
        const [x, y] = mapPositions[warehouse];
        return <line key={warehouse} x1={x} y1={y} x2={targetX} y2={targetY} stroke="#a4532c" strokeWidth="2" />;
      })}
      {Object.entries(mapPositions).map(([city, [x, y]]) => <g key={city}>
        {city === destination && <circle cx={x} cy={y} r="11" fill="none" stroke="#a4532c" strokeWidth="2" />}
        <circle cx={x} cy={y} r="6" fill={selected.has(city) ? '#193c2c' : '#91a592'} />
        <text x={x} y={y + 21} textAnchor="middle">{city}</text>
      </g>)}
    </svg>
    <figcaption>Schematic warehouse network · Destination {destination}</figcaption>
  </figure>;
}

function Lab({ scenarios }: { scenarios: Scenario[] }) {
  const [index, setIndex] = useState(0);
  const [input, setInput] = useState(scenarios[0].simulation);
  const [strategy, setStrategy] = useState('BALANCED');
  const run = useMutation({
    mutationFn: (simulation: Input) => api<Comparison>('simulate', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(simulation),
    }),
  });
  const decision = run.data?.decisions.find(item => item.strategy === strategy);
  const baseline = run.data?.decisions.find(item => item.strategy === 'BASELINE');
  const weightTotal = input.costWeight + input.speedWeight + input.splitWeight;

  function selectScenario(next: number) {
    setIndex(next);
    setInput(scenarios[next].simulation);
    run.reset();
  }

  function changeHub(index: number, update: Partial<Hub>) {
    setInput(current => ({ ...current, nodes: current.nodes.map((node, position) =>
      position === index ? { ...node, ...update } : node) }));
  }

  function simulate(event: FormEvent) {
    event.preventDefault();
    run.mutate({ ...input, demand: Object.fromEntries(Object.entries(input.demand).filter(([, quantity]) => quantity > 0)) });
  }

  return <>
    <section className="hero">
      <div className="hero-copy">
        <div className="eyebrow"><FlaskConical size={16} /> Fulvoryn engineering</div>
        <h1>Fulfilment <em>Lab</em></h1>
        <p>Model an order across five Indian warehouses. Compare how inventory, capacity and shipping priorities change its route.</p>
      </div>
      <div className="hero-network" aria-hidden="true">
        <Network size={110} strokeWidth={0.7} />
        <span>Every Order. The Optimal Route.</span>
      </div>
    </section>
    <main id="main-content" tabIndex={-1} className="workspace">
      <form className="configuration" onSubmit={simulate}>
        <div className="section-heading"><SlidersHorizontal size={18} /><h2>Configure a simulation</h2></div>
        <label>Scenario
          <select value={index} onChange={event => selectScenario(Number(event.target.value))} disabled={run.isPending}>
            {scenarios.map((scenario, position) => <option value={position} key={scenario.name}>{scenario.name}</option>)}
          </select>
        </label>
        <p className="muted">{scenarios[index].description}</p>
        <label>Delivery destination
          <select value={input.destination} onChange={event => setInput({ ...input, destination: event.target.value })}>
            {input.nodes.map(node => <option key={node.name}>{node.name}</option>)}
          </select>
        </label>
        <label className="field-row">Maximum delivery days
          <input type="number" min={1} max={30} placeholder="Any" value={input.maximumDays ?? ''}
            onChange={event => setInput({ ...input, maximumDays: event.target.valueAsNumber || null })} />
        </label>
        <fieldset><legend>Order quantities</legend>
          {products.map(product => <label className="field-row" key={product}>{product}
            <input type="number" min={0} max={999} value={input.demand[product] ?? 0}
              onChange={event => setInput({ ...input, demand: { ...input.demand, [product]: event.target.valueAsNumber || 0 } })} />
          </label>)}
        </fieldset>
        <details><summary>Warehouse overrides</summary>
          {input.nodes.map((node, position) => <fieldset key={node.name}>
            <legend>{node.name}</legend>
            <label className="field-row">Online <input type="checkbox" checked={node.open} onChange={event => changeHub(position, {open: event.target.checked})} /></label>
            <label className="field-row">Processing capacity <input type="number" min={0} max={999} value={node.capacity} onChange={event => changeHub(position, {capacity: event.target.valueAsNumber || 0})} /></label>
            <label className="field-row">Base cost (₹) <input type="number" min={0} max={5000} value={node.baseCost} onChange={event => changeHub(position, {baseCost: event.target.valueAsNumber || 0})} /></label>
            {products.map(product => <label className="field-row" key={product}>{product}
              <input type="number" min={0} max={999} value={node.stock[product]} onChange={event => changeHub(position, {stock: {...node.stock, [product]: event.target.valueAsNumber || 0}})} />
            </label>)}
          </fieldset>)}
        </details>
        <details><summary>Balanced strategy weights</summary>
          {([['costWeight', 'Cost'], ['speedWeight', 'Delivery speed'], ['splitWeight', 'Shipment count']] as const).map(([key, label]) =>
            <label className="field-row" key={key}>{label}
              <input type="number" min={0} max={100} value={input[key]} onChange={event => setInput({ ...input, [key]: event.target.valueAsNumber || 0 })} />
            </label>)}
          <p className="muted">Total {weightTotal}% · must equal 100%</p>
        </details>
        <div className="actions">
          <button className="primary" disabled={run.isPending || weightTotal !== 100 || !Object.values(input.demand).some(value => value > 0)}>
            {run.isPending ? 'Running…' : 'Run simulation'} <ArrowRight size={17} />
          </button>
          <button className="icon" type="button" disabled={run.isPending} aria-label="Reset scenario" title="Reset scenario" onClick={() => selectScenario(index)}><RotateCcw size={19} /></button>
        </div>
      </form>
      <section className="results" aria-busy={run.isPending}>
        <div className="section-heading"><Network size={19} /><h2>Allocation results</h2></div>
        {run.error && <p role="alert" className="error">{run.error.message}</p>}
        {!decision && !run.error && <div className="empty"><Boxes size={44} strokeWidth={1} /><p>Run a simulation to compare the six strategies.</p></div>}
        {decision && <>
          <label>Inspect strategy<select value={strategy} onChange={event => setStrategy(event.target.value)}>
            {Object.entries(strategyNames).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select></label>
          <div className="metrics">
            <div><span>Shipping estimate</span><strong>{currency.format(decision.shipping)}</strong></div>
            <div><span>Latest arrival</span><strong>{decision.shipments.length ? `${decision.days} days` : '—'}</strong></div>
            <div><span>Shipments</span><strong>{decision.shipments.length}</strong></div>
          </div>
          <p>{decision.explanation}</p>
          {baseline && <p className="muted">Shipping difference from baseline {currency.format(decision.shipping - baseline.shipping)}</p>}
          {Object.entries(decision.unfulfilled).map(([name, quantity]) => <p className="error" key={name}>Unfulfilled · {name} × {quantity}</p>)}
          {run.variables && <RouteMap decision={decision} destination={run.variables.destination} />}
          <div className="routes">
            {decision.shipments.map(shipment => <article key={shipment.warehouse}>
              <h3><MapPin size={16} /> {shipment.warehouse}</h3>
              <p>{Object.entries(shipment.items).map(([name, quantity]) => `${name} × ${quantity}`).join(' · ')}</p>
            </article>)}
          </div>
          <h3>Compare strategies</h3>
          <div className="table-wrap" role="region" aria-label="Strategy comparison" tabIndex={0}><table><thead><tr><th>Strategy</th><th>Cost</th><th>Days</th><th>Shipments</th><th>Score ↓</th></tr></thead>
            <tbody>{run.data?.decisions.map(item => <tr key={item.strategy} className={item.strategy === strategy ? 'selected' : ''}>
              <th scope="row">{strategyNames[item.strategy]}</th><td>{currency.format(item.shipping)}</td>
              <td>{item.shipments.length ? item.days : '—'}</td><td>{item.shipments.length}</td><td>{item.score.toFixed(1)}</td>
            </tr>)}</tbody></table></div>
          <h3>Weighted score comparison</h3>
          <p className="muted">Lower is better among plans that fulfil the same number of units.</p>
          <ul className="score-chart" aria-label="Weighted strategy score comparison">
            {run.data?.decisions.map(item => <li key={item.strategy}>
              <span>{strategyNames[item.strategy]}</span>
              <meter min={0} max={100} value={item.score} aria-label={strategyNames[item.strategy] + ' weighted score'} />
              <span>{item.score.toFixed(1)}</span>
            </li>)}
          </ul>
          <p>Selected plan points · Cost {decision.scoreBreakdown.cost.toFixed(1)} · Time {decision.scoreBreakdown.duration.toFixed(1)}
            {' · '}Splits {decision.scoreBreakdown.splits.toFixed(1)}</p>
          <h3>Warehouse eligibility</h3>
          <div className="table-wrap" role="region" aria-label="Warehouse eligibility" tabIndex={0}><table><thead><tr><th>Hub</th><th>Eligibility</th><th>Stock</th><th>Capacity</th><th>Estimate</th><th>Units alone</th><th>Cost / time / split points</th></tr></thead>
            <tbody>{run.data?.candidates.map(hub => <tr key={hub.warehouse}>
              <th scope="row">{hub.warehouse}</th><td>{hub.status}</td><td>{hub.stock}</td><td>{hub.capacity}</td>
              <td>{currency.format(hub.shipping)} · {hub.days}d</td><td>{hub.allocatableUnits ?? '—'}</td>
              <td>{hub.scoreBreakdown ? [hub.scoreBreakdown.cost, hub.scoreBreakdown.duration, hub.scoreBreakdown.splits]
                .map(value => value.toFixed(1)).join(' / ') : '—'}</td>
            </tr>)}</tbody></table></div>
        </>}
      </section>
    </main>
  </>;
}

function LabPage() {
  const scenarios = useQuery({ queryKey: ['scenarios'], queryFn: () => api<Scenario[]>('scenarios') });
  return <>
    {scenarios.data ? <Lab scenarios={scenarios.data} /> : <main id="main-content" tabIndex={-1} className="workspace" aria-live="polite">
      {scenarios.isError ? <p role="alert">{scenarios.error.message} <button onClick={() => scenarios.refetch()}>Retry</button></p> : <p>Loading scenarios…</p>}
    </main>}
  </>;
}

function App() {
  const storefront = window.location.pathname === '/store' || window.location.pathname.startsWith('/store/products/');
  return <>
    <a className="skip-link" href="#main-content">Skip to content</a>
    <header className="masthead">
      <span className="brand"><Boxes size={23} /> Fulvoryn</span>
      <nav aria-label="Fulvoryn"><a href="/store" aria-current={storefront ? 'page' : undefined}>Storefront</a>
        <a href="/" aria-current={!storefront ? 'page' : undefined}>Fulfilment Lab</a></nav>
    </header>
    {storefront ? <Commerce /> : <LabPage />}
  </>;
}

createRoot(document.getElementById('root')!).render(<QueryClientProvider client={new QueryClient()}><App /></QueryClientProvider>);
