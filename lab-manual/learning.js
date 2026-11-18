(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const format = value => value.toLocaleString('en', { maximumSignificantDigits: 8 });
  const chemicalLabels = { N: 'N', P: 'P', P2O5: 'P₂O₅', K: 'K', K2O: 'K₂O' };
  const factors = { N: 1, P: 1, P2O5: 2.2914, K: 1, K2O: 1.2046 };
  const families = { N: 'N', P: 'P', P2O5: 'P', K: 'K', K2O: 'K' };

  function number(id) {
    const input = $(id);
    const value = input.valueAsNumber;
    if (!input.value.trim() || !Number.isFinite(value)) throw Error('Enter a finite number in every required field.');
    return value;
  }
  function show(formId, outputId, calculate) {
    const form = $(formId);
    if (!form) return;
    form.addEventListener('submit', event => {
      event.preventDefault();
      try { $(outputId).textContent = calculate(); }
      catch (error) { $(outputId).textContent = error.message; }
    });
    form.addEventListener('input', () => { $(outputId).textContent = ''; });
    form.addEventListener('change', () => { $(outputId).textContent = ''; });
  }

  show('conversion-form', 'conversion-result', () => {
    const value = number('conversion-value');
    const target = $('conversion-kind').value;
    const unit = $('conversion-unit').value;
    if (value < 0) throw Error('Enter a nonnegative concentration or mass fraction.');
    if (unit === '% by mass' && value > 100) throw Error('Check the entered percentage. It exceeds 100%.');
    const source = { P2O5: 'P', P: 'P2O5', K2O: 'K', K: 'K2O' }[target];
    const result = value * factors[target] / factors[source];
    if (!Number.isFinite(result)) throw Error('The calculation exceeds the supported numeric range. Check the inputs.');
    return format(value) + ' ' + unit + ' as ' + chemicalLabels[source] + ' = ' +
      format(result) + ' ' + unit + ' as ' + chemicalLabels[target] +
      (unit === '% by mass' && result > 100 ? '. Review the chemical basis because the converted result exceeds 100%.' : '');
  });

  show('extract-form', 'extract-result', () => {
    const reading = number('extract-reading');
    const blank = number('extract-blank');
    const dilution = number('extract-dilution');
    const volume = number('extract-volume');
    const mass = number('extract-mass');
    const from = $('extract-chemical').value;
    const to = $('extract-report').value;
    const basis = $('extract-basis').value;
    if (families[from] !== families[to]) throw Error('Select compatible chemical bases, such as P and P₂O₅ or K and K₂O.');
    if (reading - blank < 0) throw Error('The blank-corrected result is negative. Review the readings and method reporting rule.');
    if (dilution < 1 || volume <= 0 || mass <= 0) throw Error('Use a positive mass and volume, with a dilution factor of at least 1.');
    let result = (reading - blank) * dilution * volume / mass / 10000 * factors[to] / factors[from];
    if (basis === 'dry-corrected') {
      const moisture = number('extract-moisture');
      if (moisture < 0 || moisture >= 100) throw Error('Use a moisture percentage from 0 to less than 100.');
      result /= 1 - moisture / 100;
    }
    if (!Number.isFinite(result)) throw Error('The calculation exceeds the supported numeric range. Check the inputs.');
    const label = basis === 'received' ? 'as received' : 'dry basis';
    return format(result) + '% ' + chemicalLabels[to] + ' by mass (' + label + '). ' +
      'Calculated from ' + format(reading - blank) + ' mg/L blank-corrected ' + chemicalLabels[from] +
      ', dilution ' + format(dilution) + ', ' + format(volume) + ' mL and ' + format(mass) + ' g.' +
      (result > 100 ? ' Review the input values and reporting basis because the result exceeds 100%.' : '');
  });

  show('moisture-form', 'moisture-result', () => {
    const tare = number('moisture-tare');
    const initial = number('moisture-wet');
    const final = number('moisture-dry');
    if (tare < 0 || initial <= tare || final < tare || final > initial) {
      throw Error('Use masses with initial > container, container ≤ final, and final ≤ initial.');
    }
    return format((initial - final) / (initial - tare) * 100) + '% loss on drying on the initial-sample mass basis.';
  });

  if ($('extract-form')) {
    const basis = $('extract-basis');
    const moisture = $('extract-moisture');
    const updateBasis = () => {
      moisture.disabled = basis.value !== 'dry-corrected';
      moisture.required = basis.value === 'dry-corrected';
      moisture.closest('label').hidden = moisture.disabled;
    };
    basis.addEventListener('change', updateBasis);
    updateBasis();
    $('extract-example').addEventListener('click', () => {
      const example = {
        'extract-reading': '20', 'extract-blank': '0', 'extract-dilution': '100',
        'extract-volume': '250', 'extract-mass': '1', 'extract-chemical': 'N',
        'extract-report': 'N', 'extract-basis': 'received', 'extract-moisture': '0'
      };
      for (const [id, value] of Object.entries(example)) $(id).value = value;
      updateBasis();
      $('extract-form').requestSubmit();
    });
  }

  const query = $('instrument-query');
  if (query) {
    query.closest('label').hidden = false;
    const cards = [...document.querySelectorAll('.instrument')];
    const searchable = cards.map(card => card.textContent.toLowerCase().normalize('NFKD'));
    const filter = () => {
      const terms = query.value.trim().toLowerCase().normalize('NFKD').split(/\s+/).filter(Boolean);
      cards.forEach((card, i) => { card.hidden = !terms.every(term => searchable[i].includes(term)); });
      const count = cards.filter(card => !card.hidden).length;
      $('instrument-count').textContent = count + ' of ' + cards.length + ' instrument guides';
      $('instrument-empty').hidden = count > 0;
    };
    query.addEventListener('input', filter);
    filter();
  }
})();
