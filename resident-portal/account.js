'use strict';
const API_BASE_URL = '';
const accountKey = 'vincetigo_session';
const unit = new URLSearchParams(location.search).get('unit');
const loginPath = '/resident-portal/' + (['apartment-2', 'apartment-3'].includes(unit) ? '?unit=' + unit : '');
function logout() {
  sessionStorage.removeItem(accountKey);
  location.replace(loginPath);
}
function clearRejectedAdminSession(error) {
  if (['Authentication required', 'Unauthorized access', 'Session is no longer valid'].includes(error.message)) {
    logout();
    return true;
  }
  return false;
}
function showDemoStatus(message) {
  document.getElementById('account-status').textContent = message;
}
function switchTab(tabId) {
  for (const section of document.querySelectorAll('.tab-content')) section.classList.toggle('active', section.id === tabId);
  document.getElementById('tab-btn-payment').setAttribute('aria-pressed', tabId === 'payment-tab');
  document.getElementById('tab-btn-maintenance').setAttribute('aria-pressed', tabId === 'maintenance-tab');
}
async function start() {
  if (!sessionStorage.getItem(accountKey)) return logout();
  try {
    const { user } = await portalApi('/api/auth/me');
    if (user?.role === 'admin') {
      await loadAdminDispatchTickets();
      renderAdminListings();
      renderAdminTickets();
      renderStats();
      document.getElementById('view-admin').classList.remove('hidden');
    } else if (user?.role === 'resident') {
      const button = document.getElementById('rent-payment-link');
      if (unit === 'apartment-2' || unit === 'apartment-3') {
        document.getElementById('resident-unit-label').textContent = 'Apartment ' + unit.at(-1) + ' · Philadelphia';
        button.dataset.paymentUnit = unit;
        if (unit === 'apartment-3') {
          button.dataset.paymentPurpose = 'rent';
          document.getElementById('balance-label').textContent = 'Monthly balance';
          document.getElementById('rent-payment-label').textContent = 'Pay rent with Stripe';
        }
      }
      switchTab('payment-tab');
      renderTenantTickets();
      document.getElementById('view-portal').classList.remove('hidden');
    } else return logout();
    showDemoStatus('');
  } catch (error) {
    if (!clearRejectedAdminSession(error)) showDemoStatus('Account unavailable. Refresh to try again or sign out.');
  }
}
window.addEventListener('pageshow', event => { if (event.persisted) location.reload(); });
async function portalApi(path, options = {}) {
  const headers = new Headers(options.headers || {});
  if (options.body) headers.set('Content-Type', 'application/json');
  const token = sessionStorage.getItem('vincetigo_session');
  if (token) headers.set('Authorization', `Bearer ${token}`);

  const response = await fetch(`${API_BASE_URL}${path}`, { ...options, headers });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || `Request failed (${response.status}).`);
  return result;
}
function ensureAccessibleControlNames(root = document) {
  const selector = 'button, input:not([type="hidden"]), select, textarea';
  const controls = root.matches?.(selector) ? [root] : root.querySelectorAll(selector);
  const closeActions = {
    closeResidentLoginModal: 'Close resident login dialog',
    closeApplyNowModal: 'Close application dialog',
    closeFeedbackModal: 'Close feedback dialog',
    closeListingDetail: 'Close property details',
  };

  controls.forEach((control) => {
    if (control.hasAttribute('aria-label')) return;

    const associatedLabel = control.closest('label')
      || control.parentElement?.querySelector(':scope > label');
    const action = control.getAttribute('onclick') || '';
    const closeAction = Object.keys(closeActions).find((name) => action.includes(name));
    const selectChange = control.getAttribute('onchange') || '';
    const imageAlt = control.querySelector('img')?.alt;
    const buttonText = control.tagName === 'BUTTON'
      ? control.textContent.replace(/\s+/g, ' ').trim()
      : '';
    let accessibleName = associatedLabel?.textContent.replace(/\s+/g, ' ').trim()
      || (closeAction ? closeActions[closeAction] : '')
      || imageAlt
      || (buttonText && !['×', '✕', '←', '→'].includes(buttonText) ? buttonText : '')
      || control.getAttribute('placeholder')
      || control.getAttribute('title');

    if (!accessibleName && selectChange.includes('updateTicketStatus')) {
      accessibleName = 'Maintenance ticket status';
    } else if (!accessibleName && selectChange.includes('updateTicketAssignee')) {
      accessibleName = 'Maintenance ticket assignee';
    } else if (!accessibleName && action.includes('changeDetailImage(-1)')) {
      accessibleName = 'Previous property photo';
    } else if (!accessibleName && action.includes('changeDetailImage(1)')) {
      accessibleName = 'Next property photo';
    }

    if (!accessibleName && control.id) {
      accessibleName = control.id.replace(/-/g, ' ');
    }
    if (accessibleName) control.setAttribute('aria-label', accessibleName);
  });
}

ensureAccessibleControlNames();
new MutationObserver((mutations) => {
  mutations.forEach(({ addedNodes }) => {
    addedNodes.forEach((node) => {
      if (node.nodeType === Node.ELEMENT_NODE) ensureAccessibleControlNames(node);
    });
  });
}).observe(document.body, { childList: true, subtree: true });
const listingSeedData = [
  {
    id: 'listing-101',
    title: 'The Spruce Townhouse',
    price: '$2,250/mo',
    beds: 2,
    baths: 2,
    sqft: 1150,
    description: 'A refined two-bedroom townhouse in the heart of Center City, offering bright natural light, modern finishes, and effortless access to transit, dining, and nearby green spaces. The home is designed for comfortable urban living with premium fixtures and a flexible layout that accommodates both work and downtime.',
    images: [
      'https://images.unsplash.com/photo-1545324418-cc1a3fa10c00?auto=format&fit=crop&w=1200&q=80',
      'https://images.unsplash.com/photo-1502672260266-1c1ef2d93688?auto=format&fit=crop&w=1200&q=80',
      'https://images.unsplash.com/photo-1494526585095-c41746248156?auto=format&fit=crop&w=1200&q=80',
      'https://images.unsplash.com/photo-1484154218962-a197022b5858?auto=format&fit=crop&w=1200&q=80'
    ]
  },
  {
    id: 'listing-102',
    title: 'Fishtown Modern Loft',
    price: '$1,850/mo',
    beds: 1,
    baths: 1,
    sqft: 820,
    description: 'This chic loft in Fishtown blends industrial character with updated comfort, including high ceilings, sleek finishes, and a highly walkable neighborhood setting. Ideal for a creative professional or compact household seeking a central location near dining, nightlife, and transit.',
    images: [
      'https://images.unsplash.com/photo-1502672260266-1c1ef2d93688?auto=format&fit=crop&w=1200&q=80',
      'https://images.unsplash.com/photo-1448630360428-65456885c650?auto=format&fit=crop&w=1200&q=80',
      'https://images.unsplash.com/photo-1494526585095-c41746248156?auto=format&fit=crop&w=1200&q=80',
      'https://images.unsplash.com/photo-1484154218962-a197022b5858?auto=format&fit=crop&w=1200&q=80'
    ]
  },
  {
    id: 'listing-103',
    title: 'Fairmount Contemporary',
    price: '$2,600/mo',
    beds: 3,
    baths: 2.5,
    sqft: 1400,
    description: 'A thoughtfully updated residence with elevated materials, generous natural light, and well-proportioned rooms suited for families and professionals alike. Located near Fairmount’s parks, museums, and community amenities, it offers both historic charm and modern convenience in one polished package.',
    images: [
      'https://images.unsplash.com/photo-1600585154340-be6161a56a0c?auto=format&fit=crop&w=1200&q=80',
      'https://images.unsplash.com/photo-1505693416388-ac5ce068fe85?auto=format&fit=crop&w=1200&q=80',
      'https://images.unsplash.com/photo-1512917774080-9991f1c4c750?auto=format&fit=crop&w=1200&q=80',
      'https://images.unsplash.com/photo-1494526585095-c41746248156?auto=format&fit=crop&w=1200&q=80'
    ]
  }
];

function getDefaultListingImages() {
  return [
    'https://images.unsplash.com/photo-1494526585095-c41746248156?auto=format&fit=crop&w=1200&q=80',
    'https://images.unsplash.com/photo-1502672260266-1c1ef2d93688?auto=format&fit=crop&w=1200&q=80',
    'https://images.unsplash.com/photo-1600585154340-be6161a56a0c?auto=format&fit=crop&w=1200&q=80',
    'https://images.unsplash.com/photo-1484154218962-a197022b5858?auto=format&fit=crop&w=1200&q=80'
  ];
}

function normalizeListing(listing) {
  if (!listing || !listing.id) return listing;

  return {
    ...listing,
    images: Array.isArray(listing.images) && listing.images.length ? listing.images : getDefaultListingImages()
  };
}

function getPropertyImageAlt(listing, image, index) {
  const imageUrl = String(image || '');
  let view = `property photo ${index + 1}`;

  if (imageUrl.includes('photo-1545324418')) view = 'multi-family property exterior';
  else if (imageUrl.includes('photo-1502672260266')) view = 'interior living room';
  else if (
    imageUrl.includes('photo-1494526585095')
    || imageUrl.includes('photo-1448630360428')
    || imageUrl.includes('photo-1600585154340')
    || imageUrl.includes('photo-1512917774080')
  ) view = 'property exterior';
  else if (imageUrl.includes('photo-1484154218962')) view = 'interior kitchen';
  else if (imageUrl.includes('photo-1505693416388')) view = 'interior bedroom';

  const neighborhoods = {
    'listing-101': 'Center City',
    'listing-102': 'Fishtown',
    'listing-103': 'Fairmount',
  };
  const neighborhood = neighborhoods[listing.id] || 'Philadelphia';
  return `${view} of ${listing.title} in ${neighborhood}, Philadelphia`;
}

function getStoredListings() {
  const stored = localStorage.getItem('vincetigo_listings');
  if (stored) {
    try {
      const parsed = JSON.parse(stored);
      if (Array.isArray(parsed) && parsed.length) {
        return parsed.map(normalizeListing).filter(Boolean);
      }
    } catch (e) {}
  }
  localStorage.setItem('vincetigo_listings', JSON.stringify(listingSeedData.map(normalizeListing)));
  return listingSeedData.map(normalizeListing);
}

let listingData = getStoredListings();

function saveListings(data) {
  listingData = data.map(normalizeListing).filter(Boolean);
  localStorage.setItem('vincetigo_listings', JSON.stringify(listingData));

  renderAdminListings();
}
// Default Seed Data
const initialTickets = [
  {
    id: 'VIN-102',
    unit: 'Unit 3B (Address undisclosed)',
    title: 'Master bath ventilation motor resonance',
    category: 'Electrical',
    priority: 'Standard',
    status: 'Contractor Dispatched',
    date: 'Sept 12, 2026',
    assignee: 'Apex Electricians LLC',
    notes: 'Tech scheduled for Tuesday window 10am-12pm.'
  },
  {
    id: 'VIN-101',
    unit: 'Unit 3B (Address undisclosed)',
    title: 'Kitchen drainage cycle slow discharge',
    category: 'Plumbing',
    priority: 'Urgent',
    status: 'In Progress',
    date: 'Sept 14, 2026',
    assignee: 'Center City Plumbing Co.',
    notes: 'Main trap cleared. Technician replacing rubber gaskets.'
  }
];

// Local Storage Persistence
function getStoredTickets() {
  const stored = localStorage.getItem('vincetigo_tickets');
  if (stored) {
    try { return JSON.parse(stored); } catch (e) { }
  }
  localStorage.setItem('vincetigo_tickets', JSON.stringify(initialTickets));
  return initialTickets;
}

function saveTickets(data) {
  localStorage.setItem('vincetigo_tickets', JSON.stringify(data));
  renderTenantTickets();
  renderAdminTickets();
  renderStats();
}

let tickets = getStoredTickets();
let adminTickets = [];

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, character => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[character]);
}

// Helper: Style Badges based on status
function getStatusBadge(status) {
  switch (status) {
    case 'Submitted':
      return 'bg-zinc-900 text-zinc-300 border-zinc-700';
    case 'Under Review':
      return 'bg-purple-950/60 text-purple-400 border-purple-500/30';
    case 'Contractor Dispatched':
      return 'bg-amber-950/60 text-amber-400 border-amber-500/30';
    case 'In Progress':
      return 'bg-indigo-950/60 text-indigo-400 border-indigo-500/30';
    case 'Completed':
      return 'bg-emerald-950/60 text-emerald-400 border-emerald-500/30';
    default:
      return 'bg-zinc-900 text-zinc-300 border-zinc-700';
  }
}

// Render Resident View Tickets
function renderTenantTickets() {
  const container = document.getElementById('tenant-tickets-container');
  const countEl = document.getElementById('tenant-ticket-count');
  const activeCount = tickets.filter(t => t.status !== 'Completed').length;

  countEl.innerText = `${activeCount} Active`;

  if (tickets.length === 0) {
    container.innerHTML = `<div class="p-8 text-center text-zinc-500 text-sm">No maintenance requests logged.</div>`;
    return;
  }

  container.innerHTML = tickets.map(t => `
    <div class="p-5 hover:bg-obsidian/40 rounded-lg transition space-y-2.5">
      <div class="flex items-center justify-between">
        <div class="flex items-center gap-2">
          <span class="text-xs font-mono font-bold text-zinc-400">${escapeHtml(t.id)}</span>
          <span class="text-[10px] uppercase font-bold px-2 py-0.5 rounded border ${getStatusBadge(t.status)}">${escapeHtml(t.status)}</span>
          ${t.priority === 'Urgent' ? '<span class="text-[10px] uppercase font-bold px-2 py-0.5 rounded bg-rose-950/60 text-rose-400 border border-rose-500/30">Urgent</span>' : ''}
        </div>
        <span class="text-xs text-zinc-500 font-mono">${escapeHtml(t.date)}</span>
      </div>

      <h4 class="font-semibold text-zinc-200 text-sm">${escapeHtml(t.title)}</h4>

      <div class="flex flex-wrap items-center gap-4 text-xs text-zinc-400 pt-1">
        <span>Category: <strong class="text-zinc-300">${escapeHtml(t.category)}</strong></span>
        ${t.assignee ? `<span>Assigned Trade: <strong class="text-indigo-400">${escapeHtml(t.assignee)}</strong></span>` : ''}
      </div>

      ${t.notes ? `
        <div class="mt-2 bg-obsidian/60 border border-surfaceBorder rounded-lg p-2.5 text-xs text-zinc-300 flex items-start gap-2">

          <span><strong>Operator Note:</strong> ${escapeHtml(t.notes)}</span>
        </div>
      ` : ''}
    </div>
  `).join('');


}

// Render Back-End Admin Management Panel
function renderAdminListings() {
  const container = document.getElementById('admin-listings-container');
  const countEl = document.getElementById('admin-listing-count');
  if (!container) return;

  if (countEl) countEl.textContent = `${listingData.length} active`;

  container.innerHTML = listingData.filter(item => /^[\w-]+$/.test(item.id)).map((listing) => {
    const normalizedListing = normalizeListing(listing) || listing;
    const images = Array.isArray(normalizedListing.images) && normalizedListing.images.length ? normalizedListing.images : getDefaultListingImages();

    return `
    <div class="p-4 border-b border-surfaceBorder last:border-b-0">
      <div class="flex items-center justify-between gap-4">
        <div class="min-w-0">
          <div class="text-sm font-semibold text-white truncate">${escapeHtml(normalizedListing.title)}</div>
          <div class="mt-1 text-[11px] text-zinc-400">${escapeHtml(normalizedListing.price)} • ${escapeHtml(normalizedListing.beds)} bed • ${escapeHtml(normalizedListing.baths)} bath</div>
        </div>
        <button type="button" onclick="removeListing('${normalizedListing.id}')" class="px-3 py-2 text-[10px] font-bold uppercase tracking-wider rounded-lg bg-rose-950/40 border border-rose-500/30 text-rose-300 hover:bg-rose-900/50 transition">
          Remove
        </button>
      </div>

      <div class="mt-4 flex flex-wrap gap-2">
        ${images.map((image, index) => `
          <div class="relative w-16 h-16 overflow-hidden rounded-lg border border-surfaceBorder bg-obsidian">
            <img src="${escapeHtml(image)}" alt="${escapeHtml(getPropertyImageAlt(normalizedListing, image, index))}" class="w-full h-full object-cover">
            <button type="button" onclick="removePhotoFromListing('${normalizedListing.id}', ${index})" class="absolute -top-1 -right-1 flex h-5 w-5 items-center justify-center rounded-full bg-rose-500 text-[10px] font-bold text-white shadow-lg shadow-rose-900/40" aria-label="Remove photo">×</button>
          </div>
        `).join('')}
      </div>

      <div class="mt-4 flex gap-2">
        <input id="photo-url-${normalizedListing.id}" type="url" placeholder="Add photo URL" class="flex-1 bg-obsidian border border-surfaceBorder rounded-lg px-3 py-2 text-xs text-zinc-200 placeholder-zinc-500 focus:border-indigo-500 focus:outline-none">
        <button type="button" onclick="addPhotoToListing('${normalizedListing.id}', document.getElementById('photo-url-${normalizedListing.id}').value)" class="px-3 py-2 text-[10px] font-bold uppercase tracking-wider rounded-lg bg-indigo-600 text-white hover:bg-indigo-500 transition">
          Add Photo
        </button>
      </div>
    </div>
  `;
  }).join('');
}

function addPhotoToListing(id, rawUrl) {
  const url = String(rawUrl || '').trim();
  if (!/^https:\/\//i.test(url)) {
    alert('Paste a photo URL before adding the image.');
    return;
  }

  const listing = listingData.find((item) => item.id === id);
  if (!listing) return;

  listing.images = [...(listing.images || []), url];
  saveListings([...listingData]);
  showDemoStatus('Photo added to listing.', 'success');
}

function removePhotoFromListing(id, index) {
  const listing = listingData.find((item) => item.id === id);
  if (!listing) return;

  if ((listing.images || []).length <= 1) {
    alert('Each listing must keep at least one photo.');
    return;
  }

  listing.images = (listing.images || []).filter((_, photoIndex) => photoIndex !== index);
  saveListings([...listingData]);
  showDemoStatus('Photo removed from listing.', 'warning');
}

function removeListing(id) {
  const nextListings = listingData.filter((listing) => listing.id !== id);
  if (!nextListings.length) {
    alert('At least one listing must remain in the portfolio.');
    return;
  }
  saveListings(nextListings);

  showDemoStatus('Listing removed from the portfolio.', 'warning');
}

document.getElementById('admin-listing-form')?.addEventListener('submit', (event) => {
  event.preventDefault();

  const title = document.getElementById('new-listing-title').value.trim();
  const price = document.getElementById('new-listing-price').value.trim();
  const beds = Number(document.getElementById('new-listing-beds').value || 0);
  const baths = Number(document.getElementById('new-listing-baths').value || 0);
  const sqft = Number(document.getElementById('new-listing-sqft').value || 0);
  const description = document.getElementById('new-listing-description').value.trim();

  if (!title || !price || !description) {
    alert('Please complete all listing fields before adding the property.');
    return;
  }

  const newListing = {
    id: `listing-${Date.now()}`,
    title,
    price,
    beds,
    baths,
    sqft,
    description,
    images: [
      'https://images.unsplash.com/photo-1494526585095-c41746248156?auto=format&fit=crop&w=1200&q=80',
      'https://images.unsplash.com/photo-1502672260266-1c1ef2d93688?auto=format&fit=crop&w=1200&q=80',
      'https://images.unsplash.com/photo-1600585154340-be6161a56a0c?auto=format&fit=crop&w=1200&q=80',
      'https://images.unsplash.com/photo-1484154218962-a197022b5858?auto=format&fit=crop&w=1200&q=80'
    ]
  };

  saveListings([...listingData, newListing]);
  document.getElementById('admin-listing-form').reset();
  document.getElementById('new-listing-beds').value = 2;
  document.getElementById('new-listing-baths').value = 2;
  document.getElementById('new-listing-sqft').value = 1200;
  showDemoStatus('Listing added to the portfolio.', 'success');
});

function renderAdminTickets() {
  const container = document.getElementById('admin-tickets-container');
  const filter = document.getElementById('admin-filter').value;

  let filtered = adminTickets;
  if (filter === 'open') {
    filtered = adminTickets.filter(t => t.status !== 'Completed');
  } else if (filter === 'Completed') {
    filtered = adminTickets.filter(t => t.status === 'Completed');
  }

  if (filtered.length === 0) {
    container.innerHTML = `<div class="p-8 text-center text-zinc-500 text-sm">No work orders match the filter.</div>`;
    return;
  }

  container.innerHTML = filtered.map((t, idx) => `
    <div class="p-6 hover:bg-obsidian/30 transition flex flex-col lg:flex-row gap-6 justify-between items-start">
      <div class="space-y-2 flex-grow">
        <div class="flex items-center gap-2 flex-wrap">
          <span class="text-xs font-mono font-bold text-indigo-400">${escapeHtml(t.id)}</span>
          <span class="text-xs font-semibold text-zinc-400">• ${escapeHtml(t.unit || 'Unit 3B')}</span>
          <span class="text-[10px] uppercase font-bold px-2 py-0.5 rounded border ${getStatusBadge(t.status)}">${escapeHtml(t.status)}</span>
          ${t.priority === 'Urgent' ? '<span class="text-[10px] uppercase font-bold px-2 py-0.5 rounded bg-rose-950/60 text-rose-400 border border-rose-500/30">Urgent Priority</span>' : ''}
          <span class="text-xs text-zinc-500 font-mono ml-auto lg:ml-0">${escapeHtml(t.date)}</span>
        </div>

        <h3 class="text-base font-bold text-white">${escapeHtml(t.title)}</h3>
        <p class="text-xs text-zinc-400">Dispatched Trade: <strong class="text-zinc-200">${escapeHtml(t.assignee || 'Unassigned')}</strong></p>

        <!-- Quick Inline Operator Notes -->
        <div class="pt-2">
          <input
            type="text"
            value="${escapeHtml(t.notes || '')}"
            placeholder="Add technician note (visible to tenant)..."
            onchange="updateTicketNote('${escapeHtml(t.id)}', this.value)"
            class="w-full text-xs bg-obsidian border border-surfaceBorder rounded-lg px-3 py-2 text-zinc-200 focus:outline-none focus:border-indigo-500"
          />
        </div>
      </div>

      <!-- Operator Action Controls -->
      <div class="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 shrink-0 w-full lg:w-auto">
        <select onchange="updateTicketStatus('${escapeHtml(t.id)}', this.value)" class="text-xs bg-obsidian border border-surfaceBorder rounded-lg px-3 py-2 text-zinc-200 focus:outline-none focus:border-indigo-500">
          <option value="Submitted" ${t.status === 'Submitted' ? 'selected' : ''}>Submitted</option>
          <option value="Under Review" ${t.status === 'Under Review' ? 'selected' : ''}>Under Review</option>
          <option value="Contractor Dispatched" ${t.status === 'Contractor Dispatched' ? 'selected' : ''}>Contractor Dispatched</option>
          <option value="In Progress" ${t.status === 'In Progress' ? 'selected' : ''}>In Progress</option>
          <option value="Completed" ${t.status === 'Completed' ? 'selected' : ''}>Completed & Closed</option>
        </select>

        <select onchange="updateTicketAssignee('${escapeHtml(t.id)}', this.value)" class="text-xs bg-obsidian border border-surfaceBorder rounded-lg px-3 py-2 text-zinc-200 focus:outline-none focus:border-indigo-500">
          <option value="" ${!t.assignee ? 'selected' : ''}>Assign Trade...</option>
          <option value="Center City Plumbing" ${t.assignee === 'Center City Plumbing' ? 'selected' : ''}>Plumbing Specialist</option>
          <option value="Apex Electricians LLC" ${t.assignee === 'Apex Electricians LLC' ? 'selected' : ''}>Electrical Tech</option>
          <option value="Philly HVAC Pros" ${t.assignee === 'Philly HVAC Pros' ? 'selected' : ''}>HVAC Mechanic</option>
          <option value="In-House Handyman" ${t.assignee === 'In-House Handyman' ? 'selected' : ''}>In-House Maintenance</option>
        </select>

        <button onclick="deleteTicket('${escapeHtml(t.id)}')" class="px-2.5 py-2 text-xs font-semibold bg-rose-950/40 border border-rose-500/30 text-rose-400 hover:bg-rose-900/50 rounded-lg transition" title="Delete work order">
          Delete
        </button>
      </div>
    </div>
  `).join('');


}

// Stats Bar
function renderStats() {
  document.getElementById('stat-total').innerText = adminTickets.length;
  document.getElementById('stat-pending').innerText = adminTickets.filter(t => t.status === 'Submitted' || t.status === 'Under Review').length;
  document.getElementById('stat-progress').innerText = adminTickets.filter(t => t.status === 'Contractor Dispatched' || t.status === 'In Progress').length;
  document.getElementById('stat-completed').innerText = adminTickets.filter(t => t.status === 'Completed').length;
}

// Admin Dispatch Update Functions
async function updateAdminTicket(id, update) {
  try {
    const result = await portalApi(`/api/admin/dispatch/tickets/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(update),
    });
    if (!result.ticket) throw new Error('Dispatch service did not return the updated ticket.');
    adminTickets = adminTickets.map(ticket => ticket.id === id ? result.ticket : ticket);
    renderAdminTickets();
    renderStats();
  } catch (error) {
    alert(`Unable to update dispatch ticket: ${error.message}`);
    if (!clearRejectedAdminSession(error)) {
      try {
        await loadAdminDispatchTickets();
        renderAdminTickets();
        renderStats();
      } catch (reloadError) {
        alert(`Unable to refresh dispatch tickets: ${reloadError.message}`);
      }
    }
  }
}

function updateTicketStatus(id, status) {
  return updateAdminTicket(id, { status });
}

function updateTicketAssignee(id, assignee) {
  return updateAdminTicket(id, { assignee });
}

function updateTicketNote(id, notes) {
  return updateAdminTicket(id, { notes });
}

function deleteTicket(id) {
  if (confirm(`Are you sure you want to permanently delete record ${id}?`)) {
    portalApi(`/api/admin/dispatch/tickets/${encodeURIComponent(id)}`, { method: 'DELETE' })
      .then(() => {
        adminTickets = adminTickets.filter(ticket => ticket.id !== id);
        renderAdminTickets();
        renderStats();
      })
      .catch(error => {
        alert(`Unable to delete dispatch ticket: ${error.message}`);
        clearRejectedAdminSession(error);
      });
  }
}

function resetDemoData() {
  if (confirm("Reset ticket state back to default demo records?")) {
    portalApi('/api/admin/dispatch/tickets/reset', { method: 'POST' })
      .then(result => {
        if (!Array.isArray(result.tickets) || result.tickets.some(ticket => !/^[\w-]+$/.test(ticket.id))) throw new Error('Dispatch service returned an invalid ticket list.');
        adminTickets = result.tickets;
        renderAdminTickets();
        renderStats();
      })
      .catch(error => {
        alert(`Unable to reset dispatch tickets: ${error.message}`);
        clearRejectedAdminSession(error);
      });
  }
}

// Resident Form Submission
function handleTenantSubmit(e) {
  e.preventDefault();
  const title = document.getElementById('ticket-title').value;
  const category = document.getElementById('ticket-category').value;
  const priority = document.getElementById('ticket-priority').value;
  const desc = document.getElementById('ticket-desc').value;

  const newTicket = {
    id: 'VIN-' + (Math.floor(Math.random() * 900) + 100),
    unit: 'Unit 3B (Address undisclosed)',
    title: title,
    category: category,
    priority: priority,
    status: 'Submitted',
    date: 'Today',
    assignee: '',
    notes: desc ? `Tenant Note: ${desc}` : ''
  };

  tickets.unshift(newTicket);
  saveTickets(tickets);
  document.getElementById('maintenance-form').reset();
  alert(`Demo request ${newTicket.id} was saved in this browser. No maintenance staff were notified.`);
}
async function loadAdminDispatchTickets() {
  const result = await portalApi('/api/admin/dispatch/tickets');
  if (!Array.isArray(result.tickets) || result.tickets.some(ticket => !/^[\w-]+$/.test(ticket.id))) throw new Error('Dispatch service returned an invalid ticket list.');
  adminTickets = result.tickets;
}

start();
