/* Norvim admin session guard: 10 minutes of inactivity, shared across admin tabs. */
(() => {
  'use strict';
  const IDLE_LIMIT = 10 * 60 * 1000;
  const KEY = 'norvimAdminLastActivity';
  const LOGIN = '/norvim-private-admin-7f3c91';
  let lastWrite = 0;
  let loggingOut = false;

  const token = localStorage.getItem('adminToken');
  if (!token) {
    if (!location.pathname.includes('private-admin-7f3c91')) location.replace(LOGIN);
    return;
  }

  const now = Date.now();
  let last = Number(localStorage.getItem(KEY) || 0);
  if (!last) {
    last = now;
    localStorage.setItem(KEY, String(last));
  }
  if (now - last >= IDLE_LIMIT) {
    logout('Your admin session ended because it was inactive for 10 minutes.');
    return;
  }

  function touch() {
    const current = Date.now();
    if (current - lastWrite < 5000) return;
    lastWrite = current;
    localStorage.setItem(KEY, String(current));
  }

  async function logout(message) {
    if (loggingOut) return;
    loggingOut = true;
    localStorage.removeItem('adminToken');
    localStorage.removeItem('adminLoggedIn');
    localStorage.removeItem(KEY);
    try { await fetch('/api/admin/logout', { method: 'POST', credentials: 'same-origin', cache: 'no-store' }); } catch (_) {}
    if (message) sessionStorage.setItem('norvimAdminLogoutMessage', message);
    location.replace(LOGIN);
  }

  ['pointerdown', 'keydown', 'touchstart', 'scroll', 'click'].forEach(eventName =>
    window.addEventListener(eventName, touch, { passive: true })
  );

  window.addEventListener('storage', event => {
    if (event.key === 'adminToken' && !event.newValue) logout('You have been signed out.');
    if (event.key === KEY && event.newValue) last = Number(event.newValue) || last;
  });

  setInterval(() => {
    const sharedLast = Number(localStorage.getItem(KEY) || last);
    last = Math.max(last, sharedLast);
    if (Date.now() - last >= IDLE_LIMIT) logout('Your admin session ended because it was inactive for 10 minutes.');
  }, 10000);

  fetch('/api/admin/session', {
    headers: { Authorization: 'Bearer ' + token },
    credentials: 'same-origin',
    cache: 'no-store'
  }).then(response => {
    if (!response.ok) logout('Your admin session has expired. Please sign in again.');
  }).catch(() => {});

  window.norvimAdminLogout = () => logout('You have been signed out.');

  const form = document.getElementById('adminChangePasswordForm');
  if (form) {
    form.addEventListener('submit', async event => {
      event.preventDefault();
      const status = document.getElementById('adminPasswordStatus');
      const button = form.querySelector('button[type="submit"]');
      const currentPassword = document.getElementById('adminCurrentPassword').value;
      const newPassword = document.getElementById('adminNewPassword').value;
      const confirmPassword = document.getElementById('adminConfirmPassword').value;
      if (newPassword !== confirmPassword) { status.textContent = 'New passwords do not match.'; return; }
      button.disabled = true;
      status.textContent = 'Updating password…';
      try {
        const response = await fetch('/api/admin/change-password', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + localStorage.getItem('adminToken') },
          credentials: 'same-origin',
          cache: 'no-store',
          body: JSON.stringify({ currentPassword, newPassword })
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.message || 'Password change failed.');
        status.textContent = data.message || 'Password changed. Sign in again.';
        form.reset();
        setTimeout(() => logout('Your password was changed. Please sign in with your new password.'), 1200);
      } catch (error) {
        status.textContent = error.message;
        button.disabled = false;
      }
    });
  }
})();
