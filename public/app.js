'use strict';

async function post(path, body) {
  const res = await fetch(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  return res.json();
}

const $ = (id) => document.getElementById(id);

async function initGenerate() {
  const { licenses } = await (await fetch('/api/licenses')).json();
  const select = $('gen-id');
  for (const license of licenses.filter((l) => l.generatable)) {
    const option = document.createElement('option');
    option.value = license.id;
    option.textContent = `${license.id} — ${license.name}`;
    select.appendChild(option);
  }
  $('gen-year').value = new Date().getFullYear();
}

$('detect-btn').addEventListener('click', async () => {
  const result = await post('/api/detect', { text: $('detect-input').value });
  $('detect-summary').textContent = result.id
    ? `${result.id} — ${result.name} (${Math.round(result.confidence * 100)}% match` +
      `${result.holder ? `, holder: ${result.holder}` : ''})` +
      `${result.standard ? '' : ' — NOT a standard text'}`
    : 'Unknown / custom license — read it in full.';
  const list = $('detect-warnings');
  list.replaceChildren();
  for (const warning of result.warnings) {
    const item = document.createElement('li');
    item.textContent = warning;
    list.appendChild(item);
  }
});

$('gen-btn').addEventListener('click', async () => {
  const result = await post('/api/generate', {
    id: $('gen-id').value,
    holder: $('gen-holder').value,
    year: $('gen-year').value,
  });
  $('gen-error').textContent = result.error || '';
  $('gen-output').value = result.text || '';
  $('gen-copy').disabled = !result.text;
});

$('gen-copy').addEventListener('click', async () => {
  await navigator.clipboard.writeText($('gen-output').value);
  $('gen-copy').textContent = 'Copied';
  setTimeout(() => { $('gen-copy').textContent = 'Copy'; }, 1500);
});

$('spdx-btn').addEventListener('click', async () => {
  const result = await post('/api/spdx', { expression: $('spdx-input').value });
  $('spdx-summary').textContent = result.valid
    ? `Valid — ${result.licenses.join(', ')}`
    : result.errors.join('; ');
});

initGenerate();
