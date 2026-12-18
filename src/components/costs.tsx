'use client';
import { useState } from 'react';
import { providers, providerNames, number, type Observation, type Run } from '@/lib/domain';
import { totals, eur, monthKey, type Pricing } from '@/lib/costs';

export function CostTable({ rows }: { rows: Observation[] }) {
  const all = totals(rows);
  return (
    <>
      <div className="table-scroll">
        <table className="data-table cost-table">
          <thead>
            <tr>
              {[
                'Anbieter',
                'Aufrufe',
                'Input-Tokens',
                'Output-Tokens',
                'Suchaufrufe',
                'Suchkosten¹',
                'Gesamt¹',
              ].map((label) => (
                <th key={label}>{label}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {[...providers, 'total' as const].map((id) => {
              const selected = id === 'total' ? rows : rows.filter((o) => o.provider === id);
              const t = totals(selected);
              return (
                <tr key={id}>
                  <td>{id === 'total' ? 'Gesamt' : providerNames[id]}</td>
                  <td>{number(selected.length)}</td>
                  <td>{number(t.input)}</td>
                  <td>{number(t.output)}</td>
                  <td>
                    {number(t.searches)}
                    {t.unknownSearch > 0 ? ' + ?' : ''}
                  </td>
                  <td>{eur(t.searchEur, 4)}</td>
                  <td>
                    {eur(t.cost, 4)}
                    {t.unknown > 0 ? ' + ?' : ''}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {(all.unknown > 0 || all.unknownSearch > 0) && (
        <p className="cost-note" role="status">
          {all.unknown > 0 && (
            <span>{all.unknown} Aufrufe ohne Kostendaten sind in den Summen nicht enthalten. </span>
          )}
          {all.unknownSearch > 0 && (
            <span>
              Bei {all.unknownSearch} Antworten fehlt die Zahl der Suchen. Jeweils eine Suche ist
              vorläufig eingerechnet.
            </span>
          )}
        </p>
      )}
    </>
  );
}

export function RunCost({ run, rows }: { run: Run; rows: Observation[] }) {
  const spent = totals(rows);
  if (!run.pricing)
    return <p className="cost-note">Für diesen Lauf sind keine Preise hinterlegt.</p>;
  return (
    <details className="run-cost">
      <summary>
        Budget · {eur(spent.cost, 4)}
        {spent.unknown ? ' + ?' : ''} von {eur(run.budgetEur)}{' '}
        <span>Prognose {eur(run.estimateEur)}</span>
      </summary>
      {run.analysis && (
        <p className="cost-note">
          Zusätzliche KI-Analyse · {eur(run.analysis.cost, 4)} von {eur(run.analysis.budget)} ·{' '}
          {run.analysis.model}
        </p>
      )}
      <CostTable rows={rows} />
      <p className="cost-note">
        ¹ Verbrauch zum Listenpreis {run.pricing.version} vor Freikontingenten, netto. 1 USD ={' '}
        {eur(run.pricing.eurPerUsd)}.{' '}
        {run.pendingCall && 'Offene Reserve ' + eur(run.pendingCall.reserve, 4) + '.'}
      </p>
    </details>
  );
}

export function Costs({ rows, pricing }: { rows: Observation[]; pricing: Pricing }) {
  const now = monthKey(new Date().toISOString());
  const [year, setYear] = useState(now.slice(0, 4));
  const [month, setMonth] = useState(now.slice(5));
  const dated = rows.map((o) => ({ o, key: monthKey(o.createdAt) }));
  const analyses = rows.flatMap((o) => (o.ai ? [{ ...o.ai, key: monthKey(o.ai.createdAt) }] : []));
  const yearAi = analyses.filter((a) => a.key.startsWith(year));
  const monthAi = yearAi.filter((a) => !month || a.key.endsWith('-' + month));
  const unknownAi = monthAi.reduce((v, a) => v + (a.unconfirmedReserve ?? 0), 0);
  const aiCost = monthAi.reduce((v, a) => v + a.cost, 0);
  const aiTokens = monthAi.reduce((v, a) => v + a.usage.input + a.usage.output, 0);
  const years = [
    ...new Set([now.slice(0, 4), ...[...dated, ...analyses].map((d) => d.key.slice(0, 4))]),
  ]
    .sort()
    .reverse();
  const annual = dated.filter((d) => d.key.startsWith(year));
  const selected = annual.filter((d) => !month || d.key.endsWith('-' + month)).map((d) => d.o);
  const months = Array.from({ length: 12 }, (_, i) =>
    new Date(2026, i, 1).toLocaleString('de-DE', { month: 'long' }),
  );
  const t = totals(selected);
  const annualCost = totals(annual.map((d) => d.o));
  return (
    <>
      <div className="cost-filters">
        <select aria-label="Kostenjahr" value={year} onChange={(e) => setYear(e.target.value)}>
          {years.map((y) => (
            <option key={y}>{y}</option>
          ))}
        </select>
        <select aria-label="Kostenmonat" value={month} onChange={(e) => setMonth(e.target.value)}>
          <option value="">Ganzes Jahr</option>
          {months.map((name, i) => (
            <option value={String(i + 1).padStart(2, '0')} key={name}>
              {name}
            </option>
          ))}
        </select>
      </div>
      <div className="cost-cards">
        <div className="panel">
          <span>{month ? months[Number(month) - 1] + ' ' + year : 'Auswahl'}</span>
          <strong>
            {eur(t.cost + aiCost)}
            {t.unknown ? ' + ?' : ''}
          </strong>
        </div>
        <div className="panel">
          <span>Gesamtjahr {year}</span>
          <strong>
            {eur(annualCost.cost + yearAi.reduce((v, a) => v + a.cost, 0))}
            {annualCost.unknown ? ' + ?' : ''}
          </strong>
        </div>
        <div className="panel">
          <span>Tokens im Zeitraum</span>
          <strong>{number(t.input + t.output + aiTokens)}</strong>
        </div>
        <div className="panel">
          <span>Erkannte Suchaufrufe</span>
          <strong>{number(t.searches)}</strong>
        </div>
      </div>
      <section className="panel">
        <div className="panel-heading">
          <div>
            <h2>Messungen nach Anbieter</h2>
            <p>
              {selected.length
                ? 'Einschließlich abgebrochener Antworten mit Verbrauchsdaten.'
                : 'Für diesen Zeitraum liegen noch keine Aufrufe vor.'}
            </p>
          </div>
        </div>
        <CostTable rows={selected} />
        <p className="cost-note">
          ¹ Geschätzte Nettokosten mit der Preisliste des jeweiligen Messlaufs. Suchkosten sind im
          Gesamtbetrag enthalten. Rabatte, Freikontingente und Wechselkursdifferenzen können die
          Anbieterrechnung verändern.
        </p>
      </section>
      <section className="panel">
        <div className="panel-heading">
          <div>
            <h2>KI-Analyse · Anthropic</h2>
            <p>
              {monthAi.length} Antworten · {monthAi.reduce((n, a) => n + (a.attempts ?? 1), 0)}{' '}
              Aufrufe · {number(aiTokens)} Tokens · in den Gesamtsummen enthalten
              {unknownAi > 0 && ' · Offene Reserve zusätzlich ' + eur(unknownAi, 4)}
            </p>
          </div>
          <strong>{eur(aiCost, 4)}</strong>
        </div>
      </section>
      <section className="panel tariff">
        <div className="panel-heading">
          <div>
            <h2>Preise für neue Messläufe · {pricing.version}</h2>
            <p>Planungskurs für 1 USD = {eur(pricing.eurPerUsd)}. Tokenpreise je Million in USD.</p>
          </div>
        </div>
        <div className="table-scroll">
          <table className="data-table cost-table">
            <thead>
              <tr>
                <th>Modell</th>
                <th>Input</th>
                <th>Cache</th>
                <th>Output</th>
                <th>1.000 Suchen</th>
              </tr>
            </thead>
            <tbody>
              {providers.map((p) => {
                const r = pricing.rates[p];
                return (
                  <tr key={p}>
                    <td>{r.model}</td>
                    {[r.input, r.cached, r.output, r.search * 1000].map((n, i) => (
                      <td key={i}>{number(n)} $</td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="cost-note">
          Google gewährt monatlich 5.000 gemeinsame Suchanfragen frei. Für das Budget rechnen wir
          jede Suche zum Listenpreis. Bei Claude gilt oberhalb von 100.000 Eingabetokens der
          fünffache Tokenpreis.
        </p>
      </section>
    </>
  );
}
