const test = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const vm = require('node:vm');
const StrikeCore = require('./strike-core.js');

const app = readFileSync(require.resolve('./app.js'), 'utf8');
const germany = {id: 'factory', title: 'Factory talks', country: 'Germany'};
const snapshot = (asOf, rangeStart, rangeEnd) => ({
  asOf, rangeStart, rangeEnd, events: [], watchlist: [germany]
});
const bundled = snapshot('2026-11-12', '2026-11-01', '2027-01-31');
const published = snapshot('2026-12-08', '2026-11-01', '2027-02-28');

function openDashboard(initial = bundled) {
  const controls = new Map();
  function element(id) {
    if (!controls.has(id)) {
      controls.set(id, Object.assign(new EventTarget(), {
        value: id === 'search' ? '' : 'all', children: [], attributes: {},
        setAttribute(name, value) { this.attributes[name] = value; },
        querySelectorAll: () => [], classList: {toggle() {}}, style: {setProperty() {}}
      }));
    }
    return controls.get(id);
  }
  const country = element('country');
  Object.defineProperty(country, 'innerHTML', {set() {
    this.options = [{value: 'all'}];
    this.value = 'all';
  }});
  country.append = option => country.options.push(option);
  const document = Object.assign(new EventTarget(), {
    documentElement: {dataset: {}}, getElementById: element, querySelector: element,
    createElement: () => ({})
  });
  let deliver;
  const fetch = url => {
    if (url === './latest-calendar.json') return new Promise(resolve => { deliver = resolve; });
    return Promise.resolve({ok: url === 'world-map.json', json: async () => []});
  };
  class DashboardDate extends Date {
    constructor(...args) { super(...(args.length ? args : [DashboardDate.now()])); }
    static now() { return Date.parse('2026-12-08T11:00:00Z'); }
  }
  vm.runInNewContext(app, {
    window: Object.assign(new EventTarget(), {STRIKE_DATA: initial, StrikeCore}),
    document, location: {protocol: 'https:'}, fetch, Date: DashboardDate,
    AbortSignal, matchMedia: () => ({matches: true}), setInterval: () => 1,
    clearInterval() {}, clearTimeout() {}
  });
  return {
    element,
    click: id => element(id).dispatchEvent(new Event('click')),
    async publish(data) {
      deliver({ok: true, json: async () => data});
      await new Promise(resolve => setImmediate(resolve));
    }
  };
}

test('hydration updates the default month and keeps the selected view and filters', async () => {
  const dashboard = openDashboard();
  const {element} = dashboard;
  dashboard.click('month-view');
  assert.equal(element('month-title').textContent, 'November 2026');
  element('country').value = 'Germany';
  element('search').value = 'Factory';
  await dashboard.publish(published);
  assert.equal(element('month-title').textContent, 'December 2026');
  assert.equal(element('calendar').hidden, false);
  assert.equal(element('search').value, 'Factory');
  assert.equal(element('country').value, 'Germany');
});

test('a manually browsed month survives hydration', async () => {
  const dashboard = openDashboard();
  dashboard.click('month-view');
  dashboard.click('next-month');
  dashboard.click('next-month');
  assert.equal(dashboard.element('month-title').textContent, 'January 2027');
  await dashboard.publish(published);
  assert.equal(dashboard.element('month-title').textContent, 'January 2027');
});

test('a timeline date survives hydration, including its month and disabled navigation', async () => {
  const dashboard = openDashboard();
  const slider = dashboard.element('timeline-date');
  slider.value = '65';
  slider.dispatchEvent(new Event('input'));
  await dashboard.publish(published);
  assert.equal(dashboard.element('timeline-current').textContent, 'Tue, 5 Jan 2027');
  assert.equal(dashboard.element('month-title').textContent, 'January 2027');
  assert.equal(dashboard.element('prev-month').disabled, true);
});

test('a previously expired snapshot does not leave the untouched timeline cursor at its old end', async () => {
  const dashboard = openDashboard(snapshot('2026-11-12', '2026-11-01', '2026-11-30'));
  const slider = dashboard.element('timeline-date');
  assert.equal(slider.value, '29');
  await dashboard.publish(published);
  assert.equal(slider.value, '37');
  assert.match(slider.attributes['aria-valuetext'], /^8 Dec 2026/);
});
