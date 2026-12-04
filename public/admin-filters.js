const filters = document.querySelector('[data-order-filters]');
const search = filters.querySelector('[data-order-search]');
const mode = filters.querySelector('[data-order-mode]');
const payment = filters.querySelector('[data-order-payment]');
const count = filters.querySelector('[data-order-count]');
const empty = document.querySelector('[data-no-matches]');
const orders = Array.from(document.querySelectorAll('[data-order-row]'), row => ({
  row,
  searchable: (row.dataset.reference + ' ' + row.cells[0].textContent).toLowerCase()
}));

function updateOrders() {
  let matches = 0;
  const query = search.value.trim().toLowerCase();
  for (const { row, searchable } of orders) {
    row.hidden = !searchable.includes(query) || (mode.value !== '' && row.dataset.mode !== mode.value) ||
      (payment.value !== '' && row.dataset.payment !== payment.value);
    if (!row.hidden) matches += 1;
  }
  empty.hidden = matches > 0;
  count.textContent = `${matches} of ${orders.length} orders`;
}

filters.hidden = false;
search.addEventListener('input', updateOrders);
mode.addEventListener('change', updateOrders);
payment.addEventListener('change', updateOrders);
updateOrders();
