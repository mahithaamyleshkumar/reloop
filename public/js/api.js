const API = {
  async request(url, options = {}) {
    const config = { credentials: 'include', ...options };
    if (config.body && !(config.body instanceof FormData)) {
      config.headers = { 'Content-Type': 'application/json', ...(config.headers || {}) };
      config.body = JSON.stringify(config.body);
    }
    const response = await fetch(url, config);
    let data = {};
    try { data = await response.json(); } catch (_e) {}
    if (!response.ok) {
      const error = new Error(data.message || `Request failed (${response.status})`);
      error.status = response.status;
      error.data = data;
      throw error;
    }
    return data;
  },
  get(url) { return this.request(url); },
  post(url, body) { return this.request(url, { method: 'POST', body }); },
  put(url, body) { return this.request(url, { method: 'PUT', body }); },
  patch(url, body) { return this.request(url, { method: 'PATCH', body }); },
  delete(url) { return this.request(url, { method: 'DELETE' }); }
};

function formatCurrency(value) {
  return new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(Number(value || 0));
}
function formatDate(value) {
  if (!value) return '—';
  return new Date(value).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
}
function escapeHtml(value = '') {
  const div = document.createElement('div'); div.textContent = value; return div.innerHTML;
}
function toast(message, type = 'info') {
  let container = document.querySelector('.toast-container');
  if (!container) { container = document.createElement('div'); container.className = 'toast-container'; document.body.appendChild(container); }
  const element = document.createElement('div'); element.className = `toast ${type}`; element.textContent = message;
  container.appendChild(element); setTimeout(() => element.remove(), 4200);
}
function getQuery(name) { return new URLSearchParams(location.search).get(name); }
function conditionLabel(value = '') { return value.replaceAll('_',' ').toLowerCase().replace(/\b\w/g, c => c.toUpperCase()); }
