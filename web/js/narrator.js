// Turns models, states and steps into sentences. All copy comes from the translator.

import { fieldsOf, letterOf, phaseKey } from './catalog.js';

export class Narrator {
  constructor(translator, bug, version) {
    this.t = translator;
    this.bug = bug;
    this.version = version;
    this.base = `bugs.${bug.slug}`;
  }

  text(key, params) {
    return this.t.text(`${this.base}.${key}`, params);
  }

  actor(actor) {
    return this.text(`actors.${this.bug.programOf(actor, this.version)}`, { id: letterOf(actor) });
  }

  value(field, state) {
    const raw = state.shared[field.slot];
    switch (field.type) {
      case 'number': return this.t.number(raw);
      case 'owner': return raw === 0 ? this.t.text('values.free') : this.actor(raw - 1);
      case 'yes-no': return this.t.text(raw === 0 ? 'values.no' : 'values.yes');
      case 'value': return this.t.text(`values.${['empty', 'old', 'new'][raw]}`);
      case 'job': return this.t.text(`values.${['queued', 'taken', 'acknowledged'][raw]}`);
      default: throw new Error(`unknown field type ${field.type}`);
    }
  }

  fields(state) {
    return fieldsOf(this.bug, this.version).map((field) => ({
      key: field.key,
      label: this.text(`fields.${field.key}`),
      value: this.value(field, state),
    }));
  }

  status(state, actor) {
    return this.text(`phases.${phaseKey(this.bug, this.version, actor, state.phases[actor])}`);
  }

  step(report, edge) {
    const before = report.states[edge.from];
    const after = report.states[edge.to];
    const key = this.bug.stepKey(edge, before, after, this.version);
    return this.text(`steps.${key}`, {
      actor: this.actor(edge.actor),
      ...Object.fromEntries(this.bug.fields.map((field) => [field.key, this.value(field, after)])),
    });
  }

  /** What went wrong, in plain words, with the values of the broken state. */
  explanation(report) {
    const last = report.states[report.witness.at(-1).to];
    return this.text(`explanation.${report.actors === 2 ? 'two' : 'many'}`, {
      ...Object.fromEntries(this.bug.fields.map((field) => [field.key, this.value(field, last)])),
    });
  }

  verdict(report) {
    switch (report.verdict) {
      case 'violated':
        return {
          title: this.explanation(report),
          detail: this.t.text('verdict.violated', {
            count: report.witness.length,
            states: report.states.length,
          }),
        };
      case 'proved':
        return {
          title: this.t.text('verdict.proved', {
            count: report.provedStates,
            violations: report.violations,
          }),
          detail: this.text('why-fixed'),
        };
      default:
        return {
          title: this.t.text('verdict.not-proved', { count: report.states.length }),
          detail: this.t.text('verdict.not-proved-detail'),
        };
    }
  }
}
