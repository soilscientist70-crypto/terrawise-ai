(() => {
  'use strict';

  const root = document.getElementById('mineralogy');
  if (!root) return;
  const el = name => root.querySelector('#xrd-' + name);
  const starterSource = 'USGS OFR 81-953-A, Table 10';
  const starter = [
    ['Quartz', [4.26, 3.34, 2.46, 2.28, 2.24, 2.13, 1.98, 1.82, 1.67]],
    ['Calcite', [3.04, 2.85, 2.29, 2.10, 1.91, 1.88]],
    ['Dolomite', [2.89, 2.19]],
    ['Gypsum', [7.56, 4.27, 3.06]],
    ['Illite', [10.0, 4.97, 4.47, 2.56, 2.38]],
    ['Kaolinite', [7.14, 4.46, 3.58, 2.56, 2.50, 2.38, 2.33, 1.98, 1.79]],
    ['Anatase', [3.52, 2.38, 1.89, 1.70, 1.67]],
    ['Rutile', [3.25, 2.49, 1.69]],
    ['Pyrite', [3.13, 2.71, 2.42, 2.21, 1.92, 1.63]]
  ].map(([mineral, spacings]) => ({ mineral, spacings, source: starterSource }));

  let imported = [];
  const clearResult = () => {
    el('results').replaceChildren();
    el('status').textContent = '';
  };
  const lines = value => value.replace(/^\uFEFF/, '').split(/\r\n|[\n\r]/).map(s => s.trim()).filter(Boolean);
  const unique = values => [...new Set(values)];
  const isAngle = value => Number.isFinite(value) && value > 0 && value < 180;
  const toAngle = (spacing, wavelength) => 360 / Math.PI * Math.asin(wavelength / (2 * spacing));

  function parsePeaks(text, units) {
    const rows = lines(text);
    const header = rows[0]?.replace(/^"|"$/g, '').toLowerCase();
    if (header === 'two_theta' || header === 'd_angstrom') {
      units = header;
      rows.shift();
    }
    if (!rows.length || rows.length > 1000) throw Error('Enter 1 to 1,000 sample peaks.');
    const peaks = rows.map((row, index) => {
      const value = Number(row.replace(/^"|"$/g, ''));
      if (!Number.isFinite(value) || value <= 0 || (units === 'two_theta' && !isAngle(value))) {
        throw Error('Invalid sample peak on data row ' + (index + 1) + '. Use one positive number per line and degrees 2θ below 180.');
      }
      return value;
    });
    return { units, peaks: unique(peaks) };
  }

  function parseReferences(text) {
    const rows = lines(text);
    const header = rows.shift()?.replace(/"/g, '').toLowerCase().split(',').map(s => s.trim()).join(',');
    if (header !== 'mineral,d_angstrom,source') throw Error('Use the CSV header mineral,d_angstrom,source.');
    if (!rows.length || rows.length > 5000) throw Error('Include 1 to 5,000 reference data rows.');
    const records = new Map();
    const csvRow = /^\s*("(?:[^"]|"")*"|[^",]*)\s*,\s*("(?:[^"]|"")*"|[^",]*)\s*,\s*("(?:[^"]|"")*"|[^",]*)\s*$/;
    for (const [index, row] of rows.entries()) {
      const cells = row.match(csvRow)?.slice(1).map(s => s.trim().replace(/^"|"$/g, '').replace(/""/g, '"').trim());
      const [mineral, d, source] = cells ?? [];
      const spacing = Number(d);
      if (!mineral || !source || mineral.length > 120 || source.length > 300 || !Number.isFinite(spacing) || spacing <= 0) {
        throw Error('Invalid reference data row ' + (index + 1) + '. Supply a mineral name, positive d-spacing and source.');
      }
      const key = JSON.stringify([mineral.toLowerCase(), source]);
      if (!records.has(key)) records.set(key, { mineral, source, spacings: [] });
      records.get(key).spacings.push(spacing);
    }
    if (records.size > 250) throw Error('Import at most 250 reference patterns.');
    return [...records.values()].map(record => ({ ...record, spacings: unique(record.spacings) }));
  }

  // Sorted two-pointer search maximizes the number of one-to-one matches per pattern.
  function compare(sample, record, wavelength, tolerance) {
    const reference = record.spacings.map(d => toAngle(d, wavelength)).filter(isAngle).sort((a, b) => a - b);
    const pairs = [];
    let i = 0;
    let j = 0;
    while (i < sample.length && j < reference.length) {
      const delta = sample[i] - reference[j];
      if (Math.abs(delta) <= tolerance + 1e-10) pairs.push([sample[i++], reference[j++]]);
      else if (delta < 0) i++;
      else j++;
    }
    return { ...record, pairs, total: reference.length, omitted: record.spacings.length - reference.length };
  }

  function writeTable(candidates) {
    const box = document.createElement('div');
    box.className = 'xrd-table';
    box.tabIndex = 0;
    box.setAttribute('role', 'region');
    box.setAttribute('aria-label', 'XRD candidate matches');
    const table = document.createElement('table');
    const header = table.createTHead().insertRow();
    for (const label of ['Candidate', 'Matched / usable peaks', 'Sample → reference (°2θ)', 'Reference']) {
      const cell = document.createElement('th');
      cell.scope = 'col';
      cell.textContent = label;
      header.append(cell);
    }
    const body = table.createTBody();
    for (const item of candidates) {
      const row = body.insertRow();
      const pairs = item.pairs.map(([sample, reference]) => sample.toFixed(3) + ' → ' + reference.toFixed(3));
      for (const value of [item.mineral, item.pairs.length + ' / ' + item.total, pairs.join(', '), item.source]) {
        row.insertCell().textContent = value;
      }
    }
    box.append(table);
    el('results').append(box);
  }

  function run() {
    clearResult();
    try {
      const wavelength = el('wavelength').valueAsNumber;
      const tolerance = el('tolerance').valueAsNumber;
      if (!Number.isFinite(wavelength) || wavelength < 0.01 || wavelength > 20) throw Error('Enter a wavelength between 0.01 and 20 Å.');
      if (!Number.isFinite(tolerance) || tolerance < 0.01 || tolerance > 0.50) throw Error('Enter a tolerance between 0.01 and 0.50° 2θ.');
      const { units, peaks } = parsePeaks(el('peaks').value, el('units').value);
      const sample = peaks.map(peak => units === 'd_angstrom' ? toAngle(peak, wavelength) : peak).sort((a, b) => a - b);
      if (sample.some(peak => !isAngle(peak))) throw Error('A sample spacing cannot be converted with this wavelength. Check the peak units and wavelength.');
      const references = [...starter, ...imported];
      const screened = references.map(record => compare(sample, record, wavelength, tolerance));
      const candidates = screened.filter(item => item.pairs.length >= 2)
        .sort((a, b) => b.pairs.length - a.pairs.length || b.pairs.length / b.total - a.pairs.length / a.total || a.mineral.localeCompare(b.mineral));
      const singles = screened.filter(item => item.pairs.length === 1).length;
      const omitted = screened.reduce((sum, item) => sum + item.omitted, 0);
      const summary = candidates.length
        ? candidates.length + ' candidate patterns from ' + sample.length + ' unique sample peaks.'
        : 'No candidate patterns matched at least two peaks.';
      el('status').textContent = summary + (singles ? ' Single-peak hits excluded: ' + singles + '.' : '') +
        (omitted ? ' Reference reflections incompatible with the wavelength: ' + omitted + '.' : '');
      if (candidates.length) writeTable(candidates);
    } catch (error) {
      el('status').textContent = error.message;
    }
  }

  function updateLibrary() {
    el('library-status').textContent = '9 starter reference patterns. Imported reference patterns: ' + imported.length + '.';
    el('clear-library').hidden = !imported.length;
    clearResult();
  }

  async function loadFile(input, onRead, status) {
    const file = input.files[0];
    if (!file) return;
    try {
      if (file.size > 512 * 1024) throw Error('Use a file smaller than 512 KB.');
      onRead(await file.text());
    } catch (error) {
      status.textContent = error.message;
    } finally {
      input.value = '';
    }
  }

  el('sample-file').addEventListener('change', event => {
    clearResult();
    loadFile(event.target, text => {
      const { units, peaks } = parsePeaks(text, el('units').value);
      el('units').value = units;
      el('peaks').value = peaks.join('\n');
      el('status').textContent = 'Loaded ' + peaks.length + ' unique peaks. Select Match peaks to screen the sample.';
    }, el('status'));
  });
  el('ref-file').addEventListener('change', event => loadFile(event.target, text => {
    imported = parseReferences(text);
    updateLibrary();
  }, el('library-status')));
  el('clear-library').addEventListener('click', () => {
    imported = [];
    updateLibrary();
  });
  for (const field of ['units', 'wavelength', 'tolerance', 'peaks']) el(field).addEventListener('input', clearResult);
  el('run').addEventListener('click', run);
  el('example').addEventListener('click', () => {
    el('units').value = 'two_theta';
    el('wavelength').value = '1.5406';
    el('tolerance').value = '0.20';
    el('peaks').value = [4.26, 3.34, 3.04, 2.85, 2.46, 2.28, 2.13, 2.10, 1.98, 1.88]
      .map(d => toAngle(d, 1.5406).toFixed(3)).join('\n');
    run();
  });
})();
