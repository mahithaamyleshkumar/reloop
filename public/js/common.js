let currentUser = null;

async function initializeCommon() {
  try {
    const data = await API.get('/api/auth/me');
    currentUser = data.user;
  } catch (_error) { currentUser = null; }
  renderNavigation();
}

function renderNavigation() {
  const slot = document.querySelector('[data-nav-actions]');
  if (!slot) return;
  if (currentUser) {
    slot.innerHTML = `
      <a class="btn btn-secondary btn-sm desktop-only" href="/add-product.html">＋ List item</a>
      <a class="btn btn-secondary btn-sm" href="/dashboard.html">${escapeHtml(currentUser.full_name.split(' ')[0])}</a>
      ${currentUser.role === 'ADMIN' ? '<a class="btn btn-secondary btn-sm" href="/admin.html">Admin</a>' : ''}
      <button class="btn btn-sm" id="logoutBtn">Logout</button>`;
    document.getElementById('logoutBtn')?.addEventListener('click', async () => {
      await API.post('/api/auth/logout', {}); location.href = '/';
    });
  } else {
    slot.innerHTML = `<a class="btn btn-secondary btn-sm" href="/login.html">Login</a><a class="btn btn-primary btn-sm" href="/register.html">Join ReLoop</a>`;
  }
}

document.addEventListener('DOMContentLoaded', initializeCommon);
